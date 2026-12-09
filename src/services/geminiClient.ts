import { GoogleGenAI, type Schema } from '@google/genai';
import type { ZodType } from 'zod';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_CALL_TIMEOUT_MS = 45_000;
const RETRY_BASE_DELAY_MS = 800;

/** Categorized error codes produced by the Gemini structured-output client. */
export type GeminiErrorCode = 'ABORTED' | 'TIMEOUT' | 'CONFIG' | 'UPSTREAM' | 'INVALID_OUTPUT';

/** Error raised by `GeminiAiCaller` with a safe operational error category. */
export class GeminiClientError extends Error {
  readonly code: GeminiErrorCode;

  constructor(code: GeminiErrorCode, message: string) {
    super(message);
    this.name = 'GeminiClientError';
    this.code = code;
  }
}

/** Parameters for a single structured JSON generation request. */
export interface StructuredCallParams<T> {
  agentName: string;
  systemInstruction: string;
  userContent: string;
  responseSchema: Schema;
  zodSchema: ZodType<T>;
  signal?: AbortSignal;
  temperature?: number;
  timeoutMs?: number;
}

/** Interface implemented by live and mock AI callers used by the orchestrator. */
export interface AiCaller {
  generateStructured<T>(params: StructuredCallParams<T>): Promise<T>;
  getModelName(): string;
}

/** Constructor options for `GeminiAiCaller`. */
export interface GeminiCallerOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  retryBaseDelayMs?: number;
}

