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
  idle: 'Ready (Permission Required)',
  requesting: 'Acquiring Device GNSS Fix...',
  acquired: 'Location Acquired',
  inaccurate: 'Acquired (Low / Coarse Accuracy)',
  permission_denied: 'Permission Denied',
  unavailable: 'Location Unavailable',
  timeout: 'Fix Timed Out',
  unsupported: 'Geolocation Unsupported',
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
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Satellite className="h-4 w-4 text-sky-400 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-slate-200">
              Device GNSS Location (NavIC-Aware)
            </p>
            <p className="text-[11px] text-slate-400">
              Status:{' '}
              <span
                className={`font-medium ${
                  status === 'acquired'
                    ? 'text-emerald-300'
                    : status === 'inaccurate' || status === 'timeout'
                      ? 'text-amber-300'
                      : status === 'permission_denied' ||
                          status === 'unavailable' ||
                          status === 'unsupported'
                        ? 'text-red-300'
                        : 'text-slate-300'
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
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {status === 'requesting' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Locating...</span>
            </>
          ) : (
            <>
              <LocateFixed className="h-3.5 w-3.5" />
              <span>Use Device Location</span>
            </>
          )}
        </button>
      </div>

      {result && !fix && (
        <div
          role="alert"
          className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200 flex items-start gap-2"
        >
          <XCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{result.message}</span>
        </div>
      )}

      {fix && (
        <div className="space-y-2.5 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 rounded-md border border-slate-800 bg-slate-900/70 p-2.5">
            <div>
              <span className="text-[11px] text-slate-400 block">Latitude</span>
              <span className="font-mono text-slate-100 tabular-nums">
                {fix.coordinates.lat.toFixed(6)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Longitude</span>
              <span className="font-mono text-slate-100 tabular-nums">
                {fix.coordinates.lng.toFixed(6)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">
                Reported Accuracy
              </span>
              <span
                className={`font-mono tabular-nums ${
                  accuracyMeta?.quality === 'high'
                    ? 'text-emerald-300'
                    : accuracyMeta?.quality === 'moderate'
                      ? 'text-sky-300'
                      : 'text-amber-300'
                }`}
              >
                {fix.accuracyMeters !== null
                  ? `±${fix.accuracyMeters} m (${accuracyMeta?.quality})`
                  : 'Unreported'}
              </span>
            </div>
          </div>

          {result?.accuracyWarning && (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{result.accuracyWarning}</span>
            </div>
          )}

          {geofence && (
            <div
              className={`rounded-md border px-3 py-2 flex items-start gap-2 ${
                geofence.allowed
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              {geofence.allowed ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <XCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{geofence.message}</span>
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-400 leading-relaxed">
        {BROWSER_GNSS_DISCLOSURE}
      </p>
    </div>
  );
}
