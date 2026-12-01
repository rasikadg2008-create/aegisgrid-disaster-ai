import type { Coordinates } from '../types/disaster.ts';

export type GnssProviderStatus =
  | 'idle'
  | 'requesting'
  | 'acquired'
  | 'permission_denied'
  | 'unavailable'
  | 'timeout'
  | 'inaccurate'
  | 'unsupported';

export type GnssAccuracyQuality = 'high' | 'moderate' | 'low';

export interface GnssPositionFix {
  coordinates: Coordinates;
  accuracyMeters: number | null;
  accuracyQuality: GnssAccuracyQuality;
  altitudeMeters: number | null;
  headingDeg: number | null;
  speedMps: number | null;
  timestamp: string;
  providerId: 'browser_geolocation' | 'native_android_gnss';
  constellationDisclosure: string;
  rawConstellationTelemetryAvailable: boolean;
  /** Only populated by native hardware bridges (e.g., Android GnssStatus); null in web browsers */
  constellationSummary: {
    constellationsObserved: string[];
    navicSupportedByHardware: boolean | null;
    navicSignalsUsedCount: number | null;
  } | null;
}

export interface GnssAcquisitionResult {
  status: GnssProviderStatus;
  fix: GnssPositionFix | null;
  message: string;
  accuracyWarning: string | null;
  disclosure: string;
}

export const BROWSER_GNSS_DISCLOSURE =
  'Obtained via device/browser Geolocation API (high-accuracy GNSS + OS location fusion). On NavIC-capable devices in India, the OS may utilize NavIC alongside GPS/GLONASS/Galileo, but web browsers do not expose which individual satellite constellation produced the fix.';

export const INACCURATE_THRESHOLD_METERS = 150;
export const HIGH_ACCURACY_THRESHOLD_METERS = 25;

export function classifyGnssAccuracy(accuracyMeters: number | null): {
  quality: GnssAccuracyQuality;
  warning: string | null;
  label: string;
} {
  if (accuracyMeters === null || !Number.isFinite(accuracyMeters)) {
    return {
      quality: 'low',
      warning:
        'Device did not report positional accuracy. Verify coordinates against the map before analysis.',
      label: 'Accuracy unreported',
    };
  }
  if (accuracyMeters <= HIGH_ACCURACY_THRESHOLD_METERS) {
    return {
      quality: 'high',
      warning: null,
      label: `High GNSS precision (±${Math.round(accuracyMeters)} m)`,
    };
  }
  if (accuracyMeters <= INACCURATE_THRESHOLD_METERS) {
    return {
      quality: 'moderate',
      warning: null,
      label: `Moderate precision (±${Math.round(accuracyMeters)} m)`,
    };
  }
  return {
    quality: 'low',
    warning: `Reported accuracy (±${Math.round(accuracyMeters)} m) exceeds ${INACCURATE_THRESHOLD_METERS} m and may come from Wi-Fi/cell/IP fallback rather than a clear sky GNSS fix. Move outdoors or verify coordinates on the map.`,
    label: `Low / Coarse accuracy (±${Math.round(accuracyMeters)} m)`,
  };
}

/**
 * Minimal browser Geolocation interface for clean dependency injection in tests.
 */
export interface GeolocationApiLike {
  getCurrentPosition(
    successCallback: (position: GeolocationPosition) => void,
    errorCallback?: (error: GeolocationPositionError) => void,
    options?: PositionOptions
  ): void;
}

export interface GnssLocationProvider {
  readonly providerId: string;
  readonly displayName: string;
  readonly isNativeNavicTelemetryCapable: boolean;
  getCurrentFix(options?: PositionOptions): Promise<GnssAcquisitionResult>;
}

/**
 * Standard Web Geolocation provider with NavIC-aware high-accuracy hints and honest constellation disclosure.
 */
export class BrowserGeolocationProvider implements GnssLocationProvider {
  public readonly providerId = 'browser_geolocation';
  public readonly displayName = 'Browser / Device GNSS Geolocation (NavIC-Aware)';
  public readonly isNativeNavicTelemetryCapable = false;

  private readonly geoApi: GeolocationApiLike | null;

