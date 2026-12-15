import { useMemo, useState } from 'react';
import { SEVERITIES, type AnalysisResult, type Severity } from '../types';
import { downloadReportPdf } from '../lib/pdf';
import { ExecutiveReport } from './ExecutiveReport';
import { FindingCard, SourceList } from './FindingCard';
import { styleFor } from './severity';
import { CheckCircleIcon } from './icons/CheckCircleIcon';
import { DownloadIcon } from './icons/DownloadIcon';
import { ShieldCheckIcon } from './icons/ShieldCheckIcon';
import { GithubIcon } from './icons/GithubIcon';

type Tab = 'summary' | 'findings' | 'recommendations';

export function ResultsDisplay({ result }: { result: AnalysisResult }) {
  const { meta, vulnerabilities, holisticRecommendations, executiveSummary } = result;
  const [tab, setTab] = useState<Tab>('summary');
  const [filter, setFilter] = useState<Severity | 'All'>('All');
  const [exporting, setExporting] = useState(false);

  const counts = useMemo(() => {
    const c = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>;
    for (const v of vulnerabilities) if (v.severity in c) c[v.severity]++;
    return c;
  }, [vulnerabilities]);

  const sorted = useMemo(
    () => [...vulnerabilities].sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity)),
    [vulnerabilities],
  );
  const visible = filter === 'All' ? sorted : sorted.filter((v) => v.severity === filter);
  const repoHref = `https://github.com/${meta.repo}`;
  const blobBase = `${repoHref}/blob/${encodeURIComponent(meta.branch)}`;

  const exportPdf = async () => {
    setExporting(true);
    try {
      await downloadReportPdf(result);
    } finally {
      setExporting(false);
    }
  };

  if (meta.filesScanned === 0) {
    return (
      <div className="card mx-auto max-w-2xl p-10 text-center animate-fade-up">
        <p className="label">Nothing to scan</p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight">No analyzable files found</h2>
        <p className="mt-3 text-body">
          <span className="font-mono">{meta.repo}</span> has no source, IaC or config files Guardian recognises (Terraform, Dockerfiles, Kubernetes YAML, JS/TS, Python, Go, Java and more).
        </p>
      </div>
    );
  }

  const clean = vulnerabilities.length === 0;

  return (
    <div className="animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="label">Security report</p>
          <h2 className="mt-2 flex items-center gap-2.5 text-[clamp(1.5rem,3vw,2rem)] font-bold leading-tight tracking-tight">
            <a href={repoHref} target="_blank" rel="noopener noreferrer" className="hover:text-accent">{meta.repo}</a>
          </h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-muted">
            <span className="inline-flex items-center gap-1"><GithubIcon className="size-3" />{meta.branch}</span>
            <span>{meta.filesScanned} files</span>
            <span>{meta.provider} · {meta.model}</span>
          </p>
        </div>
        <button onClick={exportPdf} disabled={exporting} className="btn-outline">
          <DownloadIcon className="size-4 opacity-70" />
          {exporting ? 'Preparing…' : 'Download PDF'}
        </button>
      </div>

      {(meta.truncated || meta.filesSkipped > 0) && (
        <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {meta.truncated && 'This repository is larger than the scan budget, so Guardian audited a prioritized subset (IaC first, then source, then config). '}
          {meta.filesSkipped > 0 && `${meta.filesSkipped} file${meta.filesSkipped === 1 ? '' : 's'} could not be downloaded and were skipped.`}
        </p>
      )}

      <p className="mt-5 text-xs leading-relaxed text-muted">
        {meta.codeStayedLocal && `Analyzed by a model on this computer: the code never left it. `}
        {meta.redactions > 0 && `${meta.redactions} likely secret value${meta.redactions === 1 ? ' was' : 's were'} redacted before the code was sent to ${meta.provider}. `}
        AI findings can be wrong, and a malicious repository may try to manipulate them. Verify before acting, and check where a link goes before opening it.
      </p>

      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {SEVERITIES.map((s) => (
          <button
            key={s}
            onClick={() => {
              setTab('findings');
              setFilter(counts[s] ? s : 'All');
            }}
            className="card card-hover p-4 text-left"
          >
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <span className={`size-1.5 rounded-full ${styleFor(s).dot}`} />
              {s === 'Informational' ? 'Info' : s}
            </span>
            <span className="mt-1 block text-[1.75rem] font-bold leading-tight">{counts[s]}</span>
          </button>
        ))}
      </div>

      {clean ? (
        <div className="card mt-8 p-10 text-center">
          <CheckCircleIcon className="mx-auto size-12 text-emerald-600" />
          <h3 className="mt-4 text-xl font-bold">No vulnerabilities found</h3>
          <p className="mx-auto mt-2 max-w-md text-body">
            The model found no issues in the files it reviewed. Automated review is not a guarantee, so keep scanning in CI.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-10 inline-flex rounded-full border border-line bg-card p-1" role="tablist">
            {(
              [
                ['summary', 'Executive summary'],
                ['findings', `Findings · ${vulnerabilities.length}`],
                ['recommendations', 'Recommendations'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition-all duration-300 ease-out-expo ${
                  tab === id ? 'bg-ink text-paper' : 'text-body hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-8">
            {tab === 'summary' && <ExecutiveReport summary={executiveSummary} />}

            {tab === 'findings' && (
              <div>
                <div className="mb-5 flex flex-wrap gap-1.5">
                  {(['All', ...SEVERITIES] as const).map((s) => {
                    const n = s === 'All' ? vulnerabilities.length : counts[s];
                    if (s !== 'All' && n === 0) return null;
                    return (
                      <button
                        key={s}
                        onClick={() => setFilter(s)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          filter === s ? 'bg-ink text-paper' : 'bg-paper-2 text-body hover:bg-accent-soft hover:text-ink'
                        }`}
                      >
                        {s} <span className="opacity-60">{n}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-3">
                  {visible.map((v, i) => (
                    <FindingCard key={`${v.fileName}-${v.line}-${i}`} finding={v} blobBase={blobBase} />
                  ))}
                </div>
              </div>
            )}

            {tab === 'recommendations' && (
              <div className="grid gap-4 md:grid-cols-2">
                {holisticRecommendations.map((r) => (
                  <div key={r.title} className="card card-hover p-6">
                    <div className="mb-3 grid size-10 place-items-center rounded-lg bg-paper-2">
                      <ShieldCheckIcon className="size-5 text-accent" />
                    </div>
                    <h4 className="font-semibold">{r.title}</h4>
                    <p className="mt-1.5 text-sm leading-relaxed text-body">{r.description}</p>
                    <SourceList sources={r.sources} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
