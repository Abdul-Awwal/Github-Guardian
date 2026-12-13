import { useState } from 'react';
import type { Source, Vulnerability } from '../types';
import { SeverityBadge } from './SeverityBadge';
import { styleFor } from './severity';
import { ClockIcon } from './icons/ClockIcon';
import { ExternalIcon } from './icons/UiIcons';
import { displayHost, safeUrl } from '../lib/sanitize';

export function SourceList({ sources }: { sources: Source[] }) {
  // Links come from model output, so re-check each one at render time and always show the real host.
  const safe = sources.flatMap((s) => {
    const href = safeUrl(s.url);
    return href ? [{ ...s, href, host: displayHost(href) }] : [];
  });
  if (!safe.length) return null;
  return (
    <div className="mt-4">
      <p className="mb-1.5 text-xs font-semibold text-muted">Sources</p>
      <ul className="flex flex-wrap gap-1.5">
        {safe.map((s) => (
          <li key={s.href}>
            <a
              href={s.href}
              target="_blank"
              rel="noopener noreferrer nofollow"
              referrerPolicy="no-referrer"
              title={s.href}
              className="inline-flex max-w-sm items-center gap-1.5 rounded bg-accent-soft px-2 py-1 font-mono text-[0.7rem] text-accent transition-colors hover:text-accent-hover"
            >
              <span className="truncate">{s.title}</span>
              <span className="shrink-0 text-muted">{s.host}</span>
              <ExternalIcon className="size-3 shrink-0" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FindingCard({ finding, blobBase }: { finding: Vulnerability; blobBase: string }) {
  const [open, setOpen] = useState(finding.severity === 'Critical' || finding.severity === 'High');
  const fileHref = `${blobBase}/${finding.fileName.split('/').map(encodeURIComponent).join('/')}${finding.line ? `#L${finding.line}` : ''}`;

  return (
    <article className="card card-hover relative overflow-hidden">
      <span className={`absolute inset-y-0 left-0 w-[3px] ${styleFor(finding.severity).bar}`} />
      <button onClick={() => setOpen((o) => !o)} className="w-full px-6 py-5 text-left" aria-expanded={open}>
        <div className="flex flex-wrap items-center gap-1.5">
          <SeverityBadge severity={finding.severity} />
          <span className="chip bg-paper-2 text-body"><ClockIcon className="size-3" />{finding.timeToFix}</span>
        </div>
        <h4 className="mt-2.5 font-semibold leading-snug">{finding.description}</h4>
        <p className="mt-1.5 truncate font-mono text-xs text-muted">
          {finding.fileName}
          {finding.line ? `:${finding.line}` : ''}
        </p>
      </button>
      {open && (
        <div className="border-t border-line px-6 pb-6 pt-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold text-muted">Recommendation</p>
            <a href={fileHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover">
              View file <ExternalIcon className="size-3" />
            </a>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-[#1a1a1a] p-4 font-mono text-[0.8rem] leading-relaxed text-[#f4f1ec]">
            <code>{finding.recommendation}</code>
          </pre>
          <SourceList sources={finding.sources} />
        </div>
      )}
    </article>
  );
}
