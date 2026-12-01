import { Download, FileJson, FileSpreadsheet, Printer } from 'lucide-react';
import type { Incident } from '../../types/disaster.ts';
import {
  downloadTextFile,
  triggerPrintableReport,
} from '../../utils/exportUtils.ts';
import {
  detectionsToCsv,
  GEOLOCATION_LABELS,
  incidentToGeoJSON,
} from '../../utils/geospatial.ts';
import { StatusBadge } from '../common/StatusBadge.tsx';

interface ReportExportPageProps {
  incidents: Incident[];
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
}

export function ReportExportPage({
  incidents,
  selectedIncidentId,
  onSelectIncident,
}: ReportExportPageProps) {
  const incident =
    incidents.find((i) => i.incidentId === selectedIncidentId) ?? incidents[0];

  if (!incident) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-700">
        No incidents available to export.
      </div>
    );
  }

  const slug = incident.incidentId.toLowerCase();

  const handleExportCsv = () => {
    const csv = detectionsToCsv(incident.incidentId, incident.detections);
    downloadTextFile(csv, `${slug}_detections.csv`, 'text/csv;charset=utf-8');
  };

  const handleExportGeoJson = () => {
    const geojson = incidentToGeoJSON(incident);
    downloadTextFile(
      JSON.stringify(geojson, null, 2),
      `${slug}_geospatial.geojson`,
      'application/geo+json'
    );
  };

  const handleExportJson = () => {
    downloadTextFile(
      JSON.stringify(incident, null, 2),
      `${slug}_full_report.json`,
      'application/json'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Assessment Report &amp; Exports
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Export CSV, GeoJSON, JSON, or print a formatted assessment report. Missing coordinates are left blank rather than fabricated.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select incident for report"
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

          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportGeoJson}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            <span>Export GeoJSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            <FileJson className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={triggerPrintableReport}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md bg-[#0F2744] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#173963]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Printable Operational Dossier */}
      <article className="print-only-panel rounded-lg border border-slate-300 bg-white p-6 shadow-xs space-y-6">
        <header className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <p className="text-xs font-mono font-medium text-slate-600">
              {incident.incidentId} ·{' '}
              {incident.dataMode === 'demo_simulated'
                ? 'Sample data — not live operational information'
                : 'Gemini Assessment'}
            </p>
            <h2 className="text-xl font-bold text-slate-900 mt-1">
              {incident.incidentName}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Disaster Type:{' '}
              <span className="capitalize font-medium text-slate-800">
                {incident.disasterType}
              </span>{' '}
              · Completed:{' '}
              {incident.analyzedAt
                ? new Date(incident.analyzedAt).toLocaleString()
                : 'Pending'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge
              level={
                incident.damageAssessment?.damageCategory ??
                'Unknown / insufficient evidence'
              }
            />
            {incident.priorityAssessment && (
              <StatusBadge level={incident.priorityAssessment.category} />
            )}
          </div>
        </header>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
          <div className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">Incident Summary</h3>
            <p className="text-slate-700 leading-relaxed">
              {incident.description}
            </p>
            <p className="text-slate-600">
              Uploaded Files:{' '}
              {incident.media
                .map((m) => `${m.fileName} (${m.sourceType})`)
                .join(', ') || 'None'}
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">
              Location &amp; Certainty
            </h3>
            <p className="text-slate-800">
              Location: {incident.location}
              {incident.regionContext?.districtName
                ? ` (${incident.regionContext.districtName}, ${incident.regionContext.regionName})`
                : ''}
            </p>
            <p className="font-mono text-slate-800">
              Coordinates:{' '}
              {incident.coordinates
                ? `${incident.coordinates.lat.toFixed(5)}, ${incident.coordinates.lng.toFixed(5)}`
                : 'Unknown / Not supplied'}
            </p>
            <p className="text-amber-900 font-medium">
              {GEOLOCATION_LABELS[incident.geolocationStatus]}
            </p>
          </div>
        </section>

        {/* Assessment Findings Table */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Visual Assessment Findings ({incident.detections.length}) —{' '}
            <span className="font-normal text-xs text-slate-600">
              {incident.visionModelLabel}
            </span>
          </h3>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Observed Feature
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Image Region
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Confidence
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Lat / Lng
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Location Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {incident.detections.map((d) => (
                  <tr key={d.detectionId}>
                    <td className="px-3 py-2 text-slate-900 font-medium">
                      {d.objectClass}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600">
                      {d.boundingBox
                        ? `[${d.boundingBox.xMin},${d.boundingBox.yMin},${d.boundingBox.xMax},${d.boundingBox.yMax}]`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-blue-900">
                      {Math.round(d.confidence * 100)}%
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600">
                      {d.coordinates
                        ? `${d.coordinates.lat}, ${d.coordinates.lng}`
                        : '(empty)'}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {d.geolocationLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Suggested Response Actions & Officer Review */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Response Recommendations &amp; Officer Review Status
          </h3>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Resource
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Suggested Action &amp; Destination
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    Confidence
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Officer Review
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {incident.resourceRecommendations.map((r) => (
                  <tr key={r.recommendationId}>
                    <td className="px-3 py-2 text-slate-900 font-medium">
                      {r.resourceType} ({r.quantitySuggestion} {r.unit})
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {r.recommendedAction} · {r.destination}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-blue-900">
                      {Math.round(r.confidence * 100)}%
                    </td>
                    <td className="px-3 py-2 capitalize font-semibold text-slate-800">
                      {r.humanReviewStatus.replace('_', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Confidence & Limitations */}
        <section className="space-y-1.5 border-t border-slate-200 pt-4 text-xs">
          <h3 className="font-semibold text-slate-900">
            Uncertainty &amp; Operational Limitations
          </h3>
          <p className="text-slate-800">
            Priority Uncertainty:{' '}
            {incident.priorityAssessment?.uncertainty ?? 'Not calculated'}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-slate-700">
            {incident.limitations.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
        </section>
      </article>
    </div>
  );
}
