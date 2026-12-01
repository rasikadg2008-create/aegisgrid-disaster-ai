import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  LocateFixed,
  Loader2,
  Satellite,
  XCircle,
} from 'lucide-react';
import { validateLocationInRegion } from '../../utils/geofence.ts';
import {
  BROWSER_GNSS_DISCLOSURE,
  BrowserGeolocationProvider,
  classifyGnssAccuracy,
  type GnssAcquisitionResult,
  type GnssPositionFix,
  type GnssProviderStatus,
} from '../../utils/gnssLocation.ts';

interface GnssLocationPanelProps {
  activeRegionId: string;
  onCoordinatesAcquired?: (fix: GnssPositionFix) => void;
}

const STATUS_LABELS: Record<GnssProviderStatus, string> = {
  idle: 'Ready (device permission required)',
  requesting: 'Requesting device location...',
  acquired: 'Location acquired',
  inaccurate: 'Location acquired (low / coarse accuracy)',
  permission_denied: 'Permission denied',
  unavailable: 'Location unavailable',
  timeout: 'Location request timed out',
  unsupported: 'Browser geolocation not supported',
};

export function GnssLocationPanel({
  activeRegionId,
  onCoordinatesAcquired,
}: GnssLocationPanelProps) {
  const [status, setStatus] = useState<GnssProviderStatus>('idle');
  const [result, setResult] = useState<GnssAcquisitionResult | null>(null);

  const handleAcquire = async () => {
    setStatus('requesting');
    const provider = new BrowserGeolocationProvider();
    const acquisition = await provider.getCurrentFix();
    setStatus(acquisition.status);
    setResult(acquisition);
    if (acquisition.fix && onCoordinatesAcquired) {
      onCoordinatesAcquired(acquisition.fix);
    }
  };

  const fix = result?.fix ?? null;
  const accuracyMeta = fix ? classifyGnssAccuracy(fix.accuracyMeters) : null;
  const geofence = fix
    ? validateLocationInRegion(fix.coordinates, activeRegionId)
    : null;

  return (
    <div className="rounded-lg border border-slate-300 bg-slate-50 p-4 space-y-3">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Satellite
            className="h-4 w-4 text-blue-700 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <p className="text-xs font-semibold text-slate-900">
              Device Location (GNSS / NavIC-Compatible)
            </p>
            <p className="text-xs text-slate-600 mt-0.5" aria-live="polite">
              Status:{' '}
              <span
                className={`font-semibold ${
                  status === 'acquired'
                    ? 'text-emerald-800'
                    : status === 'inaccurate' || status === 'timeout'
                      ? 'text-amber-800'
                      : status === 'permission_denied' ||
                          status === 'unavailable' ||
                          status === 'unsupported'
                        ? 'text-red-800'
                        : 'text-slate-800'
                }`}
              >
                {STATUS_LABELS[status]}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAcquire}
          disabled={status === 'requesting'}
          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-700 bg-white px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {status === 'requesting' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Obtaining Location...</span>
            </>
          ) : (
            <>
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Use Device Location</span>
            </>
          )}
        </button>
      </div>

      {result && !fix && (
        <div
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 flex items-start gap-2"
        >
          <XCircle
            className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>{result.message}</span>
        </div>
      )}

      {fix && (
        <div className="space-y-2.5 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 rounded-md border border-slate-200 bg-white p-3">
            <div>
              <span className="text-[11px] font-medium text-slate-600 block">
                Latitude
              </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {fix.coordinates.lat.toFixed(6)}
              </span>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-600 block">
                Longitude
              </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {fix.coordinates.lng.toFixed(6)}
              </span>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-600 block">
                Reported Accuracy
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  accuracyMeta?.quality === 'high'
                    ? 'text-emerald-800'
                    : accuracyMeta?.quality === 'moderate'
                      ? 'text-blue-800'
                      : 'text-amber-800'
                }`}
              >
                {fix.accuracyMeters !== null
                  ? `±${fix.accuracyMeters} m (${accuracyMeta?.quality})`
                  : 'Unreported'}
              </span>
            </div>
          </div>

          {result?.accuracyWarning && (
            <div
              role="status"
              className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 flex items-start gap-2"
            >
              <AlertTriangle
                className="h-4 w-4 text-amber-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{result.accuracyWarning}</span>
            </div>
          )}

          {geofence && (
            <div
              role={geofence.allowed ? 'status' : 'alert'}
              className={`rounded-md border px-3 py-2 flex items-start gap-2 ${
                geofence.allowed
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  : 'border-red-300 bg-red-50 text-red-950'
              }`}
            >
              {geofence.allowed ? (
                <CheckCircle2
                  className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : (
                <XCircle
                  className="h-4 w-4 text-red-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              )}
              <span>{geofence.message}</span>
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-600 leading-relaxed">
        {BROWSER_GNSS_DISCLOSURE}
      </p>
    </div>
  );
}
