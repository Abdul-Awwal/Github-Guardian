export const SEVERITIES = ['Critical', 'High', 'Medium', 'Low', 'Informational'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const TIME_TO_FIX = ['Quick (< 1 hour)', 'Medium (1-4 hours)', 'Complex (> 4 hours)'] as const;
export type TimeToFix = (typeof TIME_TO_FIX)[number];

export interface Source {
  title: string;
  url: string;
}

export interface Vulnerability {
  fileName: string;
  line: number | null;
  severity: Severity;
  description: string;
  recommendation: string;
  timeToFix: TimeToFix;
  sources: Source[];
}

export interface HolisticRecommendation {
  title: string;
  description: string;
  sources: Source[];
}

export interface PrioritizedAction {
  rank: number;
  title: string;
  vulnerabilityDescription: string;
  fileName: string;
  riskRationale: string;
  severity: Severity;
  timeToFix: TimeToFix;
}

export interface ExecutiveSummary {
  overview: string;
  prioritizedActions: PrioritizedAction[];
}

/** Shape the LLM is asked to return. */
export interface ModelAnalysis {
  vulnerabilities: Vulnerability[];
  holisticRecommendations: HolisticRecommendation[];
  executiveSummary: ExecutiveSummary;
}

export interface ScanMeta {
  repo: string;
  branch: string;
  provider: string;
  model: string;
  filesScanned: number;
  filesSkipped: number;
  /** True when the repo had more analyzable content than fit in the scan budget. */
  truncated: boolean;
  /** Number of secret values redacted before the code was sent to the model. */
  redactions: number;
  /** True when the model ran on this machine (loopback server), so the code never left it. */
  codeStayedLocal: boolean;
  scannedAt: string;
}

export interface AnalysisResult extends ModelAnalysis {
  meta: ScanMeta;
}

export type ScanStage =
  | { stage: 'resolving' }
  | { stage: 'listing' }
  | { stage: 'fetching'; done: number; total: number }
  | { stage: 'analyzing'; received?: number };
