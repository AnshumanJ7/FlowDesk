import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { generateContent, GoogleGenAI } = vi.hoisted(() => ({ generateContent: vi.fn(), GoogleGenAI: vi.fn() }));
vi.mock('@google/genai', () => ({ GoogleGenAI }));

import { env } from '../src/config/env.js';
import { classifyWithGemini } from '../src/modules/ai/gemini.provider.js';

const prior = { key: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, timeout: env.GEMINI_TIMEOUT_MS };
const args = { title: 'Test issue', description: 'Something failed', categories: [{ id: 3, name: 'IT' }] };

beforeEach(() => {
  env.GEMINI_API_KEY = 'test-key';
  env.GEMINI_MODEL = 'gemini-test';
  env.GEMINI_TIMEOUT_MS = 30000;
  GoogleGenAI.mockImplementation(() => ({ models: { generateContent } }));
  generateContent.mockReset();
});
afterEach(() => {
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

  it('fails closed without an API key and does not call the SDK', async () => {
    env.GEMINI_API_KEY = '';
    await expect(classifyWithGemini(args)).rejects.toThrow('not configured');
    expect(generateContent).not.toHaveBeenCalled();
  });
});
