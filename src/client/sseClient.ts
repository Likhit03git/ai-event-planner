import type { EventFormPayload, PlanStreamEvent } from './types.js';

export interface StreamPlanHandlers {
  onEvent: (event: PlanStreamEvent) => void;
  signal: AbortSignal;
}

export class PlanRequestError extends Error {
  readonly status: number;
  readonly fieldErrors?: Record<string, string>;

  constructor(status: number, message: string, fieldErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export async function streamEventPlan(
  payload: EventFormPayload,
  handlers: StreamPlanHandlers
): Promise<void> {
  const response = await fetch('/api/plan', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(payload),
    signal: handlers.signal,
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${String(response.status)}).`;
    let fieldErrors: Record<string, string> | undefined;
    try {
      const json: unknown = await response.json();
      if (typeof json === 'object' && json !== null) {
        const rec = json as Record<string, unknown>;
        if (typeof rec.error === 'string') {
          errorMessage = rec.error;
        }
        if (typeof rec.fieldErrors === 'object' && rec.fieldErrors !== null) {
          fieldErrors = rec.fieldErrors as Record<string, string>;
        }
      }
    } catch {
      // Fallback to generic message
    }
    throw new PlanRequestError(response.status, errorMessage, fieldErrors);
  }

  if (!response.body) {
    throw new Error('Streaming response body is unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    let sepIdx = buffer.indexOf('\n\n');
    while (sepIdx !== -1) {
      const rawBlock = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      sepIdx = buffer.indexOf('\n\n');

      const dataLines = rawBlock
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart());

      if (dataLines.length > 0) {
        const payloadText = dataLines.join('\n');
        try {
          const parsed = JSON.parse(payloadText) as PlanStreamEvent;
          handlers.onEvent(parsed);
        } catch {
          // Ignore unparseable chunk
        }
      }
    }
  }
}
