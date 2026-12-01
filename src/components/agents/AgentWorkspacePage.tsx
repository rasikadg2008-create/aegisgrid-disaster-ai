import { AlertCircle, ArrowRight, Bot, Clock } from 'lucide-react';
import type { Incident } from '../../types/disaster.ts';
import { StatusBadge } from '../common/StatusBadge.tsx';

interface AgentWorkspacePageProps {
  incidents: Incident[];
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
}

export function AgentWorkspacePage({
  incidents,
  selectedIncidentId,
  onSelectIncident,
}: AgentWorkspacePageProps) {
  const incident =
    incidents.find((i) => i.incidentId === selectedIncidentId) ?? incidents[0];

  if (!incident) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
        No incidents available. Create an analysis to inspect the 6-agent pipeline.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            AI Agent Pipeline &amp; Orchestrator
          </h1>
          <p className="mt-1 text-sm text-slate-400 max-w-2xl">
            Structured 6-agent workflow execution trace. Each specialized agent executes a bounded module with typed inputs, outputs, and explicit warnings.
          </p>
        </div>

        <div>
          <label htmlFor="agent-incident-select" className="sr-only">
            Select incident
          </label>
          <select
            id="agent-incident-select"
            value={incident.incidentId}
            onChange={(e) => onSelectIncident(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
          >
            {incidents.map((i) => (
              <option key={i.incidentId} value={i.incidentId}>
                {i.incidentName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Transparency & Architecture Notice */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
        <div className="flex items-start gap-2.5 text-slate-300">
          <Bot className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-100">
              Orchestrator Execution Mode:{' '}
              {incident.dataMode === 'demo_simulated'
                ? 'DEMO / SIMULATED DATA'
                : 'Live Server-Side Gemini Orchestration'}
            </p>
            <p className="text-slate-400 mt-0.5">
              {incident.visionModelLabel} · Deterministic 6-stage pipeline (no uncontrolled recursive calls).
            </p>
          </div>
        </div>
        <span className="font-mono text-slate-400 shrink-0">
          Analysed:{' '}
          {incident.analyzedAt
            ? new Date(incident.analyzedAt).toLocaleString()
            : 'Pending'}
        </span>
      </div>

      {/* Pipeline Flow Strip */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
        {incident.agentResults.map((agent, idx) => (
          <div key={agent.agentId} className="flex items-center gap-2">
            <span className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-200 font-medium">
              {idx + 1}. {agent.agentName}
            </span>
            {idx < incident.agentResults.length - 1 && (
              <ArrowRight className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
            )}
          </div>
        ))}
      </div>

      {/* Agent Cards Grid */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {incident.agentResults.map((agent, index) => (
          <section
            key={agent.agentId}
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-mono text-slate-400">
                    Agent 0{index + 1} · {agent.agentId}
                  </p>
                  <h2 className="text-base font-semibold text-slate-100 mt-0.5">
                    {agent.agentName}
                  </h2>
                </div>
                <StatusBadge level={agent.status} />
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                {agent.roleDescription}
              </p>

              {/* Structured Result Payload */}
              {agent.result !== null && (
                <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                  <p className="text-[11px] font-semibold text-slate-400 mb-1.5">
                    Structured Output Summary
                  </p>
                  <pre className="text-[11px] text-sky-200 overflow-x-auto whitespace-pre-wrap font-mono">
                    {JSON.stringify(agent.result, null, 2)}
                  </pre>
                </div>
              )}

              {agent.warnings.length > 0 && (
                <div className="space-y-1">
                  {agent.warnings.map((w, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
                    >
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400"
                        aria-hidden="true"
                      />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {agent.errors.length > 0 && (
                <div className="space-y-1">
                  {agent.errors.map((err, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                    >
                      {err}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-[11px] font-mono text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden="true" />
                <span>
                  {agent.durationMs !== null ? `${agent.durationMs} ms` : '-'}
                </span>
              </span>
              <span>
                {agent.completionTime
                  ? new Date(agent.completionTime).toLocaleTimeString()
                  : 'Incomplete'}
              </span>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