  constructor(geoApi?: GeolocationApiLike | null) {
    if (geoApi !== undefined) {
      this.geoApi = geoApi;
    } else if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      this.geoApi = navigator.geolocation;
    } else {
      this.geoApi = null;
    }
  }

  public async getCurrentFix(
    options: PositionOptions = {
      enableHighAccuracy: true,
      timeout: 12_000,
      maximumAge: 0,
    }
  ): Promise<GnssAcquisitionResult> {
    if (!this.geoApi) {
      return {
        status: 'unsupported',
        fix: null,
        message:
          'Device Geolocation API is unavailable in this browser or context (requires HTTPS or localhost). Enter coordinates manually or use location lookup.',
        accuracyWarning: null,
        disclosure: BROWSER_GNSS_DISCLOSURE,
      };
    }

    return new Promise<GnssAcquisitionResult>((resolve) => {
      this.geoApi!.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            resolve({
              status: 'unavailable',
              fix: null,
              message: 'Device returned invalid coordinates.',
              accuracyWarning: null,
              disclosure: BROWSER_GNSS_DISCLOSURE,
            });
            return;
          }

          const accuracyMeters = Number.isFinite(pos.coords.accuracy)
            ? Number(pos.coords.accuracy.toFixed(1))
            : null;
          const accuracyMeta = classifyGnssAccuracy(accuracyMeters);
          const isInaccurate =
            accuracyMeters === null || accuracyMeters > INACCURATE_THRESHOLD_METERS;

          const fix: GnssPositionFix = {
            coordinates: {
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
            },
            accuracyMeters,
            accuracyQuality: accuracyMeta.quality,
            altitudeMeters:
              pos.coords.altitude !== null && Number.isFinite(pos.coords.altitude)
                ? Number(pos.coords.altitude.toFixed(1))
                : null,
            headingDeg:
              pos.coords.heading !== null && Number.isFinite(pos.coords.heading)
                ? Number(pos.coords.heading.toFixed(1))
                : null,
            speedMps:
              pos.coords.speed !== null && Number.isFinite(pos.coords.speed)
                ? Number(pos.coords.speed.toFixed(2))
                : null,
            timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
            providerId: 'browser_geolocation',
            constellationDisclosure: BROWSER_GNSS_DISCLOSURE,
            rawConstellationTelemetryAvailable: false,
            constellationSummary: null,
          };

          resolve({
            status: isInaccurate ? 'inaccurate' : 'acquired',
            fix,
            message: isInaccurate
              ? `Location acquired with coarse accuracy (±${accuracyMeters ?? '?'} m).`
              : `Device location acquired (±${accuracyMeters} m).`,
            accuracyWarning: accuracyMeta.warning,
            disclosure: BROWSER_GNSS_DISCLOSURE,
          });
        },
        (err) => {
          // Standard GeolocationPositionError codes: 1=PERMISSION_DENIED, 2=POSITION_UNAVAILABLE, 3=TIMEOUT
          if (err.code === 1) {
            resolve({
              status: 'permission_denied',
              fix: null,
              message:
                'Location permission was denied by the browser or user. Grant location access or enter Tamil Nadu coordinates manually.',
              accuracyWarning: null,
              disclosure: BROWSER_GNSS_DISCLOSURE,
            });
            return;
          }
          if (err.code === 3) {
            resolve({
              status: 'timeout',
              fix: null,
              message:
                'GNSS position fix timed out before reaching required accuracy. Retry outdoors or enter coordinates manually.',
              accuracyWarning: null,
              disclosure: BROWSER_GNSS_DISCLOSURE,
            });
            return;
          }
          resolve({
            status: 'unavailable',
            fix: null,
            message:
              'Device location is currently unavailable (GNSS/network signal missing). Enter coordinates manually or pick a district.',
            accuracyWarning: null,
            disclosure: BROWSER_GNSS_DISCLOSURE,
          });
        },
        options
      );
    });
  }
}

/**
 * Extension point for future native Android (Capacitor/Kotlin WebView bridge) integration
 * reading Android GnssStatus.Callback (CONSTELLATION_IRNSS = NavIC) directly from hardware.
 */
export class NativeAndroidGnssBridgeStub implements GnssLocationProvider {
  public readonly providerId = 'native_android_gnss';
  public readonly displayName = 'Native Android IRNSS / NavIC Raw GNSS Bridge (Future)';
  public readonly isNativeNavicTelemetryCapable = true;

  public async getCurrentFix(): Promise<GnssAcquisitionResult> {
    return {
      status: 'unsupported',
      fix: null,
      message:
        'Native Android GnssStatus / IRNSS hardware bridge is not attached in this web runtime.',
      accuracyWarning: null,
      disclosure:
        'Requires native Android app wrapper with ACCESS_FINE_LOCATION and GnssStatus.Callback (CONSTELLATION_IRNSS).',
    };
  }
}
