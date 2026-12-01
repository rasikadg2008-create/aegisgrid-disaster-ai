import { RefreshCw, Shield, Trash2 } from 'lucide-react';
import type { IntegrationProviderStatus } from '../../types/disaster.ts';
import { StatusBadge } from '../common/StatusBadge.tsx';

interface IntegrationsSettingsPageProps {
  providers: IntegrationProviderStatus[];
  isRefreshing: boolean;
  onRefreshHealth: () => void;
  onRequestClearData: () => void;
}

export function IntegrationsSettingsPage({
  providers,
  isRefreshing,
  onRefreshHealth,
  onRequestClearData,
}: IntegrationsSettingsPageProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Data Sources, Integrations &amp; Privacy
          </h1>
          <p className="mt-1 text-sm text-slate-400 max-w-2xl">
            Live connectivity status across AI, mapping, geocoding, routing, and extensible Earth Observation providers.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshHealth}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh Provider Status</span>
        </button>
      </div>

      {/* Providers Table */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 bg-slate-950/60 text-xs font-medium text-slate-400">
              <tr>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Config &amp; Availability</th>
                <th className="px-4 py-3">Last Request / Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {providers.map((p) => (
                <tr key={p.id} className="align-top">
                  <td className="px-4 py-3.5">
                    <div className="font-medium text-slate-100">{p.name}</div>
                    <p className="text-xs text-slate-400 mt-0.5 max-w-md">
                      {p.description}
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge level={p.status} />
                  </td>
                  <td className="px-4 py-3.5 text-xs capitalize text-slate-300">
                    {p.kind}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-300">
                    <div>
                      API Configured:{' '}
                      <span className="font-mono">
                        {p.apiConfigured ? 'Yes' : 'No'}
                      </span>
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      {p.dataAvailability}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs font-mono">
                    {p.errorState ? (
                      <span className="text-red-400">{p.errorState}</span>
                    ) : p.lastSuccessfulRequest ? (
                      <span className="text-emerald-300">
                        {new Date(p.lastSuccessfulRequest).toLocaleTimeString()}
                      </span>
                    ) : (
                      <span className="text-slate-500">No requests yet</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Privacy & Data Management */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <Shield className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1.5 text-xs text-slate-300">
            <h2 className="text-sm font-semibold text-slate-100">
              Data Privacy &amp; Local Storage Governance
            </h2>
            <p>
              Uploaded imagery is compressed in-browser and transmitted to the server-side Gemini API endpoint only when running Live AI Mode. Images are not stored permanently on disk and facial recognition is never performed.
            </p>
            <p className="text-slate-400">
              Server API keys remain strictly in backend environment variables and are never exposed in client bundles or settings forms.
            </p>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-slate-400">
            Delete all locally persisted incidents and restore default demo fixtures.
          </div>
          <button
            type="button"
            onClick={onRequestClearData}
            className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete Local Data &amp; Reset</span>
          </button>
        </div>
      </section>
    </div>
  );
}
