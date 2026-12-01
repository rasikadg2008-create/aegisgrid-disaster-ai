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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            System Status, Data Sources &amp; Privacy
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Connection status across the Gemini API, OpenStreetMap basemap, Nominatim geocoding, OSRM routing, device GNSS, and Tamil Nadu boundary validation.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshHealth}
          disabled={isRefreshing}
          className="min-h-[38px] inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh Status</span>
        </button>
      </div>

      {/* Providers Table */}
      <section className="rounded-lg border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Service / Source
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Type
                </th>
                <th scope="col" className="px-4 py-3">
                  Configuration &amp; Availability
                </th>
                <th scope="col" className="px-4 py-3">
                  Last Activity / Error
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {providers.map((p) => (
                <tr key={p.id} className="align-top">
                  <td className="px-4 py-3.5">
                    <div className="font-semibold text-slate-900">{p.name}</div>
                    <p className="text-xs text-slate-600 mt-0.5 max-w-md">
                      {p.description}
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge level={p.status} />
                  </td>
                  <td className="px-4 py-3.5 text-xs capitalize font-medium text-slate-700">
                    {p.kind}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-700">
                    <div>
                      Configured:{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {p.apiConfigured ? 'Yes' : 'No'}
                      </span>
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {p.dataAvailability}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs font-mono">
                    {p.errorState ? (
                      <span className="text-red-800 font-medium">
                        {p.errorState}
                      </span>
                    ) : p.lastSuccessfulRequest ? (
                      <span className="text-emerald-800 font-medium">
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
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-start gap-3">
          <Shield
            className="h-5 w-5 text-blue-700 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1.5 text-xs text-slate-700">
            <h2 className="text-sm font-semibold text-slate-900">
              Data Privacy &amp; Local Browser Storage
            </h2>
            <p>
              Uploaded imagery is compressed in your browser and sent to the server-side Gemini API endpoint only when running Gemini Assessment Mode. Images are not stored permanently on disk, and facial recognition is never performed.
            </p>
            <p className="text-slate-600">
              API keys remain strictly in server environment variables and are never exposed in frontend code or browser settings.
            </p>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-slate-700">
            Remove all locally saved incidents and restore the default sample records.
          </div>
          <button
            type="button"
            onClick={onRequestClearData}
            className="min-h-[38px] inline-flex items-center gap-2 rounded-md border border-red-300 bg-red-50 px-4 py-2 text-xs font-semibold text-red-800 hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete Local Data &amp; Reset</span>
          </button>
        </div>
      </section>
    </div>
  );
}
