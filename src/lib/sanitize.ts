/**
 * The model's output is shaped by the repository being scanned, so it is
 * attacker-influenced. Everything the UI and PDF render passes through here.
 */
import {
  SEVERITIES,
  TIME_TO_FIX,
  type ExecutiveSummary,
  type HolisticRecommendation,
  type ModelAnalysis,
  type PrioritizedAction,
  type Severity,
  type Source,
  type TimeToFix,
  type Vulnerability,
} from '../types';

const LIMITS = {
  findings: 200,
  recommendations: 30,
  actions: 30,
  sources: 8,
  short: 300, // titles, file names
  text: 4_000, // descriptions, rationales
  code: 12_000, // recommendations with code samples
  overview: 8_000,
  url: 2_000,
};

/** Returns a normalised https URL, or null if the URL is unsafe or malformed. */
export function safeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > LIMITS.url) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:') return null;
    if (url.username || url.password) return null; // https://owasp.org@evil.example tricks
    return url.href;
  } catch {
    return null;
  }
}

/** Hostname shown next to each link so the real destination is always visible. */
export function displayHost(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}

function str(v: unknown, max: number, fallback = ''): string {
  if (typeof v !== 'string') return fallback;
  // Strip control characters other than tab/newline; cap length.
  const clean = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

function arr(v: unknown, max: number): Record<string, unknown>[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)).slice(0, max);
}

function sources(v: unknown): Source[] {
  const out: Source[] = [];
  for (const s of arr(v, LIMITS.sources * 2)) {
    const url = safeUrl(s.url);
    const title = str(s.title, LIMITS.short).trim();
    if (url) out.push({ title: title || displayHost(url), url });
    if (out.length >= LIMITS.sources) break;
  }
  return out;
}

function line(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 10_000_000 ? v : null;
}

const severity = (v: unknown): Severity => oneOf(v, SEVERITIES, 'Informational');
const timeToFix = (v: unknown): TimeToFix => oneOf(v, TIME_TO_FIX, 'Medium (1-4 hours)');

export function sanitizeAnalysis(data: unknown): ModelAnalysis {
  if (typeof data !== 'object' || data === null) throw new Error('The model response is not a JSON object.');
  const d = data as Record<string, unknown>;
  if (!Array.isArray(d.vulnerabilities) || !Array.isArray(d.holisticRecommendations) || typeof d.executiveSummary !== 'object' || !d.executiveSummary) {
    throw new Error('The model response is missing required sections. Please try again.');
  }

  const vulnerabilities: Vulnerability[] = arr(d.vulnerabilities, LIMITS.findings)
    .map((v) => ({
      fileName: str(v.fileName, LIMITS.short, 'unknown'),
      line: line(v.line),
      severity: severity(v.severity),
      description: str(v.description, LIMITS.text),
      recommendation: str(v.recommendation, LIMITS.code),
      timeToFix: timeToFix(v.timeToFix),
      sources: sources(v.sources),
    }))
    .filter((v) => v.description);

  const holisticRecommendations: HolisticRecommendation[] = arr(d.holisticRecommendations, LIMITS.recommendations)
    .map((r) => ({ title: str(r.title, LIMITS.short), description: str(r.description, LIMITS.text), sources: sources(r.sources) }))
    .filter((r) => r.title);

  const es = d.executiveSummary as Record<string, unknown>;
  const prioritizedActions: PrioritizedAction[] = arr(es.prioritizedActions, LIMITS.actions)
    .map((a, i) => ({
      rank: typeof a.rank === 'number' && Number.isFinite(a.rank) ? a.rank : i + 1,
      title: str(a.title, LIMITS.short),
      vulnerabilityDescription: str(a.vulnerabilityDescription, LIMITS.text),
      fileName: str(a.fileName, LIMITS.short),
      riskRationale: str(a.riskRationale, LIMITS.text),
      severity: severity(a.severity),
      timeToFix: timeToFix(a.timeToFix),
    }))
    .filter((a) => a.title)
    .sort((a, b) => a.rank - b.rank)
    .map((a, i) => ({ ...a, rank: i + 1 }));

  const executiveSummary: ExecutiveSummary = { overview: str(es.overview, LIMITS.overview), prioritizedActions };
  return { vulnerabilities, holisticRecommendations, executiveSummary };
}
