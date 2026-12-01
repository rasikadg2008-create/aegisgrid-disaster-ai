import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Crosshair, Plus, Trash2 } from 'lucide-react';
import { DEMO_GEOREF_VALIDATION_SAMPLES } from '../../services/demoData.ts';
import type { Incident } from '../../types/disaster.ts';
import {
  assessCameraGeoreferencingCapability,
  evaluateGeoreferencingAccuracy,
  validateCoordinates,
} from '../../utils/geospatial.ts';
import { GnssLocationPanel } from '../common/GnssLocationPanel.tsx';

interface GeorefValidationPageProps {
  incidents: Incident[];
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
}

export function GeorefValidationPage({
  incidents,
  selectedIncidentId,
  onSelectIncident,
}: GeorefValidationPageProps) {
  const incident =
    incidents.find((i) => i.incidentId === selectedIncidentId) ?? incidents[0];

  const [samples, setSamples] = useState(DEMO_GEOREF_VALIDATION_SAMPLES);
  const [label, setLabel] = useState('');
  const [gtLat, setGtLat] = useState('');
  const [gtLng, setGtLng] = useState('');
  const [estLat, setEstLat] = useState('');
  const [estLng, setEstLng] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  const evaluation = useMemo(
    () => evaluateGeoreferencingAccuracy(samples, 10),
    [samples]
  );

  const primaryMedia = incident?.media[0];
  const cameraCheck = useMemo(
    () =>
      assessCameraGeoreferencingCapability({
        exifGps: primaryMedia?.exifGps,
        cameraPose: primaryMedia?.cameraPose,
        width: primaryMedia?.width,
        height: primaryMedia?.height,
      }),
    [primaryMedia]
  );

  const handleAddCheckpoint = (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const gtCheck = validateCoordinates(gtLat, gtLng);
    const estCheck = validateCoordinates(estLat, estLng);
    if (!gtCheck.valid || !gtCheck.coordinates) {
      setFormErr(`Ground-truth coordinates invalid: ${gtCheck.error}`);
      return;
    }
    if (!estCheck.valid || !estCheck.coordinates) {
      setFormErr(`Estimated coordinates invalid: ${estCheck.error}`);
      return;
    }

    setSamples((prev) => [
      ...prev,
      {
        id: `gcp-${Date.now()}`,
        label: label.trim() || `Checkpoint ${prev.length + 1}`,
        groundTruthLat: gtCheck.coordinates!.lat,
        groundTruthLng: gtCheck.coordinates!.lng,
        estimatedLat: estCheck.coordinates!.lat,
        estimatedLng: estCheck.coordinates!.lng,
      },
    ]);
    setLabel('');
    setGtLat('');
    setGtLng('');
    setEstLat('');
    setEstLng('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Georeferencing &amp; Positional Accuracy
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Check camera telemetry completeness and measure positional error in metres against ground-truth reference points.
          </p>
        </div>

        {incident && (
          <div>
            <label
              htmlFor="georef-incident-select"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Selected Incident
            </label>
            <select
              id="georef-incident-select"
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
        )}
      </div>

      {/* Camera Intrinsics & Telemetry Audit */}
      {incident && (
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            <Crosshair
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                cameraCheck.canPerformAccurateGeoref
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
              aria-hidden="true"
            />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Camera &amp; Location Telemetry Check
              </h2>
              <p className="text-xs text-slate-700 mt-1">{cameraCheck.note}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-1.5">
              <p className="font-semibold text-slate-900">
                Recorded Telemetry ({primaryMedia?.fileName ?? 'No media attached'})
              </p>
              <p className="text-slate-700">
                Image Dimensions:{' '}
                <span className="font-mono font-medium text-slate-900">
                  {primaryMedia?.width ?? '?'} × {primaryMedia?.height ?? '?'} px
                </span>
              </p>
              <p className="text-slate-700">
                EXIF / UAV GNSS:{' '}
                <span className="font-mono font-medium text-slate-900">
                  {primaryMedia?.exifGps
                    ? `${primaryMedia.exifGps.lat.toFixed(5)}, ${primaryMedia.exifGps.lng.toFixed(5)} (Alt: ${primaryMedia.exifGps.altitudeMeters ?? 'Unknown'} m)`
                    : 'Not present'}
                </span>
              </p>
              <p className="text-slate-700">
                Camera Orientation (Yaw/Pitch/Roll):{' '}
                <span className="font-mono font-medium text-slate-900">
                  {primaryMedia?.cameraPose ? 'Present' : 'Missing'}
                </span>
              </p>
              {incident.regionContext && (
                <p className="text-slate-700">
                  Region Boundary:{' '}
                  <span className="font-semibold text-blue-900">
                    {incident.regionContext.districtName
                      ? `${incident.regionContext.districtName}, `
                      : ''}
                    {incident.regionContext.regionName}
                  </span>
                </p>
              )}
              {incident.gnssAccuracyMeters !== undefined &&
                incident.gnssAccuracyMeters !== null && (
                  <p className="text-slate-700">
                    Reported GNSS Accuracy:{' '}
                    <span className="font-mono font-medium text-slate-900">
                      ±{incident.gnssAccuracyMeters} m
                    </span>
                  </p>
                )}
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-1.5">
              <p className="font-semibold text-slate-900">
                Missing Georeferencing Requirements
              </p>
              {cameraCheck.missingRequirements.length === 0 ? (
                <p className="text-emerald-800 font-medium">
                  All required camera orientation and GNSS parameters are supplied.
                </p>
              ) : (
                <ul className="list-disc pl-4 space-y-1 text-amber-900">
                  {cameraCheck.missingRequirements.map((req) => (
                    <li key={req}>{req}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <GnssLocationPanel
            activeRegionId={incident.regionContext?.regionId ?? 'tamil-nadu'}
          />
        </section>
      )}

      {/* Positional Error Calculator (Evaluation Target: 10 m) */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Positional Error Calculator
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Calculates geodesic error in metres between ground-truth checkpoints and estimated locations. Preloaded checkpoints are sample data — not live operational survey points.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-blue-900 whitespace-nowrap">
            Target: ≤ 10.0 m mean error
          </span>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-600">Checkpoints</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {evaluation.report.sampleCount}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-600">Mean Error</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {evaluation.report.meanErrorMeters !== null
                ? `${evaluation.report.meanErrorMeters} m`
                : 'N/A'}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-600">RMSE</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {evaluation.report.rmseMeters !== null
                ? `${evaluation.report.rmseMeters} m`
                : 'N/A'}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-medium text-slate-600">10 m Target</p>
            <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold">
              {evaluation.report.meetsTarget === null ? (
                <span className="text-slate-600">No data</span>
              ) : evaluation.report.meetsTarget ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Within Target</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-red-800">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <span>Exceeds 10 m</span>
                </span>
              )}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-700">{evaluation.report.summary}</p>

        {/* Checkpoint Table */}
        <div className="overflow-x-auto rounded-md border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
              <tr>
                <th scope="col" className="px-3 py-2.5">
                  Checkpoint Label
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Ground Truth (Lat, Lng)
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Estimated (Lat, Lng)
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  Error (metres)
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  Remove
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {evaluation.points.map((pt) => (
                <tr key={pt.id}>
                  <td className="px-3 py-2.5 font-medium text-slate-900">
                    {pt.label}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-700">
                    {pt.groundTruthLat.toFixed(5)}, {pt.groundTruthLng.toFixed(5)}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-700">
                    {pt.estimatedLat.toFixed(5)}, {pt.estimatedLng.toFixed(5)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-blue-900 tabular-nums">
                    {pt.errorMeters} m
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setSamples((prev) => prev.filter((s) => s.id !== pt.id))
                      }
                      aria-label={`Remove ${pt.label}`}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded border border-slate-300 bg-white text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Add Validation Point Form */}
        <form
          onSubmit={handleAddCheckpoint}
          className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3"
          noValidate
        >
          <p className="text-xs font-semibold text-slate-900">
            Add Ground-Truth Validation Checkpoint
          </p>
          {formErr && (
            <p role="alert" className="text-xs font-medium text-red-800">
              {formErr}
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5 text-xs">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Checkpoint label"
              aria-label="Checkpoint label"
              className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
            <input
              type="text"
              value={gtLat}
              onChange={(e) => setGtLat(e.target.value)}
              placeholder="Ground-truth Lat"
              aria-label="Ground truth latitude"
              className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-slate-900"
            />
            <input
              type="text"
              value={gtLng}
              onChange={(e) => setGtLng(e.target.value)}
              placeholder="Ground-truth Lng"
              aria-label="Ground truth longitude"
              className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-slate-900"
            />
            <input
              type="text"
              value={estLat}
              onChange={(e) => setEstLat(e.target.value)}
              placeholder="Estimated Lat"
              aria-label="Estimated latitude"
              className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-slate-900"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={estLng}
                onChange={(e) => setEstLng(e.target.value)}
                placeholder="Estimated Lng"
                aria-label="Estimated longitude"
                className="min-h-[38px] flex-1 min-w-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-slate-900"
              />
              <button
                type="submit"
                className="min-h-[38px] inline-flex items-center gap-1 rounded-md bg-[#0F2744] px-3.5 py-1.5 font-semibold text-white hover:bg-[#173963] shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
