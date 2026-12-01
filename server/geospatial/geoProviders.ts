import * as turf from '@turf/turf';
import { getGeminiTelemetry } from '../gemini/geminiClient.ts';
import type {
  Coordinates,
  GeoFacility,
  IntegrationProviderStatus,
  RoadSegment,
} from '../../src/types/disaster.ts';

export interface GeocodingProviderResult {
  found: boolean;
  coordinates: Coordinates | null;
  displayName?: string;
  provider: string;
  attribution: string;
  error?: string;
}

export interface RoutingProviderResult {
  available: boolean;
  distanceKm: number | null;
  durationMinutes: number | null;
  geometry: Array<[number, number]>;
  provider: string;
  isFallbackStraightLine: boolean;
  note: string;
}

const geocodeCache = new Map<string, GeocodingProviderResult>();
let lastNominatimRequestMs = 0;
let lastNominatimSuccessAt: string | null = null;
let lastNominatimError: string | null = null;
let lastOsrmSuccessAt: string | null = null;
let lastOsrmError: string | null = null;

/**
 * Nominatim Geocoding Provider with 1 req/sec rate etiquette, caching, and graceful error handling.
 */
export async function geocodeWithNominatim(
  query: string
): Promise<GeocodingProviderResult> {
  const normalized = query.trim().toLowerCase();
  if (!normalized || normalized.length < 2) {
    return {
      found: false,
      coordinates: null,
      provider: 'Nominatim (OpenStreetMap)',
      attribution: '© OpenStreetMap contributors',
      error: 'Location query must be at least 2 characters.',
    };
  }

  const cached = geocodeCache.get(normalized);
  if (cached) return cached;

  const now = Date.now();
  const elapsed = now - lastNominatimRequestMs;
  if (elapsed < 1050) {
    await new Promise((r) => setTimeout(r, 1050 - elapsed));
  }
  lastNominatimRequestMs = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
      query.trim()
    )}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'AegisGrid-Disaster-Platform/1.0 (hackathon-prototype)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`Nominatim HTTP ${response.status}`);
    }

    const items = (await response.json()) as Array<{
      lat?: string;
      lon?: string;
      display_name?: string;
    }>;

    lastNominatimSuccessAt = new Date().toISOString();
    lastNominatimError = null;

    if (!Array.isArray(items) || items.length === 0) {
      const miss: GeocodingProviderResult = {
        found: false,
        coordinates: null,
        provider: 'Nominatim (OpenStreetMap)',
        attribution: '© OpenStreetMap contributors',
        error: 'No matching location found in OpenStreetMap Nominatim.',
      };
      return miss;
    }

    const lat = Number(items[0].lat);
    const lng = Number(items[0].lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new Error('Nominatim returned non-numeric coordinates');
    }

    const result: GeocodingProviderResult = {
      found: true,
      coordinates: { lat, lng },
      displayName: items[0].display_name,
      provider: 'Nominatim (OpenStreetMap)',
      attribution: '© OpenStreetMap contributors',
    };
    geocodeCache.set(normalized, result);
    return result;
  } catch (err) {
    lastNominatimError =
      err instanceof Error ? err.message : 'Geocoding provider unreachable';
    return {
      found: false,
      coordinates: null,
      provider: 'Nominatim (OpenStreetMap)',
      attribution: '© OpenStreetMap contributors',
      error:
        'Geocoding service unavailable or rate-limited. Enter coordinates manually if known.',
    };
  }
}

/**
 * Modular Routing Provider using OSRM public endpoint with graceful Turf.js straight-line fallback.
 */
