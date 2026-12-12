import type { Severity } from '../types';

export const severityStyle: Record<Severity, { chip: string; bar: string; dot: string }> = {
  Critical: { chip: 'bg-red-50 text-red-800 ring-1 ring-red-200', bar: 'bg-red-600', dot: 'bg-red-600' },
  High: { chip: 'bg-orange-50 text-orange-800 ring-1 ring-orange-200', bar: 'bg-orange-600', dot: 'bg-orange-600' },
  Medium: { chip: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200', bar: 'bg-amber-500', dot: 'bg-amber-500' },
  Low: { chip: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200', bar: 'bg-sky-600', dot: 'bg-sky-600' },
  Informational: { chip: 'bg-stone-100 text-stone-700 ring-1 ring-stone-200', bar: 'bg-stone-400', dot: 'bg-stone-400' },
};

export const styleFor = (s: string) => severityStyle[s as Severity] ?? severityStyle.Informational;
