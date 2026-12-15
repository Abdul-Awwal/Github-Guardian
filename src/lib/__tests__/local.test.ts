import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectSrc, parseExtraOrigins } from '../../../security-headers';
import { cspAllows, isLoopback, outputReserve, parseBaseUrl, scanBudgetBytes } from '../local';
import { extractJson, parseAnalysis } from '../llm';
import { chatLocal, listLocalModels } from '../localClient';

const report = {
  vulnerabilities: [],
  holisticRecommendations: [],
  executiveSummary: { overview: 'Looks fine.', prioritizedActions: [] },
};

describe('parseBaseUrl', () => {
  it('normalises valid URLs and strips trailing slashes', () => {
    expect(parseBaseUrl(' http://localhost:1234/v1/ ')).toEqual({ url: 'http://localhost:1234/v1' });
    expect(parseBaseUrl('http://127.0.0.1:11434')).toEqual({ url: 'http://127.0.0.1:11434' });
  });
  it('rejects bad schemes, credentials and junk', () => {
    expect(parseBaseUrl('')).toHaveProperty('error');
    expect(parseBaseUrl('localhost:11434')).toHaveProperty('error');
    expect(parseBaseUrl('file:///etc/passwd')).toHaveProperty('error');
    expect(parseBaseUrl('javascript:alert(1)')).toHaveProperty('error');
    expect(parseBaseUrl('http://user:pw@localhost:8080')).toHaveProperty('error');
    expect(parseBaseUrl('http://localhost:8080/v1?x=1')).toHaveProperty('error');
  });
});

describe('isLoopback', () => {
  it('recognises this machine only', () => {
    for (const u of ['http://localhost:11434', 'http://127.0.0.1:8080', 'http://[::1]:8000', 'http://127.5.0.1']) expect(isLoopback(u)).toBe(true);
    for (const u of ['http://192.168.1.10:11434', 'http://localhost.evil.com', 'https://api.example.com', 'http://127.0.0.1.nip.io']) expect(isLoopback(u)).toBe(false);
  });
});

describe('CSP connect-src', () => {
  const allowed = connectSrc(parseExtraOrigins('http://192.168.1.20:11434'));

  it('allows loopback on any port and listed LAN origins only', () => {
    expect(cspAllows('http://localhost:11434', allowed)).toBe(true);
    expect(cspAllows('http://127.0.0.1:1234/v1', allowed)).toBe(true);
    // CSP cannot list IPv6 literals, so the check must agree with the browser and refuse them.
    expect(cspAllows('http://[::1]:8000/v1', allowed)).toBe(false);
    expect(cspAllows('http://192.168.1.20:11434', allowed)).toBe(true);
    expect(cspAllows('http://192.168.1.20:8080', allowed)).toBe(false);
    expect(cspAllows('http://10.0.0.5:11434', allowed)).toBe(false);
    expect(cspAllows('https://evil.example.com', allowed)).toBe(false);
  });

  it('allows everything when no policy is enforced (dev)', () => {
    expect(cspAllows('http://10.0.0.5:11434', null)).toBe(true);
  });

  it('refuses wildcards and non-origins in GG_EXTRA_CONNECT_SRC', () => {
    expect(() => parseExtraOrigins('http://*.example.com')).toThrow();
    expect(() => parseExtraOrigins('http://host:1234/path')).toThrow();
    expect(() => parseExtraOrigins('*')).toThrow();
    expect(() => parseExtraOrigins('http://[fe80::1]:11434')).toThrow();
    expect(parseExtraOrigins('')).toEqual([]);
  });
});

describe('context budget', () => {
  it('leaves room for the prompt and the reply', () => {
    for (const ctx of [8_192, 32_768, 131_072]) {
      const inputTokens = scanBudgetBytes(ctx) / 3;
      expect(inputTokens + outputReserve(ctx) + 2_600).toBeLessThanOrEqual(ctx * 1.1);
    }
    expect(scanBudgetBytes(131_072)).toBeLessThan(600_000);
  });
});

describe('extractJson / parseAnalysis', () => {
  it('handles reasoning blocks, fences and prose around the JSON', () => {
    const json = JSON.stringify(report);
    expect(extractJson(`<think>The user wants {json}...</think>\n${json}`)).toBe(json);
    expect(extractJson('```json\n' + json + '\n```')).toBe(json);
    expect(extractJson(`Here is the report:\n${json}\nHope this helps!`)).toBe(json);
    expect(parseAnalysis(`<think>hmm</think>Sure! ${json}`).executiveSummary.overview).toBe('Looks fine.');
  });
  it('rejects non-JSON replies', () => {
    expect(() => parseAnalysis('I cannot help with that.')).toThrow(/malformed JSON/);
  });
});

function streamResponse(chunks: string[], type: string): Response {
  const body = new ReadableStream({
    start(c) {
      for (const ch of chunks) c.enqueue(new TextEncoder().encode(ch));
      c.close();
    },
  });
  return new Response(body, { headers: { 'content-type': type } });
}

describe('local client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('streams Ollama NDJSON with schema format and context options', async () => {
    const fetchMock = vi.fn(async () =>
      streamResponse(['{"message":{"content":"{\\"a\\":"}}\n{"message":{"con', 'tent":"1}"}}\n{"done":true,"done_reason":"stop"}\n'], 'application/x-ndjson'),
    );
    vi.stubGlobal('fetch', fetchMock);
    const progress: number[] = [];
    const text = await chatLocal({
      config: { preset: 'ollama', api: 'ollama', baseUrl: '', contextTokens: 16_384 },
      baseUrl: 'http://localhost:11434',
      model: 'qwen3-coder',
      system: 's',
      prompt: 'p',
      onProgress: (n) => progress.push(n),
    });
    expect(text).toBe('{"a":1}');
    expect(progress.at(-1)).toBe(7);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/api/chat');
    const body = JSON.parse(init.body as string);
    expect(body.format.type).toBe('object');
    expect(body.options.num_ctx).toBe(16_384);
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('reports a truncated Ollama reply', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(['{"message":{"content":"{"}}\n{"done":true,"done_reason":"length"}\n'], 'application/x-ndjson')));
    await expect(
      chatLocal({ config: { preset: 'ollama', api: 'ollama', baseUrl: '', contextTokens: 8_192 }, baseUrl: 'http://localhost:11434', model: 'm', system: 's', prompt: 'p' }),
    ).rejects.toThrow(/context window/);
  });

  it('falls back from json_schema to json_object on OpenAI-compatible servers', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'response_format json_schema not supported' } }), { status: 400 }))
      .mockResolvedValueOnce(streamResponse(['data: {"choices":[{"delta":{"content":"{}"}}]}\n\n', 'data: [DONE]\n\n'], 'text/event-stream'));
    vi.stubGlobal('fetch', fetchMock);
    const text = await chatLocal({
      config: { preset: 'lmstudio', api: 'openai', baseUrl: '', contextTokens: 32_768 },
      baseUrl: 'http://localhost:1234/v1',
      model: 'm',
      apiKey: 'secret',
      system: 's',
      prompt: 'p',
    });
    expect(text).toBe('{}');
    const first = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    const second = JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string);
    expect(first.response_format.type).toBe('json_schema');
    expect(second.response_format.type).toBe('json_object');
    expect((fetchMock.mock.calls[1][1] as RequestInit).headers).toHaveProperty('Authorization', 'Bearer secret');
  });

  it('explains an unreachable server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(listLocalModels({ preset: 'ollama', api: 'ollama', baseUrl: '', contextTokens: 8_192 }, 'http://localhost:11434')).rejects.toThrow(/CORS/);
  });
});
