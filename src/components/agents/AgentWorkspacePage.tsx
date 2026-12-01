import { AlertCircle, ArrowRight, ClipboardList, Clock } from 'lucide-react';
import type { Incident } from '../../types/disaster.ts';
import { StatusBadge } from '../common/StatusBadge.tsx';

interface AgentWorkspacePageProps {
  incidents: Incident[];
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
}

function renderReadableResult(result: unknown) {
  if (!result || typeof result !== 'object') {
    return <p className="text-xs text-slate-700">{String(result)}</p>;
  }
  const entries = Object.entries(result as Record<string, unknown>);
  if (entries.length === 0) {
    return <p className="text-xs text-slate-600">No structured fields recorded.</p>;
  }
  return (
    <dl className="grid grid-cols-1 gap-1.5 text-xs">
      {entries.map(([key, val]) => {
        const readableKey = key
          .replace(/([A-Z])/g, ' $1')
          .replace(/^./, (c) => c.toUpperCase());
        const readableVal =
          typeof val === 'boolean'
            ? val
              ? 'Yes'
              : 'No'
            : Array.isArray(val)
              ? val.join(', ') || 'None'
              : typeof val === 'object' && val !== null
                ? JSON.stringify(val)
                : String(val ?? '—');
        return (
          <div key={key} className="flex flex-wrap justify-between gap-2">
            <dt className="font-medium text-slate-600">{readableKey}:</dt>
            <dd className="font-mono font-medium text-slate-900 text-right">
              {readableVal}
            </dd>
          </div>
        );
      })}
    </dl>
  );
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
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-700">
        No incidents available. Run an assessment to inspect the workflow stages.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Assessment Workflow Log
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Step-by-step execution record for each stage of the incident assessment, including inputs, warnings, and timing.
          </p>
        </div>

        <div>
          <label
            htmlFor="workflow-incident-select"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Selected Incident
          </label>
          <select
            id="workflow-incident-select"
            value={incident.incidentId}
            onChange={(e) => onSelectIncident(e.target.value)}
            className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
          >
            {incidents.map((i) => (
              <option key={i.incidentId} value={i.incidentId}>
                {i.incidentName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Execution Mode Notice */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
        <div className="flex items-start gap-2.5 text-slate-800">
          <ClipboardList
            className="h-4 w-4 text-blue-700 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold text-slate-900">
              Source Mode:{' '}
              {incident.dataMode === 'demo_simulated'
                ? 'Sample data — not live operational information'
                : 'Gemini API Server Assessment'}
            </p>
            <p className="text-slate-600 mt-0.5">
              {incident.visionModelLabel} · Fixed 6-stage sequential workflow
            </p>
          </div>
        </div>
        <span className="font-mono font-medium text-slate-700 shrink-0">
          Completed:{' '}
          {incident.analyzedAt
            ? new Date(incident.analyzedAt).toLocaleString()
            : 'Pending'}
        </span>
      </div>

      {/* Stage Strip */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
        {incident.agentResults.map((agent, idx) => (
          <div key={agent.agentId} className="flex items-center gap-2">
            <span className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 font-semibold">
              {idx + 1}. {agent.agentName}
            </span>
            {idx < incident.agentResults.length - 1 && (
              <ArrowRight
                className="h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
            )}
          </div>
        ))}
      </div>

      {/* Stage Cards Grid */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {incident.agentResults.map((agent, index) => (
          <section
            key={agent.agentId}
            className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-mono font-medium text-slate-500">
                    Stage 0{index + 1} · {agent.agentId}
                  </p>
                  <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                    {agent.agentName}
                  </h2>
                </div>
                <StatusBadge level={agent.status} />
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                {agent.roleDescription}
              </p>

              {/* Human-Readable Output Summary + Collapsible JSON */}
              {agent.result !== null && (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-800">
                    Stage Findings
                  </p>
                  {renderReadableResult(agent.result)}

                  <details className="pt-1 border-t border-slate-200">
                    <summary className="cursor-pointer text-[11px] font-medium text-blue-800 hover:underline">
                      View raw technical JSON
                    </summary>
                    <pre className="mt-2 text-[11px] text-slate-800 bg-white p-2 rounded border border-slate-200 overflow-x-auto whitespace-pre-wrap font-mono">
                      {JSON.stringify(agent.result, null, 2)}
                    </pre>
                  </details>
                </div>
              )}

              {agent.warnings.length > 0 && (
                <div className="space-y-1">
                  {agent.warnings.map((w, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
                    >
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-800"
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
                      className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
                    >
                      {err}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-[11px] font-mono text-slate-600 tabular-nums">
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
