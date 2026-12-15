/**
 * Client for local model servers. Plain fetch with only Content-Type and an
 * optional Authorization header, so CORS preflights stay simple for every server.
 */
import { outputReserve, type LocalConfig } from './local';
import { analysisJsonSchema } from './schema';

export class LocalServerError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'LocalServerError';
  }
}

export interface LocalChatRequest {
  config: LocalConfig;
  baseUrl: string;
  model: string;
  apiKey?: string;
  system: string;
  prompt: string;
  signal?: AbortSignal;
  onProgress?: (receivedChars: number) => void;
}

function headers(apiKey?: string): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) h.Authorization = `Bearer ${apiKey}`;
  return h;
}

async function request(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    if (init.signal?.aborted) throw err;
    throw new LocalServerError(
      `Couldn't reach ${new URL(url).origin}. Check that the server is running and that it allows requests from this page (see the CORS note in Settings).`,
    );
  }
  if (!res.ok) {
    let detail = '';
    try {
      const text = await res.text();
      const body = JSON.parse(text) as { error?: string | { message?: string } };
      detail = typeof body.error === 'string' ? body.error : body.error?.message ?? text;
    } catch {
      /* non-JSON error body */
    }
    throw new LocalServerError(detail ? `Server error ${res.status}: ${detail.slice(0, 300)}` : `Server error ${res.status} ${res.statusText}`, res.status);
  }
  return res;
}

/** Yields complete lines from a streamed response body. */
async function* lines(res: Response): AsyncGenerator<string> {
  if (!res.body) {
    yield* (await res.text()).split('\n');
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      yield buffer.slice(0, nl).replace(/\r$/, '');
      buffer = buffer.slice(nl + 1);
    }
  }
  buffer += decoder.decode();
  if (buffer) yield buffer;
}

const truncatedError = () =>
  new LocalServerError('The model ran out of room before finishing the report. Pick a larger context window in Settings or scan a smaller repository.');

/** Ollama native API: supports num_ctx and JSON-schema constrained output. */
async function chatOllama(req: LocalChatRequest): Promise<string> {
  const { baseUrl, model, apiKey, system, prompt, signal, onProgress, config } = req;
  const res = await request(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: headers(apiKey),
    signal,
    body: JSON.stringify({
      model,
      stream: true,
      format: analysisJsonSchema,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
      options: { num_ctx: config.contextTokens, num_predict: outputReserve(config.contextTokens), temperature: 0 },
    }),
  });

  let text = '';
  for await (const line of lines(res)) {
    if (!line.trim()) continue;
    const chunk = JSON.parse(line) as { error?: string; message?: { content?: string }; done?: boolean; done_reason?: string };
    if (chunk.error) throw new LocalServerError(chunk.error);
    if (chunk.message?.content) {
      text += chunk.message.content;
      onProgress?.(text.length);
    }
    if (chunk.done && chunk.done_reason === 'length') throw truncatedError();
  }
  return text;
}

type ResponseFormat = Record<string, unknown> | undefined;

const RESPONSE_FORMATS: ResponseFormat[] = [
  { type: 'json_schema', json_schema: { name: 'security_analysis', strict: true, schema: analysisJsonSchema } },
  { type: 'json_object' },
  undefined,
];

/** OpenAI-compatible chat completions (LM Studio, llama.cpp, vLLM, LocalAI, Jan...). */
async function chatOpenAICompatible(req: LocalChatRequest): Promise<string> {
  const { baseUrl, model, apiKey, system, prompt, signal, onProgress, config } = req;

  // Servers differ in which response_format they accept; fall back from strict schema to JSON mode to none.
  for (let i = 0; i < RESPONSE_FORMATS.length; i++) {
    const format = RESPONSE_FORMATS[i];
    let res: Response;
    try {
      res = await request(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: headers(apiKey),
        signal,
        body: JSON.stringify({
          model,
          stream: true,
          temperature: 0,
          max_tokens: outputReserve(config.contextTokens),
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
          ...(format ? { response_format: format } : {}),
        }),
      });
    } catch (err) {
      const retryable = err instanceof LocalServerError && [400, 422, 500, 501].includes(err.status ?? 0);
      if (retryable && i < RESPONSE_FORMATS.length - 1) continue;
      throw err;
    }

    // Some servers ignore stream: true and return a single JSON body.
    if (res.headers.get('content-type')?.includes('application/json')) {
      const body = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
      const choice = body.choices?.[0];
      if (choice?.finish_reason === 'length') throw truncatedError();
      return choice?.message?.content ?? '';
    }

    let text = '';
    for await (const line of lines(res)) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') break;
      const chunk = JSON.parse(data) as {
        error?: { message?: string };
        choices?: { delta?: { content?: string }; finish_reason?: string | null }[];
      };
      if (chunk.error) throw new LocalServerError(chunk.error.message ?? 'The server reported an error.');
      const choice = chunk.choices?.[0];
      if (choice?.delta?.content) {
        text += choice.delta.content;
        onProgress?.(text.length);
      }
      if (choice?.finish_reason === 'length') throw truncatedError();
    }
    return text;
  }
  throw new LocalServerError('The server rejected every request format.');
}

/** Local models get the schema in the prompt as well; small models follow it far better that way. */
export function withInlineSchema(system: string): string {
  return `${system}\n\nReturn exactly one JSON object, with no prose and no code fences, that matches this JSON Schema:\n${JSON.stringify(analysisJsonSchema)}`;
}

export function chatLocal(req: LocalChatRequest): Promise<string> {
  return req.config.api === 'ollama' ? chatOllama(req) : chatOpenAICompatible(req);
}

export async function listLocalModels(config: LocalConfig, baseUrl: string, apiKey?: string): Promise<string[]> {
  if (config.api === 'ollama') {
    const res = await request(`${baseUrl}/api/tags`, { headers: headers(apiKey) });
    const body = (await res.json()) as { models?: { name?: string; model?: string }[] };
    return (body.models ?? []).map((m) => m.name ?? m.model ?? '').filter(Boolean);
  }
  const res = await request(`${baseUrl}/models`, { headers: headers(apiKey) });
  const body = (await res.json()) as { data?: { id?: string }[] };
  return (body.data ?? []).map((m) => m.id ?? '').filter(Boolean);
}
