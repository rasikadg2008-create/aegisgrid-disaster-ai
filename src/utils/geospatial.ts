import * as turf from '@turf/turf';
import type {
  CameraPoseMetadata,
  Coordinates,
  Detection,
  GeoFacility,
  GeolocationStatus,
  GeorefValidationPoint,
  Incident,
} from '../types/disaster.ts';

export const GEOLOCATION_LABELS: Record<GeolocationStatus, string> = {
  verified_gps: 'Verified coordinates from supplied GPS or trusted geographic data',
  approximate_incident:
    'Geolocation unavailable — approximate incident location only.',
  inferred_user_input: 'Coordinates inferred from user input',
  unknown: 'Location unknown — no coordinates supplied',
};

export function validateCoordinates(
  lat: unknown,
  lng: unknown
): { valid: boolean; coordinates: Coordinates | null; error?: string } {
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') {
    return { valid: false, coordinates: null, error: 'Coordinates not provided' };
  }
  const parsedLat = typeof lat === 'number' ? lat : Number(lat);
  const parsedLng = typeof lng === 'number' ? lng : Number(lng);

  if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
    return { valid: false, coordinates: null, error: 'Coordinates must be finite numbers' };
  }
  if (parsedLat < -90 || parsedLat > 90) {
    return { valid: false, coordinates: null, error: 'Latitude must be between -90 and 90 degrees' };
  }
  if (parsedLng < -180 || parsedLng > 180) {
    return { valid: false, coordinates: null, error: 'Longitude must be between -180 and 180 degrees' };
  }
  return { valid: true, coordinates: { lat: parsedLat, lng: parsedLng } };
}

export function calculateDistanceKm(a: Coordinates, b: Coordinates): number {
  const from = turf.point([a.lng, a.lat]);
  const to = turf.point([b.lng, b.lat]);
  return Number(turf.distance(from, to, { units: 'kilometers' }).toFixed(3));
}

export function calculateDistanceMeters(a: Coordinates, b: Coordinates): number {
  const from = turf.point([a.lng, a.lat]);
  const to = turf.point([b.lng, b.lat]);
  return Number(turf.distance(from, to, { units: 'meters' }).toFixed(2));
}