export async function computeRouteWithOsrm(
  from: Coordinates,
  to: Coordinates
): Promise<RoutingProviderResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'AegisGrid-Disaster-Platform/1.0',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`OSRM HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };

    const route = data.routes?.[0];
    if (data.code !== 'Ok' || !route || !route.geometry?.coordinates) {
      throw new Error('No drivable OSRM route returned');
    }

    lastOsrmSuccessAt = new Date().toISOString();
    lastOsrmError = null;

    return {
      available: true,
      distanceKm: Number(((route.distance ?? 0) / 1000).toFixed(2)),
      durationMinutes: Number(((route.duration ?? 0) / 60).toFixed(1)),
      geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      provider: 'OSRM Public Routing Service',
      isFallbackStraightLine: false,
      note: 'Route derived from OpenStreetMap road network; does not reflect unmapped disaster obstructions.',
    };
  } catch (err) {
    lastOsrmError =
      err instanceof Error ? err.message : 'Routing service unavailable';
    const km = Number(
      turf
        .distance(turf.point([from.lng, from.lat]), turf.point([to.lng, to.lat]), {
          units: 'kilometers',
        })
        .toFixed(2)
    );
    return {
      available: false,
      distanceKm: km,
      durationMinutes: null,
      geometry: [
        [from.lat, from.lng],
        [to.lat, to.lng],
      ],
      provider: 'Geodesic Fallback (Turf.js)',
      isFallbackStraightLine: true,
      note: 'Routing API unavailable — displaying straight-line geodesic distance only.',
    };
  }
}

/**
 * Generates clearly labelled simulated reference facilities around user-supplied coordinates
 * only when a live GIS facility database is not connected.
 */
export function getSimulatedReferenceContext(origin: Coordinates): {
  facilities: GeoFacility[];
  roads: RoadSegment[];
} {
  const facilities: GeoFacility[] = [
    {
      id: `sim-hosp-${Date.now()}`,
      name: 'Reference Hospital (Simulated Overlay)',
      type: 'hospital',
      coordinates: { lat: origin.lat + 0.014, lng: origin.lng - 0.017 },
      capacity: 'Simulated reference marker',
      distanceKm: Number(
        turf
          .distance(
            turf.point([origin.lng, origin.lat]),
            turf.point([origin.lng - 0.017, origin.lat + 0.014]),
            { units: 'kilometers' }
          )
          .toFixed(2)
      ),
      isSimulated: true,
    },
    {
      id: `sim-shelter-${Date.now()}`,
      name: 'Reference Emergency Shelter (Simulated Overlay)',
      type: 'shelter',
      coordinates: { lat: origin.lat - 0.011, lng: origin.lng + 0.012 },
      capacity: 'Simulated reference marker',
      distanceKm: Number(
        turf
          .distance(
            turf.point([origin.lng, origin.lat]),
            turf.point([origin.lng + 0.012, origin.lat - 0.011]),
            { units: 'kilometers' }
          )
          .toFixed(2)
      ),
      isSimulated: true,
    },
  ];

  const roads: RoadSegment[] = [];
  return { facilities, roads };
}

export function getIntegrationProvidersStatus(): IntegrationProviderStatus[] {
  const gemini = getGeminiTelemetry();
  return [
    {
      id: 'gemini-api',
      name: `Google Gemini Multimodal (${gemini.model})`,
      category: 'ai',
      status: gemini.configured
        ? gemini.errorState
          ? 'degraded'
          : 'connected'
        : 'unavailable',
      kind: gemini.configured ? 'real' : 'unavailable',
      apiConfigured: gemini.configured,
      dataAvailability: gemini.configured
        ? 'Live multimodal image & temporal analysis enabled'
        : 'Server GEMINI_API_KEY not configured (Demo Mode available)',
      lastSuccessfulRequest: gemini.lastSuccessfulRequest,
      errorState: gemini.errorState,
      description:
        'Server-side @google/genai integration for visual disaster scene interpretation and structured JSON extraction.',
    },
    {
      id: 'osm-tiles',
      name: 'OpenStreetMap Tile Layer (Leaflet)',
      category: 'mapping',
      status: 'connected',
      kind: 'real',
      apiConfigured: true,
      dataAvailability: 'Public OSM raster tiles with attribution',
      lastSuccessfulRequest: null,
      errorState: null,
      description:
        'Interactive basemap tiles rendered client-side via Leaflet and React-Leaflet.',
    },
    {
      id: 'nominatim',
      name: 'Nominatim Geocoding (OSM)',
      category: 'geocoding',
      status: lastNominatimError ? 'degraded' : 'connected',
      kind: 'real',
      apiConfigured: true,
      dataAvailability: 'Rate-limited (1 req/sec) place-name lookup',
      lastSuccessfulRequest: lastNominatimSuccessAt,
      errorState: lastNominatimError,
      description:
        'Converts location names to approximate coordinates on demand; manual lat/lng fallback supported.',
    },
    {
      id: 'osrm-routing',
      name: 'OSRM Road Routing Provider',
      category: 'routing',
      status: lastOsrmError ? 'degraded' : 'connected',
      kind: 'real',
      apiConfigured: true,
      dataAvailability: 'Public demo road routing with Turf.js fallback',
      lastSuccessfulRequest: lastOsrmSuccessAt,
      errorState: lastOsrmError,
      description:
        'Modular routing abstraction computing drivable routes between incident coordinates and staged facilities.',
    },
    {
      id: 'turf-geofence',
      name: 'Turf.js + GeoJSON Regional Geofencing (Tamil Nadu)',
      category: 'mapping',
      status: 'connected',
      kind: 'real',
      apiConfigured: true,
      dataAvailability:
        'Active point-in-polygon validation using OSM state MultiPolygon & 32-district GeoJSON',
      lastSuccessfulRequest: null,
      errorState: null,
      description:
        'Open-source spatial boundary enforcement restricting incident analysis to Tamil Nadu, India (configurable via regions registry).',
    },
    {
      id: 'browser-gnss',
      name: 'Device Browser Geolocation (NavIC-Aware)',
      category: 'gnss',
      status: 'connected',
      kind: 'real',
      apiConfigured: true,
      dataAvailability:
        'Client-side high-accuracy GNSS with OS location fusion; individual satellite constellations not exposed by web browsers',
      lastSuccessfulRequest: null,
      errorState: null,
      description:
        'Obtains device latitude, longitude, and reported accuracy with permission. On NavIC-capable devices, OS fusion may leverage NavIC alongside GPS.',
    },
    {
      id: 'native-android-navic',
      name: 'Native Android IRNSS / NavIC Raw GNSS Bridge',
      category: 'gnss',
      status: 'stub',
      kind: 'unavailable',
      apiConfigured: false,
      dataAvailability: 'Interface ready (NativeAndroidGnssBridgeStub)',
      lastSuccessfulRequest: null,
      errorState: null,
      description:
        'Modular extension point for future Android GnssStatus.Callback (CONSTELLATION_IRNSS) hardware telemetry in a native wrapper.',
    },
    {
      id: 'future-cv',
      name: 'Dedicated Object-Detection CV Model (YOLO/DETR)',
      category: 'vision',
      status: 'stub',
      kind: 'unavailable',
      apiConfigured: false,
      dataAvailability: 'Interface defined (FutureObjectDetectionProvider)',
      lastSuccessfulRequest: null,
      errorState: null,
      description:
        'Plug-in interface for calibrated bounding-box & pixel-segmentation computer vision models. Currently using Gemini visual assessment.',
    },
    {
      id: 'future-eo-sar',
      name: 'ISRO / Earth Observation SAR & Hyperspectral Feed',
      category: 'earth_observation',
      status: 'stub',
      kind: 'unavailable',
      apiConfigured: false,
      dataAvailability: 'Not connected — modular provider interface only',
      lastSuccessfulRequest: null,
      errorState: null,
      description:
        'Extensible satellite ingestion interface for future Sentinel/ISRO Bhuvan/NISAR SAR and multispectral GeoTIFF feeds.',
    },
  ];
}
