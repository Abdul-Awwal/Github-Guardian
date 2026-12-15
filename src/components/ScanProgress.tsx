import type { ScanStage } from '../types';
import { CheckIcon, SpinnerIcon } from './icons/UiIcons';

const STEPS = [
  { key: 'resolving', label: 'Resolving repository' },
  { key: 'listing', label: 'Reading file tree' },
  { key: 'fetching', label: 'Downloading files' },
  { key: 'analyzing', label: 'Auditing with AI' },
] as const;

export function ScanProgress({ stage, model, local = false, onCancel }: { stage: ScanStage; model: string; local?: boolean; onCancel: () => void }) {
  const current = STEPS.findIndex((s) => s.key === stage.stage);
  return (
    <div className="card mx-auto max-w-xl p-6 text-left animate-fade-up" role="status" aria-live="polite">
      <ol className="space-y-3.5">
        {STEPS.map((step, i) => {
          const state = i < current ? 'done' : i === current ? 'active' : 'pending';
          return (
            <li key={step.key} className="flex items-center gap-3">
              <span
                className={`grid size-6 shrink-0 place-items-center rounded-full ${
                  state === 'done' ? 'bg-ink text-paper' : state === 'active' ? 'bg-accent-soft text-accent' : 'bg-paper-2 text-muted'
                }`}
              >
                {state === 'done' ? <CheckIcon className="size-3.5" /> : state === 'active' ? <SpinnerIcon className="size-3.5 animate-spin" /> : <span className="size-1.5 rounded-full bg-current" />}
              </span>
              <span className={`text-sm ${state === 'pending' ? 'text-muted' : 'text-ink'} ${state === 'active' ? 'font-medium' : ''}`}>
                {step.label}
                {step.key === 'fetching' && stage.stage === 'fetching' && (
                  <span className="ml-2 font-mono text-xs text-muted">{stage.done}/{stage.total}</span>
                )}
                {step.key === 'analyzing' && state === 'active' && (
                  <span className="ml-2 font-mono text-xs text-muted">
                    {model} ·{' '}
                    {stage.stage === 'analyzing' && stage.received
                      ? `${stage.received.toLocaleString()} characters received`
                      : local ? 'loading the model and reading the code' : 'this can take a few minutes'}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {stage.stage === 'fetching' && stage.total > 0 && (
        <div className="mt-5 h-1 overflow-hidden rounded-full bg-paper-2">
          <div className="h-full rounded-full bg-accent transition-all duration-300" style={{ width: `${(stage.done / stage.total) * 100}%` }} />
        </div>
      )}
      <div className="mt-5 flex justify-end border-t border-line pt-4">
        <button onClick={onCancel} className="text-sm font-medium text-muted hover:text-ink">Cancel scan</button>
      </div>
    </div>
  );
}
