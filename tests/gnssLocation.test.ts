import { describe, expect, it } from 'vitest';
import {
  BrowserGeolocationProvider,
  classifyGnssAccuracy,
  NativeAndroidGnssBridgeStub,
  type GeolocationApiLike,
} from '../src/utils/gnssLocation.ts';

function mockPos(lat: number, lng: number, accuracy: number): GeolocationPosition {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy,
      altitude: 12,
      altitudeAccuracy: 5,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: Date.now(),
    toJSON: () => ({}),
  };
}

function mockErr(code: number, message: string): GeolocationPositionError {
  return {
    code,
    message,
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  };
}

describe('NavIC-Aware GNSS Location Module', () => {
  it('handles browser permission denied cleanly', async () => {
    const mockApi: GeolocationApiLike = {
      getCurrentPosition: (_ok, err) => err?.(mockErr(1, 'User denied Geolocation')),
    };
    const provider = new BrowserGeolocationProvider(mockApi);
    const res = await provider.getCurrentFix();

    expect(res.status).toBe('permission_denied');
    expect(res.fix).toBeNull();
    expect(res.message).toContain('permission was denied');
  });

  it('handles location unavailable and timeout scenarios', async () => {
    const unavailApi: GeolocationApiLike = {
      getCurrentPosition: (_ok, err) => err?.(mockErr(2, 'Position unavailable')),
    };
    const unavailRes = await new BrowserGeolocationProvider(unavailApi).getCurrentFix();
    expect(unavailRes.status).toBe('unavailable');
    expect(unavailRes.fix).toBeNull();

    const timeoutApi: GeolocationApiLike = {
      getCurrentPosition: (_ok, err) => err?.(mockErr(3, 'Timeout expired')),
    };
    const timeoutRes = await new BrowserGeolocationProvider(timeoutApi).getCurrentFix();
    expect(timeoutRes.status).toBe('timeout');
    expect(timeoutRes.fix).toBeNull();
  });

  it('handles unsupported browser geolocation gracefully', async () => {
    const provider = new BrowserGeolocationProvider(null);
    const res = await provider.getCurrentFix();
    expect(res.status).toBe('unsupported');
    expect(res.fix).toBeNull();
  });

  it('flags inaccurate/coarse fixes (>150m) with explicit warning and never claims NavIC-only lock', async () => {
    const coarseApi: GeolocationApiLike = {
      getCurrentPosition: (ok) => ok(mockPos(13.0762, 80.2648, 480)),
    };
    const res = await new BrowserGeolocationProvider(coarseApi).getCurrentFix();

    expect(res.status).toBe('inaccurate');
    expect(res.fix).not.toBeNull();
    expect(res.fix?.accuracyQuality).toBe('low');
    expect(res.accuracyWarning).toContain('480 m');
    expect(res.fix?.rawConstellationTelemetryAvailable).toBe(false);
    expect(res.fix?.constellationSummary).toBeNull();
    expect(res.disclosure).toContain('do not expose which individual satellite constellation');
  });

  it('acquires high-precision GNSS fix cleanly with honest constellation disclosure', async () => {
    const highAccApi: GeolocationApiLike = {
      getCurrentPosition: (ok) => ok(mockPos(13.0762, 80.2648, 8.5)),
    };
    const res = await new BrowserGeolocationProvider(highAccApi).getCurrentFix();

    expect(res.status).toBe('acquired');
    expect(res.fix?.coordinates).toEqual({ lat: 13.0762, lng: 80.2648 });
    expect(res.fix?.accuracyMeters).toBe(8.5);
    expect(res.fix?.accuracyQuality).toBe('high');
    expect(res.accuracyWarning).toBeNull();
    expect(classifyGnssAccuracy(8.5).quality).toBe('high');
  });

  it('keeps native Android IRNSS/NavIC bridge cleanly stubbed in web runtime', async () => {
    const stub = new NativeAndroidGnssBridgeStub();
    expect(stub.isNativeNavicTelemetryCapable).toBe(true);
    const res = await stub.getCurrentFix();
    expect(res.status).toBe('unsupported');
    expect(res.fix).toBeNull();
  });
});
