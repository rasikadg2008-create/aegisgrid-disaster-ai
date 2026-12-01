import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
} from 'lucide-react';
import type { PriorityCategory, SeverityLevel } from '../../types/disaster.ts';

interface StatusBadgeProps {
  level: SeverityLevel | PriorityCategory | string;
  compact?: boolean;
}

export function StatusBadge({ level, compact = false }: StatusBadgeProps) {
  const normalized = level.toLowerCase();

  if (normalized === 'critical' || normalized === 'severe' || normalized === 'failed') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-medium text-red-400 ${
          compact ? 'text-xs' : 'text-xs px-2 py-0.5 rounded bg-red-500/10 border border-red-500/25'
        } whitespace-nowrap shrink-0`}
      >
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{level}</span>
      </span>
    );
  }

  if (normalized === 'high' || normalized === 'moderate' || normalized === 'warning' || normalized === 'degraded') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-medium text-amber-400 ${
          compact ? 'text-xs' : 'text-xs px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/25'
        } whitespace-nowrap shrink-0`}
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
    normalized === 'clear'
  ) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-medium text-emerald-400 ${
          compact ? 'text-xs' : 'text-xs px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25'
        } whitespace-nowrap shrink-0`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{level}</span>
      </span>
    );
  }

  if (normalized === 'monitoring' || normalized === 'running' || normalized === 'staged') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-medium text-sky-400 ${
          compact ? 'text-xs' : 'text-xs px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/25'
        } whitespace-nowrap shrink-0`}
      >
        <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{level}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium text-slate-300 ${
        compact ? 'text-xs' : 'text-xs px-2 py-0.5 rounded bg-slate-800 border border-slate-700'
      } whitespace-nowrap shrink-0`}
    >
      <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{level}</span>
    </span>
  );
}
