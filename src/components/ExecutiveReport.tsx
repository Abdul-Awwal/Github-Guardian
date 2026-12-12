import type { ExecutiveSummary } from '../types';
import { SeverityBadge } from './SeverityBadge';
import { ClockIcon } from './icons/ClockIcon';

export function ExecutiveReport({ summary }: { summary: ExecutiveSummary }) {
  return (
    <div className="space-y-10">
      <div className="card p-6 md:p-8">
        <p className="label mb-3">Overview</p>
        <p className="max-w-3xl text-[0.95rem] leading-[1.8] text-body">{summary.overview}</p>
      </div>

      {summary.prioritizedActions.length > 0 && (
        <div>
          <p className="label mb-2">Action plan</p>
          <h3 className="mb-6 text-2xl font-bold tracking-tight">Fix these first</h3>
          <ol className="relative space-y-8 pl-7 before:absolute before:bottom-2 before:left-0 before:top-2 before:w-px before:bg-line-strong">
            {summary.prioritizedActions.map((a) => (
              <li key={`${a.rank}-${a.title}`} className="relative">
                <span className="absolute -left-7 top-0.5 grid size-6 -translate-x-1/2 place-items-center rounded-full border border-line-strong bg-paper font-mono text-[0.7rem] font-semibold">
                  {a.rank}
                </span>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h4 className="text-[1.05rem] font-semibold">{a.title}</h4>
                  <div className="flex flex-wrap gap-1.5">
                    <SeverityBadge severity={a.severity} />
                    <span className="chip bg-paper-2 text-body"><ClockIcon className="size-3" />{a.timeToFix}</span>
                  </div>
                </div>
                <p className="mt-1 font-mono text-xs text-muted">{a.fileName}</p>
                <p className="mt-3 text-sm leading-relaxed text-body">{a.vulnerabilityDescription}</p>
                <p className="mt-3 rounded-lg border border-line bg-paper-2/60 px-4 py-3 text-sm leading-relaxed text-body">
                  <span className="mr-1.5 font-semibold text-ink">Why this rank:</span>
                  {a.riskRationale}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
