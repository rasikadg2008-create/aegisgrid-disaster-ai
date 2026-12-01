import { lazy, Suspense, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  FileSpreadsheet,
  Info,
  Loader2,
  MapPin,
  Search,
  Trash2,
} from 'lucide-react';
import type { AppPageId, Incident, ResourceItem } from '../../types/disaster.ts';
import { GEOLOCATION_LABELS } from '../../utils/geospatial.ts';
import { StatusBadge } from '../common/StatusBadge.tsx';

const DashboardMapPreview = lazy(() =>
  import('./DashboardMapPreview.tsx').then((m) => ({
    default: m.DashboardMapPreview,
  }))
);

interface CommandCenterPageProps {
  incidents: Incident[];
  resources: ResourceItem[];
  activeRegionId: string;
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
  onNavigate: (page: AppPageId) => void;
  onDeleteIncident: (incidentId: string) => void;
}

function getMissingInfoList(inc: Incident): string[] {
  const missing: string[] = [];
  if (!inc.coordinates) {
    missing.push('Coordinates missing');
  } else if (inc.geolocationStatus !== 'verified_gps') {
    missing.push('Approximate coordinates only');
  }
  const primaryMedia = inc.media[0];
  if (primaryMedia && !primaryMedia.cameraPose) {
    missing.push('Camera orientation missing');
  }
  const pendingRecs = inc.resourceRecommendations.filter(
    (r) => r.humanReviewStatus === 'pending_review'
  ).length;
  if (pendingRecs > 0) {
    missing.push(`${pendingRecs} response action${pendingRecs > 1 ? 's' : ''} unreviewed`);
  }
  return missing;
}

function getNextOfficerAction(inc: Incident): {
  label: string;
  targetPage: AppPageId;
} {
  const pendingRecs = inc.resourceRecommendations.filter(
    (r) => r.humanReviewStatus === 'pending_review'
  ).length;
  if (pendingRecs > 0) {
    return {
      label: `Review ${pendingRecs} proposed action${pendingRecs > 1 ? 's' : ''}`,
      targetPage: 'resources',
    };
  }
  if (!inc.coordinates) {
    return { label: 'Confirm incident coordinates', targetPage: 'georef' };
  }
  return { label: 'Inspect assessment report', targetPage: 'reports' };
}