/** Resolves `GEMINI_MODEL` and `GEMINI_API_KEY` cleanly from options or `process.env`. */
export function resolveGeminiEnvConfig(options?: GeminiCallerOptions): {
  apiKey: string;
  model: string;
} {
  const envModel = process.env.GEMINI_MODEL?.trim();
  const model = options?.model ?? (envModel && envModel.length > 0 ? envModel : DEFAULT_MODEL);
  const apiKey = (options?.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
  return { apiKey, model };
}

/** Removes accidental Markdown code fences (` ```json ... ``` `) around JSON responses. */
export function stripMarkdownJsonFence(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n?```$/i.exec(trimmed);
  return fenced?.[1] ? fenced[1].trim() : trimmed;
}

/**
 * Safely parses raw model text as JSON and validates it against the supplied Zod schema.
 * Throws `GeminiClientError('INVALID_OUTPUT', ...)` on empty, malformed, or schema-invalid output.
 */
export function parseAndValidateModelResponse<T>(
  agentName: string,
  rawText: string | undefined,
  zodSchema: ZodType<T>
): T {
  const cleaned = stripMarkdownJsonFence(rawText ?? '');
  if (!cleaned) {
    throw new GeminiClientError('INVALID_OUTPUT', `${agentName} returned empty output`);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch {
    throw new GeminiClientError('INVALID_OUTPUT', `${agentName} returned malformed JSON`);
  }

  const validated = zodSchema.safeParse(parsedJson);
  if (!validated.success) {
    const summary = validated.error.issues
      .slice(0, 4)
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    throw new GeminiClientError(
      'INVALID_OUTPUT',
      `${agentName} output failed schema validation: ${summary}`
    );
  }

  return validated.data;
}

function getHttpStatus(err: unknown): number | null {
  if (typeof err !== 'object' || err === null) {
    return null;
  }
  const record = err as Record<string, unknown>;
  if (typeof record.status === 'number') {
    return record.status;
  }
  if (typeof record.statusCode === 'number') {
    return record.statusCode;
  }
  if (typeof record.message === 'string') {
    const match = /\b(429|500|502|503|504)\b/.exec(record.message);
    if (match?.[1]) {
      return Number(match[1]);
    }
  }
  return null;
}

function isRetryableHttpError(err: unknown): boolean {
  const status = getHttpStatus(err);
  if (status === null) {
    return false;
  }
  return status === 429 || (status >= 500 && status <= 599);
}

function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return true;
  }
  if (err instanceof Error && (err.name === 'AbortError' || /aborted/i.test(err.message))) {
    return true;
  }
  return false;
}

async function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new GeminiClientError('ABORTED', 'Request cancelled');
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new GeminiClientError('ABORTED', 'Request cancelled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Server-side `@google/genai` wrapper enforcing structured JSON output, Zod validation,
 * single repair retry on malformed output, exponential backoff on 429/5xx, timeouts,
 * and `AbortSignal` cancellation.
 */
export class GeminiAiCaller implements AiCaller {
  private client: GoogleGenAI | null = null;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly retryBaseDelayMs: number;
  private readonly explicitApiKey?: string;

  constructor(options?: GeminiCallerOptions) {
    const resolved = resolveGeminiEnvConfig(options);
    this.model = resolved.model;
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_CALL_TIMEOUT_MS;
    this.retryBaseDelayMs = options?.retryBaseDelayMs ?? RETRY_BASE_DELAY_MS;
    this.explicitApiKey = options?.apiKey;
    if (resolved.apiKey.length > 0) {
      this.client = new GoogleGenAI({ apiKey: resolved.apiKey });
    }
  }

  getModelName(): string {
    return this.model;
  }

  private getClient(): GoogleGenAI {
    if (!this.client) {
      const { apiKey } = resolveGeminiEnvConfig({ apiKey: this.explicitApiKey });
      if (!apiKey) {
        throw new GeminiClientError(
          'CONFIG',
          'Missing GEMINI_API_KEY environment variable on server.'
        );
      }
      this.client = new GoogleGenAI({ apiKey });
    }
    return this.client;
  }

  async generateStructured<T>(params: StructuredCallParams<T>): Promise<T> {
    const client = this.getClient();
    const timeoutMs = params.timeoutMs ?? this.timeoutMs;
    let invalidOutputRetries = 0;
    let transientAttempt = 0;
    const maxTransientRetries = 3;
    let extraRepairNote = '';

    for (;;) {
      if (params.signal?.aborted) {
        throw new GeminiClientError('ABORTED', 'Request cancelled');
      }

      const timeoutController = new AbortController();
      const timeoutTimer = setTimeout(() => {
        timeoutController.abort();
      }, timeoutMs);

      const combinedSignal = params.signal
        ? AbortSignal.any([params.signal, timeoutController.signal])
        : timeoutController.signal;

      try {
        const promptText =
          extraRepairNote.length > 0
            ? `${params.userContent}\n\n${extraRepairNote}`
            : params.userContent;

        const response = await client.models.generateContent({
          model: this.model,
          contents: promptText,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: params.responseSchema,
            temperature: params.temperature ?? 0.3,
            abortSignal: combinedSignal,
          },
        });

        clearTimeout(timeoutTimer);
        return parseAndValidateModelResponse(params.agentName, response.text, params.zodSchema);
      } catch (err) {
        clearTimeout(timeoutTimer);

        if (params.signal?.aborted) {
          throw new GeminiClientError('ABORTED', 'Request cancelled');
        }
        if (timeoutController.signal.aborted) {
          throw new GeminiClientError('TIMEOUT', `${params.agentName} timed out`);
        }
        if (err instanceof GeminiClientError && err.code === 'INVALID_OUTPUT') {
          if (invalidOutputRetries < 1) {
            invalidOutputRetries += 1;
            extraRepairNote = `Previous output had validation issues (${err.message}). Return strictly valid JSON satisfying every schema constraint.`;
            continue;
          }
          throw err;
        }
        if (isAbortError(err)) {
          throw new GeminiClientError('ABORTED', 'Request cancelled');
        }
        if (isRetryableHttpError(err) && transientAttempt < maxTransientRetries) {
          transientAttempt += 1;
          const jitter = Math.floor(Math.random() * Math.min(250, this.retryBaseDelayMs));
          const delayMs = this.retryBaseDelayMs * Math.pow(2, transientAttempt - 1) + jitter;
          await sleepWithSignal(delayMs, params.signal);
          continue;
        }

        const status = getHttpStatus(err);
        console.error(
          `[GeminiAiCaller] Upstream error in ${params.agentName}${status ? ` (HTTP ${String(status)})` : ''}`
        );
        throw new GeminiClientError('UPSTREAM', `${params.agentName} failed to generate response`);
      }
    }
  }
}
