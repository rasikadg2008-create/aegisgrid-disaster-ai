import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  XCircle,
} from 'lucide-react';
import type { PriorityCategory, SeverityLevel } from '../../types/disaster.ts';

interface StatusBadgeProps {
  level: SeverityLevel | PriorityCategory | string;
  compact?: boolean;
}

export function StatusBadge({ level, compact = false }: StatusBadgeProps) {
  const normalized = level.toLowerCase().trim();

  if (
    normalized === 'critical' ||
    normalized === 'severe' ||
    normalized === 'failed' ||
    normalized === 'exceeds 10 m'
  ) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold text-red-800 ${
          compact
            ? 'text-xs'
            : 'text-xs px-2 py-0.5 rounded bg-red-50 border border-red-300'
        } whitespace-nowrap shrink-0`}
      >
        <AlertOctagon className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
        <span>{level}</span>
      </span>
    );
  }

  if (normalized === 'rejected') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold text-red-800 ${
          compact
            ? 'text-xs'
            : 'text-xs px-2 py-0.5 rounded bg-red-50 border border-red-300'
        } whitespace-nowrap shrink-0`}
      >
        <XCircle className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
        <span>{level}</span>
      </span>
    );
  }

  if (normalized === 'high') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold text-orange-900 ${
          compact
            ? 'text-xs'
            : 'text-xs px-2 py-0.5 rounded bg-orange-50 border border-orange-300'
        } whitespace-nowrap shrink-0`}
      >
        <AlertTriangle className="w-3.5 h-3.5 text-orange-700 shrink-0" aria-hidden="true" />
        <span>{level}</span>
      </span>
    );
  }

  if (
    normalized === 'moderate' ||
    normalized === 'warning' ||
    normalized === 'degraded' ||
    normalized === 'pending review' ||
    normalized === 'pending_review' ||
    normalized === 'caution'
  ) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold text-amber-900 ${
          compact
            ? 'text-xs'
            : 'text-xs px-2 py-0.5 rounded bg-amber-50 border border-amber-300'
        } whitespace-nowrap shrink-0`}
      >
        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
        <span>{level}</span>
      </span>
    );
  }

  if (
    normalized === 'completed' ||
    normalized === 'connected' ||
    normalized === 'approved' ||
    normalized === 'low' ||
    normalized === 'no obvious damage' ||
    normalized === 'clear' ||
    normalized === 'available' ||
    normalized === 'within target'
  ) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold text-emerald-900 ${
          compact
            ? 'text-xs'
            : 'text-xs px-2 py-0.5 rounded bg-emerald-50 border border-emerald-300'
        } whitespace-nowrap shrink-0`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
        <span>{level}</span>
      </span>
    );
  }

  if (
    normalized === 'monitoring' ||
    normalized === 'running' ||
    normalized === 'staged' ||
    normalized === 'deployed'
  ) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold text-blue-900 ${
          compact
            ? 'text-xs'
            : 'text-xs px-2 py-0.5 rounded bg-blue-50 border border-blue-300'
        } whitespace-nowrap shrink-0`}
      >
        <Info className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
        <span>{level}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium text-slate-800 ${
        compact
          ? 'text-xs'
          : 'text-xs px-2 py-0.5 rounded bg-slate-100 border border-slate-300'
      } whitespace-nowrap shrink-0`}
    >
      <HelpCircle className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
      <span>{level}</span>
    </span>
  );
}
