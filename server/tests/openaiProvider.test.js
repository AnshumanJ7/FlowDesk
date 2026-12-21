import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import { classifyWithOpenAI } from '../src/modules/ai/openai.provider.js';

const previousKey = env.OPENAI_API_KEY;
const originalFetch = global.fetch;
afterEach(() => { env.OPENAI_API_KEY = previousKey; global.fetch = originalFetch; });

describe('OpenAI provider boundary', () => {
  it('requests structured output and records model token usage', async () => {
    env.OPENAI_API_KEY = 'test-key';
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ model: 'mock', choices: [{ message: { content: '{"ok":true}' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } }) });
    const result = await classifyWithOpenAI({ title: 'Test issue', description: 'Something failed', categories: [{ id: 3, name: 'IT' }] });
    expect(result).toMatchObject({ model: 'mock', inputTokens: 5, outputTokens: 2, data: { ok: true } });
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).response_format.type).toBe('json_schema');
  });

  it('normalizes timeouts, provider outages, and malformed JSON', async () => {
    env.OPENAI_API_KEY = 'test-key';
    const args = { title: 'Test issue', description: 'Something failed', categories: [] };
    global.fetch = vi.fn().mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    await expect(classifyWithOpenAI(args)).rejects.toThrow('timed out');
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    await expect(classifyWithOpenAI(args)).rejects.toThrow('HTTP 503');
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: 'not-json' } }] }) });
    await expect(classifyWithOpenAI(args)).rejects.toThrow('invalid JSON');
  });

  it('fails closed when no API key is configured without contacting the provider', async () => {
    env.OPENAI_API_KEY = '';
    global.fetch = vi.fn();
    await expect(classifyWithOpenAI({ title: 'x', description: 'y', categories: [] })).rejects.toThrow('not configured');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
