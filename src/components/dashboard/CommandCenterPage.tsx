import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  FileSpreadsheet,
  MapPin,
  Search,
  Trash2,
} from 'lucide-react';
import type { AppPageId, Incident, ResourceItem } from '../../types/disaster.ts';
import { StatusBadge } from '../common/StatusBadge.tsx';

interface CommandCenterPageProps {
  incidents: Incident[];
  resources: ResourceItem[];
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
  onNavigate: (page: AppPageId) => void;
  onDeleteIncident: (incidentId: string) => void;
}

export function CommandCenterPage({
  incidents,
  resources,
  selectedIncidentId,
  onSelectIncident,
  onNavigate,
  onDeleteIncident,
}: CommandCenterPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<string>('all');

  const metrics = useMemo(() => {
    const assessed = incidents.filter((i) => i.status === 'assessed');
    const criticalZones = assessed.filter(
      (i) =>
        i.priorityAssessment?.category === 'Critical' ||
        i.damageAssessment?.severity === 'critical'
    ).length;
    const highRiskZones = assessed.filter(
      (i) =>
        i.priorityAssessment?.category === 'High' ||
        i.damageAssessment?.severity === 'high'
    ).length;
    const monitoringAreas = assessed.filter(
      (i) =>
        i.priorityAssessment?.category === 'Moderate' ||
        i.priorityAssessment?.category === 'Low' ||
        i.priorityAssessment?.category === 'Monitoring'
    ).length;
    const totalDetections = incidents.reduce(
      (acc, i) => acc + i.detections.length,
      0
    );
    const availableTeams = resources
      .filter(
        (r) =>
          r.resourceType === 'Rescue team' || r.resourceType === 'Medical team'
      )
      .reduce((acc, r) => acc + r.quantityAvailable, 0);
    const totalResourceUnits = resources.reduce(
      (acc, r) => acc + r.quantityAvailable,
      0
    );

    return {
      totalAnalysed: assessed.length,
      criticalZones,
      highRiskZones,
      monitoringAreas,
      totalDetections,
      availableTeams,
      totalResourceUnits,
    };
  }, [incidents, resources]);

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((inc) => {
      const matchesSearch =
        !q ||
        inc.incidentName.toLowerCase().includes(q) ||
        inc.location.toLowerCase().includes(q) ||
        inc.disasterType.toLowerCase().includes(q);
      const cat = inc.priorityAssessment?.category.toLowerCase() ?? 'unknown';
      const matchesSev = severityFilter === 'all' || cat === severityFilter;
      return matchesSearch && matchesSev;
    });
  }, [incidents, searchQuery, severityFilter]);

  const recentActivity = useMemo(() => {
    return [...incidents]
      .sort(
        (a, b) =>
          new Date(b.analyzedAt || b.createdAt).getTime() -
          new Date(a.analyzedAt || a.createdAt).getTime()
      )
      .slice(0, 5);
  }, [incidents]);

  const kpiCards = [
    {
      label: 'Total Analysed Incidents',
      value: metrics.totalAnalysed,
      detail: `${incidents.length} total records`,
    },
    {
      label: 'Critical Priority Zones',
      value: metrics.criticalZones,
      detail: 'Immediate review required',
    },
    {
      label: 'High-Risk Zones',
      value: metrics.highRiskZones,
      detail: `${metrics.monitoringAreas} under monitoring`,
    },
    {
      label: 'Visual Features Logged',
      value: metrics.totalDetections,
      detail: 'Across uploaded imagery',
    },
    {
      label: 'Available Response Teams',
      value: metrics.availableTeams,
      detail: `${metrics.totalResourceUnits} total units ready`,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header Summary */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Disaster Intelligence Command Center
          </h1>
          <p className="mt-1 text-sm text-slate-400 max-w-2xl">
            Operational overview of assessed disaster scenarios, visual damage evidence, geospatial overlays, and staged response capacity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <MapPin className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <span>Open Disaster Map</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('analysis')}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <span>Start Disaster Analysis</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Dynamic KPI Strip */}
      <section aria-label="Operational metrics summary">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {kpiCards.map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
            >
              <p className="text-xs font-medium text-slate-400">{card.label}</p>
              <p className="mt-2 text-3xl font-bold text-slate-100 tabular-nums font-mono">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-slate-400">{card.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Active Scenarios Table & Filter Bar */}
      <section
        aria-label="Active disaster scenarios"
        className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden"
      >
        <div className="flex flex-col gap-3 border-b border-slate-800 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Active Disaster Scenarios
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select a scenario to inspect agent traces, map overlays, or export reports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search incidents or location..."
                aria-label="Search disaster scenarios"
                className="w-56 rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
              {['all', 'critical', 'high', 'moderate'].map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                    severityFilter === sev
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredIncidents.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-300">
              No disaster scenarios match your current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSeverityFilter('all');
              }}
              className="mt-3 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-xs font-medium text-slate-400">
                <tr>
                  <th className="px-4 py-3">Incident &amp; Location</th>
                  <th className="px-4 py-3">Hazard</th>
                  <th className="px-4 py-3">Damage</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3 text-right">Detections</th>
                  <th className="px-4 py-3">Source Mode</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredIncidents.map((inc) => {
                  const isSelected = inc.incidentId === selectedIncidentId;
                  return (
                    <tr
                      key={inc.incidentId}
                      className={`transition-colors hover:bg-slate-800/40 ${
                        isSelected ? 'bg-sky-500/5' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => onSelectIncident(inc.incidentId)}
                          className="text-left focus-visible:outline-2 focus-visible:outline-sky-400"
                        >
                          <div className="font-medium text-slate-100 hover:text-sky-300">
                            {inc.incidentName}
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            {inc.location}
                            {inc.regionContext?.districtName && (
                              <span className="text-sky-400">
                                {' '}
                                · {inc.regionContext.districtName}, {inc.regionContext.regionName}
                              </span>
                            )}
                            {inc.coordinates ? (
                              <span className="font-mono">
                                {' '}
                                · {inc.coordinates.lat.toFixed(4)},{' '}
                                {inc.coordinates.lng.toFixed(4)}
                              </span>
                            ) : (
                              <span> · Location unknown</span>
                            )}
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3.5 capitalize text-slate-300">
                        {inc.disasterType}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge
                          level={
                            inc.damageAssessment?.damageCategory ??
                            'Unknown / insufficient evidence'
                          }
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        {inc.priorityAssessment ? (
                          <div className="flex items-center gap-2">
                            <StatusBadge level={inc.priorityAssessment.category} />
                            <span className="font-mono text-xs text-slate-400 tabular-nums">
                              {inc.priorityAssessment.score}/100
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Pending</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-300">
                        {inc.detections.length}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {inc.dataMode === 'demo_simulated' ? (
                          <span className="text-amber-300 font-medium">
                            DEMO / SIMULATED DATA
                          </span>
                        ) : (
                          <span className="text-sky-300 font-medium">
                            Live Gemini AI
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Inspect AI Agents"
                            aria-label={`Inspect AI agents for ${inc.incidentName}`}
                            onClick={() => {
                              onSelectIncident(inc.incidentId);
                              onNavigate('agents');
                            }}
                            className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
                          >
                            <Bot className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="View on Map"
                            aria-label={`View ${inc.incidentName} on map`}
                            onClick={() => {
                              onSelectIncident(inc.incidentId);
                              onNavigate('map');
                            }}
                            className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Open Report"
                            aria-label={`Open report for ${inc.incidentName}`}
                            onClick={() => {
                              onSelectIncident(inc.incidentId);
                              onNavigate('reports');
                            }}
                            className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete Incident"
                            aria-label={`Delete ${inc.incidentName}`}
                            onClick={() => onDeleteIncident(inc.incidentId)}
                            className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-400 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bottom 2-Column Operational Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-100">
              Recent Analysis Activity
            </h2>
            <span className="text-xs text-slate-400">Latest 5 assessments</span>
          </div>
          <ul className="divide-y divide-slate-800">
            {recentActivity.map((item) => (
              <li
                key={item.incidentId}
                className="py-3 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectIncident(item.incidentId);
                      onNavigate('agents');
                    }}
                    className="text-sm font-medium text-slate-200 hover:text-sky-300 truncate block text-left"
                  >
                    {item.incidentName}
                  </button>
                  <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                    {new Date(item.analyzedAt || item.createdAt).toLocaleString()} ·{' '}
                    {item.dataMode === 'demo_simulated' ? 'DEMO' : 'LIVE AI'}
                  </p>
                </div>
                <StatusBadge
                  level={item.priorityAssessment?.category ?? 'Monitoring'}
                />
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-100">
              Response Resource Readiness
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('resources')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300"
            >
              Manage Resources
            </button>
          </div>
          <div className="space-y-3">
            {resources.slice(0, 6).map((res) => {
              const pct =
                res.quantityTotal > 0
                  ? Math.round((res.quantityAvailable / res.quantityTotal) * 100)
                  : 0;
              return (
                <div key={res.resourceId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-200 font-medium truncate">
                      {res.name}
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums shrink-0 ml-2">
                      {res.quantityAvailable}/{res.quantityTotal} {res.unit}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-sky-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
