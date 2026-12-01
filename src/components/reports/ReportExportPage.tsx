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
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
        No incidents available for export.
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Incident Report &amp; Data Exports
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Generate structured CSV, GeoJSON, JSON, or printable assessment dossiers. Unknown coordinates remain empty rather than fabricated.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select incident for report"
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

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportGeoJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5 text-sky-400" />
            <span>Export GeoJSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
          >
            <FileJson className="h-3.5 w-3.5 text-amber-400" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={triggerPrintableReport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Printable Dossier */}
      <article className="print-only-panel rounded-xl border border-slate-800 bg-slate-900/70 p-6 space-y-6">
        <header className="border-b border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <p className="text-xs font-mono text-slate-400">
              {incident.incidentId} ·{' '}
              {incident.dataMode === 'demo_simulated'
                ? 'DEMO / SIMULATED DATA'
                : 'Live AI Assessment'}
            </p>
            <h2 className="text-xl font-bold text-slate-100 mt-1">
              {incident.incidentName}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Disaster Type: <span className="capitalize">{incident.disasterType}</span> ·
              Analysed:{' '}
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
            <h3 className="font-semibold text-slate-300">Incident Summary</h3>
            <p className="text-slate-300 leading-relaxed">
              {incident.description}
            </p>
            <p className="text-slate-400">
              Input Sources:{' '}
              {incident.media
                .map((m) => `${m.fileName} (${m.sourceType})`)
                .join(', ') || 'None'}
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-semibold text-slate-300">
              Geographic Provenance
            </h3>
            <p className="text-slate-300">Location: {incident.location}</p>
            <p className="font-mono text-slate-300">
              Coordinates:{' '}
              {incident.coordinates
                ? `${incident.coordinates.lat.toFixed(5)}, ${incident.coordinates.lng.toFixed(5)}`
                : 'Unknown / Not supplied'}
            </p>
            <p className="text-amber-300">
              {GEOLOCATION_LABELS[incident.geolocationStatus]}
            </p>
          </div>
        </section>

        {/* Detections Table */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-200">
            Visual Detections ({incident.detections.length}) —{' '}
            <span className="font-normal text-xs text-slate-400">
              {incident.visionModelLabel}
            </span>
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950 text-slate-400">
                <tr>
                  <th className="px-3 py-2">Object Class</th>
                  <th className="px-3 py-2">Bounding Box</th>
                  <th className="px-3 py-2 text-right">Confidence</th>
                  <th className="px-3 py-2">Lat / Lng</th>
                  <th className="px-3 py-2">Geolocation Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {incident.detections.map((d) => (
                  <tr key={d.detectionId}>
                    <td className="px-3 py-2 text-slate-200 font-medium">
                      {d.objectClass}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-400">
                      {d.boundingBox
                        ? `[${d.boundingBox.xMin},${d.boundingBox.yMin},${d.boundingBox.xMax},${d.boundingBox.yMax}]`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-sky-300">
                      {Math.round(d.confidence * 100)}%
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-400">
                      {d.coordinates
                        ? `${d.coordinates.lat}, ${d.coordinates.lng}`
                        : '(empty)'}
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {d.geolocationLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Resource Recommendations & Human Review */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-200">
            Response Recommendations &amp; Human Review Status
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950 text-slate-400">
                <tr>
                  <th className="px-3 py-2">Resource</th>
                  <th className="px-3 py-2">Action &amp; Destination</th>
                  <th className="px-3 py-2 text-right">Confidence</th>
                  <th className="px-3 py-2">Human Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {incident.resourceRecommendations.map((r) => (
                  <tr key={r.recommendationId}>
                    <td className="px-3 py-2 text-slate-200 font-medium">
                      {r.resourceType} ({r.quantitySuggestion} {r.unit})
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {r.recommendedAction} · {r.destination}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-sky-300">
                      {Math.round(r.confidence * 100)}%
                    </td>
                    <td className="px-3 py-2 capitalize text-amber-300">
                      {r.humanReviewStatus.replace('_', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Confidence & Limitations */}
        <section className="space-y-1.5 border-t border-slate-800 pt-4 text-xs">
          <h3 className="font-semibold text-slate-300">
            Confidence, Uncertainty &amp; Operational Limitations
          </h3>
          <p className="text-slate-300">
            Priority Uncertainty:{' '}
            {incident.priorityAssessment?.uncertainty ?? 'Not calculated'}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-slate-400">
            {incident.limitations.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
        </section>
      </article>
    </div>
  );
}
