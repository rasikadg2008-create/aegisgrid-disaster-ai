import type {
  Coordinates,
  Incident,
  IntegrationProviderStatus,
  PriorityWeights,
  TemporalComparisonResult,
} from '../types/disaster.ts';

export interface SystemHealthResponse {
  status: 'ok';
  geminiConfigured: boolean;
  geminiModel: string;
  operationalRegion?: {
    id: string;
    name: string;
    shortName: string;
    restrictionEnabled: boolean;
  };
  providers: IntegrationProviderStatus[];
  timestamp: string;
}

export interface AnalyzePayload {
  incidentName: string;
  disasterType: Incident['disasterType'];
  location: string;
  description: string;
  coordinates: Coordinates | null;
  hasExplicitGpsMetadata: boolean;
  sourceType: 'satellite' | 'drone_uav' | 'ground_photo' | 'video_frame';
  captureTimestamp?: string;
  regionId?: string;
  gnssAccuracyMeters?: number | null;
  gnssSourceDisclosure?: string | null;
  priorityWeights?: PriorityWeights;
  images: Array<{
    imageId: string;
    fileName: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    base64Data: string;
    width?: number;
    height?: number;
  }>;
}

export interface TemporalComparePayload {
  incidentName: string;
  disasterType: Incident['disasterType'];
  location: string;
  imageA: {
    imageId: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    base64Data: string;
    timestamp: string;
  };
  imageB: {
    imageId: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    base64Data: string;
    timestamp: string;
  };
}

export interface GeocodeResult {
  found: boolean;
  coordinates: Coordinates | null;
  displayName?: string;
  provider: string;
  attribution: string;
  error?: string;
  regionValidation?: {
    allowed: boolean;
    regionId: string;
    regionName: string;
    districtName: string | null;
    message: string;
  } | null;
}

export interface RouteResult {
  available: boolean;
  distanceKm: number | null;
  durationMinutes: number | null;
  geometry: Array<[number, number]>;
  provider: string;
  isFallbackStraightLine: boolean;
  note: string;
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    details?: string;
  };
  if (!res.ok) {
    const combined =
      data.error && data.details
        ? `${data.error} (${data.details})`
        : data.error || data.details || `Request failed with status ${res.status}`;
    throw new Error(combined);
  }
  return data;
}

export async function fetchSystemHealth(): Promise<SystemHealthResponse> {
  const res = await fetch('/api/health');
  return parseJsonResponse<SystemHealthResponse>(res);
}

export async function runLiveAnalysis(
  payload: AnalyzePayload,
  signal?: AbortSignal
): Promise<{ incident: Incident }> {
  const res = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return parseJsonResponse<{ incident: Incident }>(res);
}

export async function runLiveTemporalComparison(
  payload: TemporalComparePayload
): Promise<{ comparison: TemporalComparisonResult }> {
  const res = await fetch('/api/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ comparison: TemporalComparisonResult }>(res);
}

export async function geocodeLocation(
  query: string,
  regionId = 'tamil-nadu'
): Promise<GeocodeResult> {
  const res = await fetch(
    `/api/geocode?q=${encodeURIComponent(query)}&regionId=${encodeURIComponent(regionId)}`
  );
  return parseJsonResponse<GeocodeResult>(res);
}

export async function computeRoute(
  from: Coordinates,
  to: Coordinates
): Promise<RouteResult> {
  const res = await fetch('/api/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to }),
  });
  return parseJsonResponse<RouteResult>(res);
}

export async function syncIncidentToServer(incident: Incident): Promise<void> {
  await fetch('/api/incidents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(incident),
  }).catch(() => {
    // Non-fatal local persistence still holds state if server restarted
  });
}
