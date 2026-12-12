import type { AnalysisResult, ScanStage } from '../types';
import { fetchRepository } from './github';
import { buildUserPrompt, SYSTEM_PROMPT } from './prompt';
import { PROVIDERS, type ProviderId } from './providers';
import { runAnalysis } from './llm';
import { redactSecrets } from './redact';

const CACHE_TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, { result: AnalysisResult; at: number }>();

export interface ScanOptions {
  repoUrl: string;
  provider: ProviderId;
  model: string;
  apiKey: string;
  githubToken?: string;
  signal?: AbortSignal;
  onStage?: (s: ScanStage) => void;
}

export async function scanRepository(opts: ScanOptions): Promise<AnalysisResult> {
  const { repoUrl, provider, model, apiKey, githubToken, signal, onStage } = opts;
  if (!apiKey) throw new Error(`Add your ${PROVIDERS[provider].vendor} API key in Settings to run a scan.`);

  const repo = await fetchRepository(repoUrl, { token: githubToken, signal, onStage });
  const repoName = `${repo.ref.owner}/${repo.ref.repo}`;
  const key = `${repoName}@${repo.ref.branch}|${provider}|${model}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.result;

  // Redact secrets before anything is sent to a third-party model provider.
  let redactions = 0;
  const files = repo.files.map((f) => {
    const r = redactSecrets(f.path, f.content);
    redactions += r.count;
    return { path: f.path, content: r.content };
  });

  const meta = {
    repo: repoName,
    branch: repo.ref.branch,
    provider: PROVIDERS[provider].vendor,
    model,
    filesScanned: repo.files.length,
    filesSkipped: repo.skipped,
    truncated: repo.truncated,
    redactions,
    scannedAt: new Date().toISOString(),
  };

  if (repo.files.length === 0) {
    return {
      meta,
      vulnerabilities: [],
      holisticRecommendations: [],
      executiveSummary: { overview: '', prioritizedActions: [] },
    };
  }

  onStage?.({ stage: 'analyzing' });
  const analysis = await runAnalysis({
    provider,
    model,
    apiKey,
    system: SYSTEM_PROMPT,
    prompt: buildUserPrompt(repoName, files, repo.truncated),
    signal,
  });

  const result: AnalysisResult = { ...analysis, meta };
  cache.set(key, { result, at: Date.now() });
  return result;
}
