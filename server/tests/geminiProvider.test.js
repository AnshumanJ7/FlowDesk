import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { generateContent, embedContent, GoogleGenAI } = vi.hoisted(() => ({ generateContent: vi.fn(), embedContent: vi.fn(), GoogleGenAI: vi.fn() }));
vi.mock('@google/genai', () => ({ GoogleGenAI }));

import { env } from '../src/config/env.js';
import { classifyWithGemini } from '../src/modules/ai/gemini.provider.js';

const prior = { key: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, timeout: env.GEMINI_TIMEOUT_MS };
const args = { title: 'Test issue', description: 'Something failed', categories: [{ id: 3, name: 'IT' }] };

beforeEach(() => {
  env.GEMINI_API_KEY = 'test-key';
  env.GEMINI_MODEL = 'gemini-test';
  env.GEMINI_TIMEOUT_MS = 30000;
  GoogleGenAI.mockImplementation(() => ({ models: { generateContent, embedContent } }));
  generateContent.mockReset();
  embedContent.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  env.GEMINI_API_KEY = prior.key;
  env.GEMINI_MODEL = prior.model;
  env.GEMINI_TIMEOUT_MS = prior.timeout;
  vi.clearAllMocks();
});

describe('Gemini provider boundary', () => {
  it('requests structured JSON and returns model and token usage', async () => {
    generateContent.mockResolvedValue({ text: '{"ok":true}', modelVersion: 'gemini-test', usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 } });
    const result = await classifyWithGemini(args);
    expect(result).toMatchObject({ model: 'gemini-test', inputTokens: 5, outputTokens: 2, data: { ok: true } });
    expect(GoogleGenAI).toHaveBeenCalledWith({ apiKey: 'test-key' });
    expect(generateContent.mock.calls[0][0].config).toMatchObject({ responseMimeType: 'application/json', maxOutputTokens: 800 });
    expect(generateContent.mock.calls[0][0].config.responseJsonSchema.required).toContain('humanReviewRecommended');
    expect(generateContent.mock.calls[0][0].config.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('rejects malformed and empty model output', async () => {
    generateContent.mockResolvedValue({ text: 'not-json' });
    await expect(classifyWithGemini(args)).rejects.toThrow('invalid JSON');
    generateContent.mockResolvedValue({ text: '' });
    await expect(classifyWithGemini(args)).rejects.toThrow('empty response');
  });

  it('sanitizes authentication failures and marks them non-retryable', async () => {
    const original = Object.assign(new Error('sensitive provider details'), { status: 401 });
    generateContent.mockRejectedValue(original);
    await expect(classifyWithGemini(args)).rejects.toMatchObject({ message: 'Gemini authentication failed', retryable: false, category: 'AUTHENTICATION_FAILED', status: 401, cause: original });
  });

  it('marks quota/rate-limit failures retryable', async () => {
    generateContent.mockRejectedValue(Object.assign(new Error('Quota exceeded; private details'), { status: 429 }));
    await expect(classifyWithGemini(args)).rejects.toMatchObject({ message: 'Gemini quota exceeded', retryable: true, category: 'QUOTA_EXCEEDED', status: 429 });
    generateContent.mockRejectedValue(Object.assign(new Error('Too many requests'), { status: 429 }));
    await expect(classifyWithGemini(args)).rejects.toMatchObject({ message: 'Gemini rate limit reached', category: 'RATE_LIMITED' });
  });

  it('distinguishes timeout, invalid model, network and provider outage errors', async () => {
    generateContent.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    await expect(classifyWithGemini(args)).rejects.toMatchObject({ message: 'Gemini request timed out', category: 'TIMEOUT' });
    generateContent.mockRejectedValue(Object.assign(new Error('model not found'), { status: 404 }));
    await expect(classifyWithGemini(args)).rejects.toMatchObject({ message: 'Gemini model is invalid or unavailable', retryable: false, category: 'INVALID_MODEL' });
    generateContent.mockRejectedValue(Object.assign(new TypeError('fetch failed'), {}));
    await expect(classifyWithGemini(args)).rejects.toMatchObject({ message: 'Gemini network request failed', category: 'NETWORK_ERROR' });
    generateContent.mockRejectedValue(Object.assign(new Error('private details'), { status: 503 }));
    await expect(classifyWithGemini(args)).rejects.toMatchObject({ message: 'Gemini provider unavailable', retryable: true, category: 'PROVIDER_OUTAGE', status: 503 });
  });

  it('classifies malformed responses with a safe diagnostic', async () => {
    generateContent.mockResolvedValue({ text: 'not-json' });
    await expect(classifyWithGemini(args)).rejects.toMatchObject({ category: 'MALFORMED_RESPONSE', operation: 'parseResponse', message: 'Gemini returned invalid JSON' });
  });

  it('embeds retrieval chunks in one request and validates vector outputs', async () => {
    embedContent.mockResolvedValue({ embeddings: [{ values: [0.1, 0.2] }, { values: [0.3, 0.4] }] });
    const result = await (await import('../src/modules/ai/gemini.provider.js')).embedKnowledgeTexts(['first chunk', 'second chunk']);
    expect(result).toEqual([{ values: [0.1, 0.2], model: 'gemini-embedding-001' }, { values: [0.3, 0.4], model: 'gemini-embedding-001' }]);
    expect(embedContent.mock.calls[0][0].config.taskType).toBe('RETRIEVAL_DOCUMENT');
    embedContent.mockResolvedValue({ embeddings: [{ values: ['bad'] }] });
    await expect((await import('../src/modules/ai/gemini.provider.js')).embedKnowledgeTexts(['chunk'])).rejects.toMatchObject({ category: 'MALFORMED_RESPONSE' });
  });

  it('requests grounded structured copilot output and rejects malformed output', async () => {
    generateContent.mockResolvedValue({ text: '{"troubleshooting":"Check the source steps.","draftResponse":"Please retry the steps.","sourceIds":["article:test"]}', modelVersion: 'gemini-test' });
    const { generateGroundedCopilot } = await import('../src/modules/ai/gemini.provider.js');
    const result = await generateGroundedCopilot({ question: 'Help', ticket: { title: 'VPN' }, sources: [{ id: 'article:test', excerpt: 'Reconnect.' }] });
    expect(result.data.sourceIds).toEqual(['article:test']);
    expect(generateContent.mock.calls[0][0].config.responseJsonSchema.required).toContain('sourceIds');
    expect(generateContent.mock.calls[0][0].config.httpOptions.retryOptions).toEqual({
      attempts: 3,
      initialDelay: 1,
      maxDelay: 2,
      expBase: 2,
      jitter: 0.2,
      httpStatusCodes: [408, 429, 500, 502, 503, 504],
    });
    expect(generateContent.mock.calls[0][0].config.abortSignal).toBeInstanceOf(AbortSignal);
    generateContent.mockResolvedValue({ text: 'not-json' });
    await expect(generateGroundedCopilot({ question: 'Help', ticket: {}, sources: [] })).rejects.toMatchObject({ category: 'MALFORMED_RESPONSE' });
  });

  it('preserves sanitized transient and permanent Copilot errors', async () => {
    const { generateGroundedCopilot } = await import('../src/modules/ai/gemini.provider.js');
    generateContent.mockRejectedValue(Object.assign(new Error('private 503 payload'), { status: 503 }));
    await expect(generateGroundedCopilot({ question: 'Help', ticket: {}, sources: [] })).rejects.toMatchObject({
      message: 'Gemini provider unavailable', category: 'PROVIDER_OUTAGE', status: 503, retryable: true,
    });
    generateContent.mockRejectedValue(Object.assign(new Error('private bad request'), { status: 400 }));
    await expect(generateGroundedCopilot({ question: 'Help', ticket: {}, sources: [] })).rejects.toMatchObject({
      message: 'Gemini provider request failed', category: 'REQUEST_FAILED', status: 400, retryable: false,
    });
  });

  it('logs sanitized Copilot duration and SDK retry state on timeout', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { generateGroundedCopilot } = await import('../src/modules/ai/gemini.provider.js');
    generateContent.mockRejectedValue(Object.assign(new Error('private provider response'), {
      name: 'AbortError', attemptNumber: 1, retriesLeft: 2,
    }));

    await expect(generateGroundedCopilot({
      question: 'PRIVATE_QUESTION_SENTINEL',
      ticket: { description: 'PRIVATE_TICKET_SENTINEL' },
      sources: [{ excerpt: 'PRIVATE_SOURCE_SENTINEL' }],
    })).rejects.toMatchObject({ category: 'TIMEOUT', message: 'Gemini request timed out' });

    expect(warning).toHaveBeenCalledOnce();
    expect(warning.mock.calls[0][0]).toBe('Gemini Copilot generation');
    const diagnostic = JSON.parse(warning.mock.calls[0][1]);
    expect(diagnostic).toMatchObject({
      event: 'gemini_copilot_generation', operation: 'copilot', model: 'gemini-test',
      outcome: 'failed', errorCategory: 'TIMEOUT', attemptNumber: 1, retriesLeft: 2,
    });
    expect(Number.isInteger(diagnostic.elapsedMs)).toBe(true);
    expect(warning.mock.calls[0][1]).not.toContain('PRIVATE_');
    expect(warning.mock.calls[0][1]).not.toContain('private provider response');
  });

  it('fails closed without an API key and does not call the SDK', async () => {
    env.GEMINI_API_KEY = '';
    await expect(classifyWithGemini(args)).rejects.toThrow('not configured');
    expect(generateContent).not.toHaveBeenCalled();
  });
});
