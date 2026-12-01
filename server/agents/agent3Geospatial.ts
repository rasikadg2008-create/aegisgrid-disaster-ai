import type {
  AgentResult,
  Coordinates,
  Detection,
  GeoFacility,
  GeolocationStatus,
  RiskZone,
} from '../../src/types/disaster.ts';
import {
  calculatePolygonAreaSqKm,
  GEOLOCATION_LABELS,
} from '../../src/utils/geospatial.ts';
import { validateLocationInRegion } from '../../src/utils/geofence.ts';
import { DEFAULT_OPERATIONAL_REGION_ID } from '../../src/config/regions.ts';
import { getSimulatedReferenceContext } from '../geospatial/geoProviders.ts';
import type { ImageIntelOutput } from './agent1ImageIntel.ts';

export interface GeospatialAgentOutput {
  incidentCoordinates: Coordinates | null;
  geolocationStatus: GeolocationStatus;
  geolocationNote: string;
  geolocatedDetections: Detection[];
  riskZones: RiskZone[];
  nearbyFacilities: GeoFacility[];
  regionContext?: {
    regionId: string;
    regionName: string;
    districtName: string | null;
    geofenceVerified: boolean;
  };
}

export async function runGeospatialIntelligenceAgent(params: {
  suppliedCoordinates: Coordinates | null;
  hasExplicitGpsMetadata: boolean;
  rawDetections: ImageIntelOutput['rawDetections'];
  severity: 'critical' | 'high' | 'moderate' | 'low' | 'unknown';
  regionId?: string;
}): Promise<AgentResult<GeospatialAgentOutput>> {
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();
  const warnings: string[] = [];
  const regionId = params.regionId || DEFAULT_OPERATIONAL_REGION_ID;

  let geolocationStatus: GeolocationStatus = 'unknown';
  if (params.suppliedCoordinates) {
    geolocationStatus = params.hasExplicitGpsMetadata
      ? 'verified_gps'
      : 'inferred_user_input';
  }

  let regionContext: GeospatialAgentOutput['regionContext'];
  if (params.suppliedCoordinates) {
    const geofence = validateLocationInRegion(params.suppliedCoordinates, regionId);
    regionContext = {
      regionId: geofence.regionId,
      regionName: geofence.regionName,
      districtName: geofence.districtName,
      geofenceVerified: geofence.allowed,
    };
    if (!geofence.allowed) {
      warnings.push(geofence.message);
    }
  }

  // Without camera pose + intrinsics + GCPs, individual detections cannot be projected to real-world coordinates
  const detectionGeoStatus: GeolocationStatus = params.suppliedCoordinates
    ? 'approximate_incident'
    : 'unknown';

  const detectionGeoLabel = GEOLOCATION_LABELS[detectionGeoStatus];

  if (!params.suppliedCoordinates) {
    warnings.push(
      'Location unknown — no coordinates supplied. Map pin and spatial proximity cannot be computed.'
    );
  } else {
    warnings.push(
      'Geolocation unavailable — approximate incident location only. Camera intrinsics and pose telemetry are absent, so pixel detections are not projected to individual ground coordinates.'
    );
  }

  const geolocatedDetections: Detection[] = params.rawDetections.map((raw) => ({
    ...raw,
    coordinates: null, // Never invent per-detection coordinates without photogrammetric projection
    geolocationStatus: detectionGeoStatus,
    geolocationLabel: detectionGeoLabel,
  }));

  const riskZones: RiskZone[] = [];
  let nearbyFacilities: GeoFacility[] = [];

  if (params.suppliedCoordinates) {
    const { lat, lng } = params.suppliedCoordinates;
    const dLat = 0.0045;
    const dLng = 0.0055;
    const polygon: Array<[number, number]> = [
      [lat + dLat, lng - dLng],
      [lat + dLat, lng + dLng],
      [lat - dLat, lng + dLng],
      [lat - dLat, lng - dLng],
    ];
    const zoneSeverity =
      params.severity === 'critical'
        ? 'critical'
        : params.severity === 'high'
          ? 'high'
          : params.severity === 'moderate'
            ? 'moderate'
            : 'monitoring';

    riskZones.push({
      id: `rz-approx-${Date.now()}`,
      name: 'Approximate Incident Assessment Envelope (Simulated Radius)',
      severity: zoneSeverity,
      polygon,
      areaSqKm: calculatePolygonAreaSqKm(polygon),
      rationale:
        'Approximate 1 km bounding envelope centered on supplied incident coordinates (not a calibrated hazard boundary).',
      isSimulated: true,
    });

    nearbyFacilities = getSimulatedReferenceContext(params.suppliedCoordinates).facilities;
  }

  const endMs = Date.now();
  return {
    agentId: 'agent-3-geospatial',
    agentName: 'Geospatial Intelligence Agent',
    roleDescription:
      'Enforces coordinate provenance, validates Tamil Nadu geofence boundaries via Turf.js, and flags missing georeferencing telemetry.',
    status: warnings.length > 0 ? 'warning' : 'completed',
    startTime,
    completionTime: new Date(endMs).toISOString(),
    durationMs: endMs - startMs,
    result: {
      incidentCoordinates: params.suppliedCoordinates,
      geolocationStatus,
      geolocationNote: GEOLOCATION_LABELS[geolocationStatus],
      geolocatedDetections,
      riskZones,
      nearbyFacilities,
      regionContext,
    },
    warnings,
    errors: [],
  };
}
