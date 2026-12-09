import { GoogleGenAI, type Schema } from '@google/genai';
import type { ZodType } from 'zod';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_CALL_TIMEOUT_MS = 45_000;
const RETRY_BASE_DELAY_MS = 800;

export class GeminiClientError extends Error {
  readonly code: 'ABORTED' | 'TIMEOUT' | 'CONFIG' | 'UPSTREAM' | 'INVALID_OUTPUT';

  constructor(
    code: 'ABORTED' | 'TIMEOUT' | 'CONFIG' | 'UPSTREAM' | 'INVALID_OUTPUT',
    message: string
  ) {
    super(message);
    this.name = 'GeminiClientError';
    this.code = code;
  }
}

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

export interface AiCaller {
  generateStructured<T>(params: StructuredCallParams<T>): Promise<T>;
  getModelName(): string;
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

export class GeminiAiCaller implements AiCaller {
  private client: GoogleGenAI | null = null;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly retryBaseDelayMs: number;

  constructor(options?: {
    apiKey?: string;
    model?: string;
    timeoutMs?: number;
    retryBaseDelayMs?: number;
  }) {
    const envModel = process.env.GEMINI_MODEL?.trim();
    this.model = options?.model ?? (envModel && envModel.length > 0 ? envModel : DEFAULT_MODEL);
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_CALL_TIMEOUT_MS;
    this.retryBaseDelayMs = options?.retryBaseDelayMs ?? RETRY_BASE_DELAY_MS;
    const key = options?.apiKey ?? process.env.GEMINI_API_KEY?.trim();
    if (key && key.length > 0) {
      this.client = new GoogleGenAI({ apiKey: key });
    }
  }

  getModelName(): string {
    return this.model;
  }

  private getClient(): GoogleGenAI {
    if (!this.client) {
      const key = process.env.GEMINI_API_KEY?.trim();
      if (!key) {
        throw new GeminiClientError('CONFIG', 'AI service is not configured');
      }
      this.client = new GoogleGenAI({ apiKey: key });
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

        const rawText = response.text?.trim() ?? '';
        if (!rawText) {
          throw new GeminiClientError(
            'INVALID_OUTPUT',
            `${params.agentName} returned empty output`
          );
        }

        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(rawText);
        } catch {
          throw new GeminiClientError(
            'INVALID_OUTPUT',
            `${params.agentName} returned malformed JSON`
          );
        }

        const validated = params.zodSchema.safeParse(parsedJson);
        if (!validated.success) {
          const summary = validated.error.issues
            .slice(0, 4)
            .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
            .join('; ');
          throw new GeminiClientError(
            'INVALID_OUTPUT',
            `${params.agentName} output failed schema validation: ${summary}`
          );
        }

        return validated.data;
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

        throw new GeminiClientError('UPSTREAM', `${params.agentName} failed to generate response`);
      }
    }
  }
}