export function CommandCenterPage({
  incidents,
  resources,
  activeRegionId,
  selectedIncidentId,
  onSelectIncident,
  onNavigate,
  onDeleteIncident,
}: CommandCenterPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<string>('all');

  const hasSampleIncidents = incidents.some(
    (i) => i.dataMode === 'demo_simulated'
  );
  const hasSampleResources = resources.some((r) => r.isSimulated);

  const summary = useMemo(() => {
    const liveCount = incidents.filter((i) => i.dataMode === 'live_ai').length;
    const sampleCount = incidents.filter(
      (i) => i.dataMode === 'demo_simulated'
    ).length;

    const attentionIncidents = incidents.filter(
      (i) =>
        i.priorityAssessment?.category === 'Critical' ||
        i.priorityAssessment?.category === 'High' ||
        i.damageAssessment?.severity === 'critical' ||
        i.damageAssessment?.severity === 'high'
    );

    const pendingApprovals = incidents.reduce(
      (sum, inc) =>
        sum +
        inc.resourceRecommendations.filter(
          (r) => r.humanReviewStatus === 'pending_review'
        ).length,
      0
    );

    const missingLocationOrTelemetry = incidents.filter(
      (i) =>
        !i.coordinates ||
        i.geolocationStatus !== 'verified_gps' ||
        (i.media[0] && !i.media[0].cameraPose)
    ).length;

    return {
      liveCount,
      sampleCount,
      attentionCount: attentionIncidents.length,
      pendingApprovals,
      missingLocationOrTelemetry,
    };
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((inc) => {
      const matchesSearch =
        !q ||
        inc.incidentName.toLowerCase().includes(q) ||
        inc.location.toLowerCase().includes(q) ||
        inc.disasterType.toLowerCase().includes(q) ||
        (inc.regionContext?.districtName ?? '').toLowerCase().includes(q);
      const cat = inc.priorityAssessment?.category.toLowerCase() ?? 'unknown';
      const matchesSev = severityFilter === 'all' || cat === severityFilter;
      return matchesSearch && matchesSev;
    });
  }, [incidents, searchQuery, severityFilter]);

  const selectedIncident =
    incidents.find((i) => i.incidentId === selectedIncidentId) ?? incidents[0];

  const selectedMissing = selectedIncident
    ? getMissingInfoList(selectedIncident)
    : [];
  const selectedNextAction = selectedIncident
    ? getNextOfficerAction(selectedIncident)
    : null;

  return (
    <div className="space-y-6">
      {/* Page Title & Primary Action */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Disaster Operations Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Review active incidents across Tamil Nadu, identify missing location or telemetry information, and confirm next response steps.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <MapPin className="h-4 w-4 text-blue-700" aria-hidden="true" />
            <span>Open Full Map</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('analysis')}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-md bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#173963] whitespace-nowrap shrink-0"
          >
            <span>New Assessment</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Explicit Sample Data Notice */}
      {(hasSampleIncidents || hasSampleResources) && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5"
        >
          <Info className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Sample data — not live operational information.
            </p>
            <p className="text-amber-900 mt-0.5">
              Records marked &ldquo;Sample data&rdquo; are preloaded training scenarios and illustrative depot counts. Use <strong>New Assessment</strong> in Gemini Assessment Mode to evaluate real field imagery.
            </p>
          </div>
        </div>
      )}

      {/* Focused Operational Triage Summary */}
      <section aria-label="Operational triage summary">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold text-slate-600">
              Critical / High Priority Incidents
            </p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
              {summary.attentionCount}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Require immediate officer review
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold text-slate-600">
              Pending Action Approvals
            </p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
              {summary.pendingApprovals}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Proposed response actions awaiting decision
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold text-slate-600">
              Incomplete Location / Telemetry
            </p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
              {summary.missingLocationOrTelemetry}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Missing verified GPS or camera orientation
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold text-slate-600">
              Assessment Records
            </p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
              {incidents.length}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {summary.liveCount} Gemini live · {summary.sampleCount} sample data
            </p>
          </div>
        </div>
      </section>

      {/* Embedded Map Preview + Selected Incident Situation Brief */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          aria-label="Tamil Nadu incident map preview"
          className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-4 shadow-xs space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Tamil Nadu Incident Map Preview
              </h2>
              <p className="text-xs text-slate-600">
                Select a marker to inspect coordinates, severity, and missing information.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="min-h-[34px] rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              Open Interactive Map
            </button>
          </div>

          <Suspense
            fallback={
              <div className="flex h-[280px] items-center justify-center gap-2 rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
                <span>Loading map preview...</span>
              </div>
            }
          >
            <DashboardMapPreview
              incidents={incidents}
              activeRegionId={activeRegionId}
              selectedIncidentId={selectedIncidentId}
              onSelectIncident={onSelectIncident}
            />
          </Suspense>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-700" aria-hidden="true" />
              Critical
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-700" aria-hidden="true" />
              High
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-700" aria-hidden="true" />
              Moderate
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-teal-700" aria-hidden="true" />
              Low / Monitoring
            </span>
          </div>
        </section>

        <section
          aria-label="Selected incident action brief"
          className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-4 shadow-xs flex flex-col justify-between gap-4"
        >
          {selectedIncident ? (
            <>
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-600">
                      Selected Incident ·{' '}
                      {selectedIncident.dataMode === 'demo_simulated'
                        ? 'Sample data'
                        : 'Gemini assessment'}
                    </p>
                    <h2 className="text-base font-bold text-slate-900 mt-0.5">
                      {selectedIncident.incidentName}
                    </h2>
                  </div>
                  <StatusBadge
                    level={
                      selectedIncident.priorityAssessment?.category ?? 'Monitoring'
                    }
                  />
                </div>

                <dl className="grid grid-cols-1 gap-2 text-xs">
                  <div>
                    <dt className="font-semibold text-slate-700 inline">Location: </dt>
                    <dd className="text-slate-800 inline">
                      {selectedIncident.regionContext?.districtName
                        ? `${selectedIncident.regionContext.districtName}, ${selectedIncident.regionContext.regionName}`
                        : selectedIncident.location}
                      {selectedIncident.coordinates
                        ? ` (${selectedIncident.coordinates.lat.toFixed(4)}, ${selectedIncident.coordinates.lng.toFixed(4)})`
                        : ' (No coordinates)'}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-slate-700 inline">
                      Location certainty:{' '}
                    </dt>
                    <dd className="text-slate-700 inline">
                      {GEOLOCATION_LABELS[selectedIncident.geolocationStatus]}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-slate-700 inline">
                      Damage status:{' '}
                    </dt>
                    <dd className="text-slate-800 inline">
                      {selectedIncident.damageAssessment?.damageCategory ??
                        'Unknown / insufficient evidence'}
                    </dd>
                  </div>
                </dl>

                {selectedMissing.length > 0 && (
                  <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-800 shrink-0" aria-hidden="true" />
                      <span>Information Still Missing / Pending</span>
                    </p>
                    <ul className="list-disc pl-5 space-y-0.5 text-amber-900">
                      {selectedMissing.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {selectedNextAction && (
                <div className="border-t border-slate-200 pt-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(selectedNextAction.targetPage)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md bg-[#0F2744] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#173963]"
                  >
                    <span>Next: {selectedNextAction.label}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('reports')}
                    className="min-h-[38px] rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Open Report
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-600">
              No incidents recorded. Start a new assessment to evaluate disaster imagery.
            </p>
          )}
        </section>
      </div>

      {/* Incidents Requiring Attention Table */}
      <section
        aria-label="Incident overview list"
        className="rounded-lg border border-slate-200 bg-white shadow-xs overflow-hidden"
      >
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Incidents Overview ({filteredIncidents.length})
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Select an incident to inspect details, verify coordinates, review recommended actions, or generate a report.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by name or district..."
                aria-label="Search incidents"
                className="min-h-[38px] w-60 rounded-md border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-500"
              />
            </div>

            <div
              className="flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 p-1"
              role="group"
              aria-label="Filter incidents by priority"
            >
              {['all', 'critical', 'high', 'moderate'].map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  aria-pressed={severityFilter === sev}
                  className={`min-h-[30px] rounded px-2.5 py-1 text-xs font-semibold capitalize transition-colors whitespace-nowrap shrink-0 ${
                    severityFilter === sev
                      ? 'bg-[#0F2744] text-white'
                      : 'text-slate-700 hover:bg-slate-200'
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
            <p className="text-sm text-slate-700">
              No incidents match your current search or priority filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSeverityFilter('all');
              }}
              className="mt-3 min-h-[38px] rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Disaster incidents in Tamil Nadu with severity, missing information, and next recommended actions
              </caption>
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Incident &amp; Location
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Severity &amp; Priority
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Missing Information
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Next Action
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Source
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Open / Manage
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredIncidents.map((inc) => {
                  const isSelected = inc.incidentId === selectedIncidentId;
                  const missing = getMissingInfoList(inc);
                  const nextAction = getNextOfficerAction(inc);

                  return (
                    <tr
                      key={inc.incidentId}
                      className={`transition-colors hover:bg-slate-50 ${
                        isSelected ? 'bg-blue-50/70' : 'bg-white'
                      }`}
                    >
                      <td className="px-4 py-3.5 align-top">
                        <button
                          type="button"
                          onClick={() => onSelectIncident(inc.incidentId)}
                          className="text-left group"
                        >
                          <div className="font-semibold text-slate-900 group-hover:text-blue-800 group-hover:underline">
                            {inc.incidentName}
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            <span className="capitalize font-medium text-slate-700">
                              {inc.disasterType}
                            </span>{' '}
                            · {inc.location}
                            {inc.regionContext?.districtName && (
                              <span> ({inc.regionContext.districtName} district)</span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {inc.coordinates
                              ? `${inc.coordinates.lat.toFixed(4)}, ${inc.coordinates.lng.toFixed(4)}`
                              : 'Coordinates unavailable'}
                          </div>
                        </button>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-col items-start gap-1.5">
                          <StatusBadge
                            level={
                              inc.priorityAssessment?.category ?? 'Monitoring'
                            }
                          />
                          <span className="text-xs text-slate-600">
                            Damage:{' '}
                            <strong className="font-medium text-slate-800">
                              {inc.damageAssessment?.damageCategory ?? 'Unknown'}
                            </strong>
                            {inc.priorityAssessment
                              ? ` · Score ${inc.priorityAssessment.score}/100`
                              : ''}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top text-xs text-slate-700">
                        {missing.length > 0 ? (
                          <ul className="space-y-0.5">
                            {missing.map((m) => (
                              <li key={m} className="text-amber-900">
                                • {m}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-emerald-800 font-medium">
                            All required items reviewed
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectIncident(inc.incidentId);
                            onNavigate(nextAction.targetPage);
                          }}
                          className="font-semibold text-blue-800 hover:text-blue-950 hover:underline text-left"
                        >
                          {nextAction.label}
                        </button>
                      </td>

                      <td className="px-4 py-3.5 align-top text-xs">
                        {inc.dataMode === 'demo_simulated' ? (
                          <span className="inline-block rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">
                            Sample data
                          </span>
                        ) : (
                          <span className="inline-block rounded border border-blue-300 bg-blue-50 px-2 py-0.5 font-semibold text-blue-900">
                            Gemini assessment
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="View Assessment Workflow"
                            aria-label={`View assessment workflow for ${inc.incidentName}`}
                            onClick={() => {
                              onSelectIncident(inc.incidentId);
                              onNavigate('agents');
                            }}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <ClipboardList className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="View on Incident Map"
                            aria-label={`View ${inc.incidentName} on map`}
                            onClick={() => {
                              onSelectIncident(inc.incidentId);
                              onNavigate('map');
                            }}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <MapPin className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="Open Report"
                            aria-label={`Open report for ${inc.incidentName}`}
                            onClick={() => {
                              onSelectIncident(inc.incidentId);
                              onNavigate('reports');
                            }}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="Delete Incident"
                            aria-label={`Delete ${inc.incidentName}`}
                            onClick={() => onDeleteIncident(inc.incidentId)}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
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
    </div>
  );
}
