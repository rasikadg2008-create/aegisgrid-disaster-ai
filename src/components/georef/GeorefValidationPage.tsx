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
      setFormErr(`Ground truth invalid: ${gtCheck.error}`);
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Georeferencing &amp; Positional Accuracy Validation
          </h1>
          <p className="mt-1 text-sm text-slate-400 max-w-2xl">
            Inspect camera telemetry completeness and evaluate ground-control positional error in metres against the 10 m evaluation target.
          </p>
        </div>

        {incident && (
          <select
            aria-label="Select incident for georeferencing inspection"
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
        )}
      </div>

      {/* Camera Intrinsics & Telemetry Audit */}
      {incident && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <Crosshair
                className={`h-5 w-5 shrink-0 mt-0.5 ${
                  cameraCheck.canPerformAccurateGeoref
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }`}
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Camera &amp; GNSS Georeferencing Audit
                </h2>
                <p className="text-xs text-slate-300 mt-1">{cameraCheck.note}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 space-y-1.5">
              <p className="font-semibold text-slate-200">
                Available Telemetry ({primaryMedia?.fileName ?? 'No media'})
              </p>
              <p className="text-slate-400">
                Dimensions:{' '}
                <span className="font-mono text-slate-200">
                  {primaryMedia?.width ?? '?'} × {primaryMedia?.height ?? '?'} px
                </span>
              </p>
              <p className="text-slate-400">
                EXIF / UAV GNSS:{' '}
                <span className="font-mono text-slate-200">
                  {primaryMedia?.exifGps
                    ? `${primaryMedia.exifGps.lat.toFixed(5)}, ${primaryMedia.exifGps.lng.toFixed(5)} (Alt: ${primaryMedia.exifGps.altitudeMeters ?? 'Unknown'} m)`
                    : 'Not present'}
                </span>
              </p>
              <p className="text-slate-400">
                Camera Pose (Yaw/Pitch/Roll):{' '}
                <span className="font-mono text-slate-200">
                  {primaryMedia?.cameraPose ? 'Present' : 'Missing'}
                </span>
              </p>
              {incident.regionContext && (
                <p className="text-slate-400">
                  Region Geofence:{' '}
                  <span className="font-mono text-sky-300">
                    {incident.regionContext.districtName
                      ? `${incident.regionContext.districtName}, `
                      : ''}
                    {incident.regionContext.regionName}
                  </span>
                </p>
              )}
              {incident.gnssAccuracyMeters !== undefined &&
                incident.gnssAccuracyMeters !== null && (
                  <p className="text-slate-400">
                    Reported GNSS Accuracy:{' '}
                    <span className="font-mono text-slate-200">
                      ±{incident.gnssAccuracyMeters} m
                    </span>
                  </p>
                )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 space-y-1.5">
              <p className="font-semibold text-slate-200">
                Missing Photogrammetric Requirements
              </p>
              {cameraCheck.missingRequirements.length === 0 ? (
                <p className="text-emerald-300">
                  All required camera pose and GNSS parameters are supplied.
                </p>
              ) : (
                <ul className="list-disc pl-4 space-y-1 text-amber-200">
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
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Positional Error Evaluation Calculator
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Computes geodesic error in metres between ground-truth checkpoints and estimated pixel projections. Default points are labelled DEMO / SIMULATED DATA.
            </p>
          </div>
          <span className="text-xs font-mono text-sky-300">
            Evaluation Target: ≤ 10.0 m mean error
          </span>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5">
            <p className="text-xs text-slate-400">Sample Points</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
              {evaluation.report.sampleCount}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5">
            <p className="text-xs text-slate-400">Mean Positional Error</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
              {evaluation.report.meanErrorMeters !== null
                ? `${evaluation.report.meanErrorMeters} m`
                : 'N/A'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5">
            <p className="text-xs text-slate-400">RMSE</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-100">
              {evaluation.report.rmseMeters !== null
                ? `${evaluation.report.rmseMeters} m`
                : 'N/A'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5">
            <p className="text-xs text-slate-400">10 m Target Status</p>
            <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold">
              {evaluation.report.meetsTarget === null ? (
                <span className="text-slate-400">No data</span>
              ) : evaluation.report.meetsTarget ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Within Target</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-red-400">
                  <AlertTriangle className="h-4 w-4" />
                  <span>Exceeds 10 m</span>
                </span>
              )}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-300">{evaluation.report.summary}</p>

        {/* Checkpoint Table */}
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950 text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Checkpoint Label</th>
                <th className="px-3 py-2.5">Ground Truth (Lat, Lng)</th>
                <th className="px-3 py-2.5">Estimated (Lat, Lng)</th>
                <th className="px-3 py-2.5 text-right">Error (metres)</th>
                <th className="px-3 py-2.5 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950/40">
              {evaluation.points.map((pt) => (
                <tr key={pt.id}>
                  <td className="px-3 py-2.5 text-slate-200">{pt.label}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-300">
                    {pt.groundTruthLat.toFixed(5)}, {pt.groundTruthLng.toFixed(5)}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-300">
                    {pt.estimatedLat.toFixed(5)}, {pt.estimatedLng.toFixed(5)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-sky-300 tabular-nums">
                    {pt.errorMeters} m
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setSamples((prev) => prev.filter((s) => s.id !== pt.id))
                      }
                      aria-label={`Remove ${pt.label}`}
                      className="text-slate-400 hover:text-red-400 p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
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
          className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 space-y-3"
        >
          <p className="text-xs font-semibold text-slate-200">
            Add Ground-Truth Validation Checkpoint
          </p>
          {formErr && <p className="text-xs text-red-400">{formErr}</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5 text-xs">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Checkpoint label"
              aria-label="Checkpoint label"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
            />
            <input
              type="text"
              value={gtLat}
              onChange={(e) => setGtLat(e.target.value)}
              placeholder="GT Latitude"
              aria-label="Ground truth latitude"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-100"
            />
            <input
              type="text"
              value={gtLng}
              onChange={(e) => setGtLng(e.target.value)}
              placeholder="GT Longitude"
              aria-label="Ground truth longitude"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-100"
            />
            <input
              type="text"
              value={estLat}
              onChange={(e) => setEstLat(e.target.value)}
              placeholder="Est Latitude"
              aria-label="Estimated latitude"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-100"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={estLng}
                onChange={(e) => setEstLng(e.target.value)}
                placeholder="Est Longitude"
                aria-label="Estimated longitude"
                className="flex-1 min-w-0 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-500 shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