export function isPointInPolygon(
  pointCoords: Coordinates,
  polygonLatLng: Array<[number, number]>
): boolean {
  if (polygonLatLng.length < 3) return false;
  const ring = polygonLatLng.map(([lat, lng]) => [lng, lat] as [number, number]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  const pt = turf.point([pointCoords.lng, pointCoords.lat]);
  const poly = turf.polygon([ring]);
  return turf.booleanPointInPolygon(pt, poly);
}

export function calculatePolygonAreaSqKm(
  polygonLatLng: Array<[number, number]>
): number {
  if (polygonLatLng.length < 3) return 0;
  const ring = polygonLatLng.map(([lat, lng]) => [lng, lat] as [number, number]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  const poly = turf.polygon([ring]);
  const sqMeters = turf.area(poly);
  return Number((sqMeters / 1_000_000).toFixed(4));
}

export function sortFacilitiesByDistance(
  origin: Coordinates | null,
  facilities: GeoFacility[]
): GeoFacility[] {
  if (!origin) return facilities;
  return facilities
    .map((facility) => ({
      ...facility,
      distanceKm: calculateDistanceKm(origin, facility.coordinates),
    }))
    .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
}

export function clusterNearbyIncidents(
  incidents: Incident[],
  radiusKm = 25
): Array<{ center: Coordinates; incidentIds: string[]; count: number }> {
  const geolocated = incidents.filter((inc) => inc.coordinates !== null);
  const visited = new Set<string>();
  const clusters: Array<{ center: Coordinates; incidentIds: string[]; count: number }> = [];

  for (const inc of geolocated) {
    if (visited.has(inc.incidentId) || !inc.coordinates) continue;
    visited.add(inc.incidentId);
    const group = [inc];

    for (const candidate of geolocated) {
      if (visited.has(candidate.incidentId) || !candidate.coordinates) continue;
      if (calculateDistanceKm(inc.coordinates, candidate.coordinates) <= radiusKm) {
        visited.add(candidate.incidentId);
        group.push(candidate);
      }
    }

    const avgLat =
      group.reduce((sum, item) => sum + (item.coordinates?.lat ?? 0), 0) / group.length;
    const avgLng =
      group.reduce((sum, item) => sum + (item.coordinates?.lng ?? 0), 0) / group.length;

    clusters.push({
      center: { lat: Number(avgLat.toFixed(5)), lng: Number(avgLng.toFixed(5)) },
      incidentIds: group.map((g) => g.incidentId),
      count: group.length,
    });
  }

  return clusters;
}

export interface GeoJSONFeature {
  type: 'Feature';
  geometry: {
    type: 'Point' | 'Polygon' | 'LineString';
    coordinates: unknown;
  } | null;
  properties: Record<string, unknown>;
}

export interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  metadata: {
    generatedAt: string;
    coordinatePolicy: string;
  };
  features: GeoJSONFeature[];
}

/**
 * Generates valid RFC 7946 GeoJSON for an incident and its overlays.
 * Never invents coordinates for detections or incidents lacking verified/supplied locations.
 */
export function incidentToGeoJSON(incident: Incident): GeoJSONFeatureCollection {
  const features: GeoJSONFeature[] = [];

  features.push({
    type: 'Feature',
    geometry: incident.coordinates
      ? {
          type: 'Point',
          coordinates: [incident.coordinates.lng, incident.coordinates.lat],
        }
      : null,
    properties: {
      featureKind: 'incident',
      incidentId: incident.incidentId,
      incidentName: incident.incidentName,
      disasterType: incident.disasterType,
      location: incident.location,
      geolocationStatus: incident.geolocationStatus,
      geolocationLabel: GEOLOCATION_LABELS[incident.geolocationStatus],
      damageCategory: incident.damageAssessment?.damageCategory ?? 'Unknown / insufficient evidence',
      priorityScore: incident.priorityAssessment?.score ?? null,
      priorityCategory: incident.priorityAssessment?.category ?? null,
      dataMode: incident.dataMode,
      regionId: incident.regionContext?.regionId ?? null,
      regionName: incident.regionContext?.regionName ?? null,
      districtName: incident.regionContext?.districtName ?? null,
      geofenceVerified: incident.regionContext?.geofenceVerified ?? null,
      gnssAccuracyMeters: incident.gnssAccuracyMeters ?? null,
      createdAt: incident.createdAt,
    },
  });

  for (const zone of incident.riskZones) {
    if (zone.polygon.length >= 3) {
      const ring = zone.polygon.map(([lat, lng]) => [lng, lat]);
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) {
        ring.push([first[0], first[1]]);
      }
      features.push({
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
        properties: {
          featureKind: 'risk_zone',
          zoneId: zone.id,
          name: zone.name,
          severity: zone.severity,
          areaSqKm: zone.areaSqKm,
          rationale: zone.rationale,
          isSimulated: zone.isSimulated,
        },
      });
    }
  }

  for (const det of incident.detections) {
    features.push({
      type: 'Feature',
      geometry: det.coordinates
        ? {
            type: 'Point',
            coordinates: [det.coordinates.lng, det.coordinates.lat],
          }
        : null,
      properties: {
        featureKind: 'detection',
        detectionId: det.detectionId,
        incidentId: incident.incidentId,
        objectClass: det.objectClass,
        confidence: det.confidence,
        boundingBox: det.boundingBox,
        geolocationStatus: det.geolocationStatus,
        geolocationLabel: det.geolocationLabel,
        sourceProvider: det.sourceProvider,
        timestamp: det.timestamp,
      },
    });
  }

  for (const facility of incident.nearbyFacilities) {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [facility.coordinates.lng, facility.coordinates.lat],
      },
      properties: {
        featureKind: 'facility',
        facilityId: facility.id,
        name: facility.name,
        facilityType: facility.type,
        distanceKm: facility.distanceKm ?? null,
        isSimulated: facility.isSimulated,
      },
    });
  }

  return {
    type: 'FeatureCollection',
    metadata: {
      generatedAt: new Date().toISOString(),
      coordinatePolicy:
        'Ungeolocated detections keep geometry=null and explicit geolocationStatus rather than invented coordinates.',
    },
    features,
  };
}

export function parseGeoJSONFeatureCollection(rawText: string): {
  valid: boolean;
  featuresCount: number;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText) as { type?: string; features?: unknown[] };
    if (parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
      return {
        valid: false,
        featuresCount: 0,
        error: 'GeoJSON must be a FeatureCollection with a features array.',
      };
    }
    return { valid: true, featuresCount: parsed.features.length };
  } catch (err) {
    return {
      valid: false,
      featuresCount: 0,
      error: err instanceof Error ? err.message : 'Invalid JSON payload',
    };
  }
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates RFC-4180 CSV for detections.
 * If coordinates are unknown, leaves latitude and longitude empty and labels geolocation status clearly.
 */
