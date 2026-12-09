import { Type } from '@google/genai';
import type * as GenaiModule from '@google/genai';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const mockGenerateContent = vi.fn();

vi.mock('@google/genai', async (importOriginal) => {
  const actual = await importOriginal<typeof GenaiModule>();
  class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
    };
  }
  return {
    ...actual,
    GoogleGenAI: MockGoogleGenAI,
  };
});

import {
  GeminiAiCaller,
  GeminiClientError,
  resolveGeminiEnvConfig,
} from '../src/services/geminiClient.js';

const SimpleSchema = z.object({
  ok: z.boolean(),
  count: z.number().int().min(1),
});

const GENAI_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    ok: { type: Type.BOOLEAN },
    count: { type: Type.INTEGER },
  },
  required: ['ok', 'count'],
};

describe('GeminiAiCaller (mocked @google/genai)', () => {
  beforeEach(() => {
    mockGenerateContent.mockReset();
  });

  it('parses and Zod-validates structured JSON output on first try', async () => {
    mockGenerateContent.mockResolvedValueOnce({ text: '{"ok":true,"count":3}' });
    const caller = new GeminiAiCaller({ apiKey: 'test-key', retryBaseDelayMs: 1 });

    const out = await caller.generateStructured({
      agentName: 'Mastermind',
      systemInstruction: 'Return JSON',
      userContent: 'Go',
      responseSchema: GENAI_SCHEMA,
      zodSchema: SimpleSchema,
    });

    expect(out).toEqual({ ok: true, count: 3 });
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it('retries once on invalid JSON and succeeds on repaired second output', async () => {
    mockGenerateContent
      .mockResolvedValueOnce({ text: '{bad json' })
      .mockResolvedValueOnce({ text: '{"ok":true,"count":2}' });

    const caller = new GeminiAiCaller({ apiKey: 'test-key', retryBaseDelayMs: 1 });
    const out = await caller.generateStructured({
      agentName: 'Workhorse',
      systemInstruction: 'Return JSON',
      userContent: 'Go',
      responseSchema: GENAI_SCHEMA,
      zodSchema: SimpleSchema,
    });

    expect(out).toEqual({ ok: true, count: 2 });
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  });

  it('fails with INVALID_OUTPUT after exhausting the single Zod/JSON retry', async () => {
    mockGenerateContent
      .mockResolvedValueOnce({ text: '{"ok":true,"count":0}' })
      .mockResolvedValueOnce({ text: '{"ok":true,"count":-5}' });

    const caller = new GeminiAiCaller({ apiKey: 'test-key', retryBaseDelayMs: 1 });

    await expect(
      caller.generateStructured({
        agentName: 'Workhorse',
        systemInstruction: 'Return JSON',
        userContent: 'Go',
        responseSchema: GENAI_SCHEMA,
        zodSchema: SimpleSchema,
      })
    ).rejects.toMatchObject({
      name: 'GeminiClientError',
      code: 'INVALID_OUTPUT',
    });
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  });

  it('applies backoff retry on 429 and 503 responses before succeeding', async () => {
    mockGenerateContent
      .mockRejectedValueOnce({ status: 429, message: 'Rate limited' })
      .mockRejectedValueOnce({ status: 503, message: 'Service unavailable' })
      .mockResolvedValueOnce({ text: '{"ok":true,"count":5}' });

    const caller = new GeminiAiCaller({ apiKey: 'test-key', retryBaseDelayMs: 1 });
    const out = await caller.generateStructured({
      agentName: "Devil's Advocate",
      systemInstruction: 'Return JSON',
      userContent: 'Go',
      responseSchema: GENAI_SCHEMA,
      zodSchema: SimpleSchema,
    });

    expect(out).toEqual({ ok: true, count: 5 });
    expect(mockGenerateContent).toHaveBeenCalledTimes(3);
  });

  it('aborts immediately when AbortSignal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const caller = new GeminiAiCaller({ apiKey: 'test-key', retryBaseDelayMs: 1 });

    await expect(
      caller.generateStructured({
        agentName: 'Mastermind',
        systemInstruction: 'Return JSON',
        userContent: 'Go',
        responseSchema: GENAI_SCHEMA,
        zodSchema: SimpleSchema,
        signal: controller.signal,
      })
    ).rejects.toEqual(expect.objectContaining({ code: 'ABORTED' }));
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('strips accidental markdown JSON fences and validates cleanly', async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: '```json\n{"ok":true,"count":7}\n```',
    });
    const caller = new GeminiAiCaller({ apiKey: 'test-key', retryBaseDelayMs: 1 });

    const out = await caller.generateStructured({
      agentName: 'Mastermind',
      systemInstruction: 'Return JSON',
      userContent: 'Go',
      responseSchema: GENAI_SCHEMA,
      zodSchema: SimpleSchema,
    });

    expect(out).toEqual({ ok: true, count: 7 });
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it('resolves GEMINI_MODEL and GEMINI_API_KEY cleanly from environment', () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = '  env-key  ';
    process.env.GEMINI_MODEL = '  gemini-custom-test  ';
    try {
      expect(resolveGeminiEnvConfig()).toEqual({
        apiKey: 'env-key',
        model: 'gemini-custom-test',
      });
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
      else delete process.env.GEMINI_API_KEY;
      if (prevModel !== undefined) process.env.GEMINI_MODEL = prevModel;
      else delete process.env.GEMINI_MODEL;
    }
  });

  it('throws CONFIG error when GEMINI_API_KEY is missing', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const caller = new GeminiAiCaller({ apiKey: '' });
      await expect(
        caller.generateStructured({
          agentName: 'Mastermind',
          systemInstruction: 'Return JSON',
          userContent: 'Go',
          responseSchema: GENAI_SCHEMA,
          zodSchema: SimpleSchema,
        })
      ).rejects.toBeInstanceOf(GeminiClientError);
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });
});
