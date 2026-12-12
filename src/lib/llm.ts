import type { ModelAnalysis } from '../types';
import type { ProviderId } from './providers';
import { analysisJsonSchema } from './schema';

export interface LlmRequest {
  provider: ProviderId;
  model: string;
  apiKey: string;
  system: string;
  prompt: string;
  signal?: AbortSignal;
}

/** Claude models that accept server-side refusal fallbacks (`fallbacks: "default"`). */
const CLAUDE_FALLBACK_MODELS = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
]);

async function callAnthropic({ model, apiKey, system, prompt, signal }: LlmRequest): Promise<string> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // Bring-your-own-key: the key belongs to the person using this page and never leaves their browser except to Anthropic.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  const useFallbacks = CLAUDE_FALLBACK_MODELS.has(model);
  const stream = client.beta.messages.stream(
    {
      model,
      max_tokens: 64000,
      system,
      messages: [{ role: 'user', content: prompt }],
      output_config: {
        effort: 'high',
        format: { type: 'json_schema', schema: analysisJsonSchema as unknown as Record<string, unknown> },
      },
      // Security code review can trip safety classifiers; let the API retry on a fallback model.
      ...(useFallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    },
    { signal },
  );
  const message = await stream.finalMessage();

  if (message.stop_reason === 'refusal') {
    const why = message.stop_details?.explanation;
    throw new Error(`Claude declined to analyze this repository${why ? `: ${why}` : '.'}`);
  }
  if (message.stop_reason === 'max_tokens') {
    throw new Error('The model ran out of output tokens before finishing. Try a smaller repository.');
  }
  const text = message.content
    .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return text;
}

async function callOpenAI({ model, apiKey, system, prompt, signal }: LlmRequest): Promise<string> {
  const { default: OpenAI } = await import('openai');
  const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true });

  const response = await client.responses.create(
    {
      model,
      instructions: system,
      input: prompt,
      text: {
        format: {
          type: 'json_schema',
          name: 'security_analysis',
          strict: true,
          schema: analysisJsonSchema as unknown as Record<string, unknown>,
        },
      },
    },
    { signal },
  );

  if (response.status === 'incomplete') {
    throw new Error(`The model stopped early (${response.incomplete_details?.reason ?? 'incomplete'}). Try a smaller repository.`);
  }
  for (const item of response.output) {
    if (item.type === 'message') {
      for (const part of item.content) {
        if (part.type === 'refusal') throw new Error(`The model declined: ${part.refusal}`);
      }
    }
  }
  return response.output_text;
}

async function callGemini({ model, apiKey, system, prompt, signal }: LlmRequest): Promise<string> {
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: system,
      responseMimeType: 'application/json',
      responseJsonSchema: analysisJsonSchema,
      abortSignal: signal,
    },
  });
  const finish = response.candidates?.[0]?.finishReason;
  if (finish && finish !== 'STOP') {
    throw new Error(`Gemini stopped early (${finish}).`);
  }
  return response.text ?? '';
}

function parseAnalysis(text: string): ModelAnalysis {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new Error('The model returned malformed JSON. Please try again.');
  }
  const d = data as Partial<ModelAnalysis>;
  if (!Array.isArray(d.vulnerabilities) || !Array.isArray(d.holisticRecommendations) || !d.executiveSummary) {
    throw new Error('The model response is missing required sections. Please try again.');
  }
  return {
    vulnerabilities: d.vulnerabilities.map((v) => ({ ...v, line: v.line ?? null, sources: v.sources ?? [] })),
    holisticRecommendations: d.holisticRecommendations.map((r) => ({ ...r, sources: r.sources ?? [] })),
    executiveSummary: {
      overview: d.executiveSummary.overview ?? '',
      prioritizedActions: [...(d.executiveSummary.prioritizedActions ?? [])].sort((a, b) => a.rank - b.rank),
    },
  };
}

function friendlyError(err: unknown, provider: ProviderId): Error {
  if (err instanceof DOMException && err.name === 'AbortError') return new Error('Scan cancelled.');
  const e = err as { status?: number; message?: string; name?: string };
  if (e?.name === 'APIUserAbortError') return new Error('Scan cancelled.');
  const label = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google' }[provider];
  if (e?.status === 401 || e?.status === 403) return new Error(`${label} rejected the API key. Check it in Settings.`);
  if (e?.status === 404) return new Error(`${label} does not recognise that model ID. Pick another model in Settings.`);
  if (e?.status === 429) return new Error(`${label} rate limit or quota reached. Wait a moment and try again.`);
  if (e?.status === 400 && /context|too long|token/i.test(e.message ?? '')) {
    return new Error('The repository is too large for this model\'s context window. Try a model with a larger context.');
  }
  return err instanceof Error ? err : new Error(String(err));
}

export async function runAnalysis(req: LlmRequest): Promise<ModelAnalysis> {
  try {
    const text =
      req.provider === 'anthropic' ? await callAnthropic(req)
      : req.provider === 'openai' ? await callOpenAI(req)
      : await callGemini(req);
    if (!text) throw new Error('The model returned an empty response.');
    return parseAnalysis(text);
  } catch (err) {
    throw friendlyError(err, req.provider);
  }
}

/** Fetch the model IDs the key can use, for the model picker. */
export async function listModels(provider: ProviderId, apiKey: string): Promise<string[]> {
  try {
    if (provider === 'anthropic') {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
      const ids: string[] = [];
      for await (const m of client.models.list()) ids.push(m.id);
      return ids;
    }
    if (provider === 'openai') {
      const { default: OpenAI } = await import('openai');
      const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true });
      const ids: string[] = [];
      for await (const m of client.models.list()) ids.push(m.id);
      return ids
        .filter((id) => /^(gpt-|o\d)/.test(id) && !/(audio|realtime|tts|transcribe|image|search|embedding)/.test(id))
        .sort()
        .reverse();
    }
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const ids: string[] = [];
    const pager = await ai.models.list();
    for await (const m of pager) {
      if (m.name && m.supportedActions?.includes('generateContent') && /gemini/.test(m.name)) {
        ids.push(m.name.replace(/^models\//, ''));
      }
    }
    return ids;
  } catch (err) {
    throw friendlyError(err, provider);
  }
}
