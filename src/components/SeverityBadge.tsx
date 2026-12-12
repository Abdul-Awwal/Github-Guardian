import { styleFor } from './severity';

export function SeverityBadge({ severity }: { severity: string }) {
  const s = styleFor(severity);
  return (
    <span className={`chip ${s.chip}`}>
      <span className={`size-1.5 rounded-full ${s.dot}`} />
      {severity}
    </span>
  );
}