export function detectionsToCsv(
  incidentId: string,
  detections: Detection[]
): string {
  const headers = [
    'Object class',
    'Bounding box',
    'Confidence',
    'Latitude',
    'Longitude',
    'Timestamp',
    'Geolocation status',
    'Incident ID',
    'Source provider',
  ];

  const rows = detections.map((det) => {
    const bboxString = det.boundingBox
      ? `[${det.boundingBox.xMin},${det.boundingBox.yMin},${det.boundingBox.xMax},${det.boundingBox.yMax}]`
      : '';
    return [
      escapeCsvCell(det.objectClass),
      escapeCsvCell(bboxString),
      escapeCsvCell(det.confidence.toFixed(2)),
      escapeCsvCell(det.coordinates ? det.coordinates.lat : ''),
      escapeCsvCell(det.coordinates ? det.coordinates.lng : ''),
      escapeCsvCell(det.timestamp),
      escapeCsvCell(det.geolocationLabel),
      escapeCsvCell(incidentId),
      escapeCsvCell(det.sourceProvider),
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export interface CameraGeorefAssessment {
  canPerformAccurateGeoref: boolean;
  missingRequirements: string[];
  note: string;
}

/**
 * Evaluates whether supplied UAV/camera metadata is sufficient for photogrammetric projection.
 * Never claims pixel coordinates map to real-world coordinates without intrinsics, pose, and GNSS.
 */
export function assessCameraGeoreferencingCapability(params: {
  exifGps: (Coordinates & { altitudeMeters?: number }) | null | undefined;
  cameraPose: CameraPoseMetadata | null | undefined;
  width?: number;
  height?: number;
}): CameraGeorefAssessment {
  const missing: string[] = [];
  if (!params.exifGps) {
    missing.push('GNSS / GPS sensor coordinates');
  } else if (params.exifGps.altitudeMeters === undefined) {
    missing.push('Platform altitude above ground level (AGL)');
  }
  if (!params.cameraPose) {
    missing.push('Camera orientation (yaw, pitch, roll)');
    missing.push('Camera intrinsic parameters (focal length, sensor width)');
  } else {
    if (
      params.cameraPose.yawDeg === undefined ||
      params.cameraPose.pitchDeg === undefined ||
      params.cameraPose.rollDeg === undefined
    ) {
      missing.push('Full 3-axis camera pose (yaw, pitch, roll)');
    }
    if (
      params.cameraPose.focalLengthMm === undefined ||
      params.cameraPose.sensorWidthMm === undefined
    ) {
      missing.push('Camera intrinsic parameters (focal length & sensor dimensions)');
    }
  }
  if (!params.width || !params.height) {
    missing.push('Image pixel dimensions');
  }

  if (missing.length > 0) {
    return {
      canPerformAccurateGeoref: false,
      missingRequirements: missing,
      note: 'Accurate pixel-to-world georeferencing cannot be completed because required camera intrinsics, orientation, or GNSS parameters are missing.',
    };
  }

  return {
    canPerformAccurateGeoref: true,
    missingRequirements: [],
    note: 'Photogrammetric metadata present. Flat-earth ray intersection prototype available; terrain DEM recommended for rugged relief.',
  };
}

export interface GeorefEvaluationReport {
  sampleCount: number;
  meanErrorMeters: number | null;
  rmseMeters: number | null;
  maxErrorMeters: number | null;
  targetThresholdMeters: number;
  meetsTarget: boolean | null;
  summary: string;
}

export function evaluateGeoreferencingAccuracy(
  points: Array<{
    id: string;
    label: string;
    groundTruthLat: number;
    groundTruthLng: number;
    estimatedLat: number;
    estimatedLng: number;
  }>,
  targetThresholdMeters = 10
): { points: GeorefValidationPoint[]; report: GeorefEvaluationReport } {
  if (points.length === 0) {
    return {
      points: [],
      report: {
        sampleCount: 0,
        meanErrorMeters: null,
        rmseMeters: null,
        maxErrorMeters: null,
        targetThresholdMeters,
        meetsTarget: null,
        summary: 'No ground-truth validation points supplied. Accuracy cannot be evaluated.',
      },
    };
  }

  const evaluated: GeorefValidationPoint[] = points.map((pt) => {
    const errorMeters = calculateDistanceMeters(
      { lat: pt.groundTruthLat, lng: pt.groundTruthLng },
      { lat: pt.estimatedLat, lng: pt.estimatedLng }
    );
    return { ...pt, errorMeters };
  });

  const sum = evaluated.reduce((acc, p) => acc + p.errorMeters, 0);
  const sumSq = evaluated.reduce((acc, p) => acc + p.errorMeters * p.errorMeters, 0);
  const meanErrorMeters = Number((sum / evaluated.length).toFixed(2));
  const rmseMeters = Number(Math.sqrt(sumSq / evaluated.length).toFixed(2));
  const maxErrorMeters = Number(
    Math.max(...evaluated.map((p) => p.errorMeters)).toFixed(2)
  );
  const meetsTarget = meanErrorMeters <= targetThresholdMeters;

  return {
    points: evaluated,
    report: {
      sampleCount: evaluated.length,
      meanErrorMeters,
      rmseMeters,
      maxErrorMeters,
      targetThresholdMeters,
      meetsTarget,
      summary: meetsTarget
        ? `Evaluated mean positional error (${meanErrorMeters} m) is within the ${targetThresholdMeters} m evaluation target for this validation set.`
        : `Evaluated mean positional error (${meanErrorMeters} m) exceeds the ${targetThresholdMeters} m evaluation target.`,
    },
  };
}
