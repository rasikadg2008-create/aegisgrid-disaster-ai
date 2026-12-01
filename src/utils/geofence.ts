import * as turf from '@turf/turf';
import {
  DEFAULT_OPERATIONAL_REGION_ID,
  getOperationalRegion,
  type OperationalRegionConfig,
} from '../config/regions.ts';
import type { Coordinates } from '../types/disaster.ts';

export interface GeofenceValidationResult {
  allowed: boolean;
  regionId: string;
  regionName: string;
  districtName: string | null;
  coordinates: Coordinates;
  insideStateBoundary: boolean;
  insideDistrictBoundary: boolean;
  message: string;
}

/**
 * Resolves the district polygon containing the coordinates inside the configured region.
 * Uses Turf.js point-in-polygon against real district GeoJSON polygons (never rectangular bounds).
 */
export function resolveDistrictForCoordinates(
  coordinates: Coordinates,
  regionId: string = DEFAULT_OPERATIONAL_REGION_ID
): string | null {
  const region = getOperationalRegion(regionId);
  const pt = turf.point([coordinates.lng, coordinates.lat]);

  for (const feature of region.districtsGeoJson.features) {
    if (turf.booleanPointInPolygon(pt, feature)) {
      return feature.properties.districtName;
    }
  }
  return null;
}

/**
 * Validates whether a coordinate pair falls inside the configured operational region boundary.
 * Uses Turf.js booleanPointInPolygon against the region's actual MultiPolygon and district GeoJSON.
 */
export function validateLocationInRegion(
  coordinates: Coordinates,
  regionId: string = DEFAULT_OPERATIONAL_REGION_ID
): GeofenceValidationResult {
  const region: OperationalRegionConfig = getOperationalRegion(regionId);
  const pt = turf.point([coordinates.lng, coordinates.lat]);

  const insideStateBoundary = region.boundaryGeoJson.features.some((feature) =>
    turf.booleanPointInPolygon(pt, feature)
  );

  const districtName = resolveDistrictForCoordinates(coordinates, region.id);
  const insideDistrictBoundary = districtName !== null;

  // Allow if inside the authoritative state MultiPolygon or any constituent district polygon
  // (handles minor coastline/island generalization differences cleanly without rectangular fallbacks).
  const isInside = insideStateBoundary || insideDistrictBoundary;
  const allowed = !region.restrictionEnabled || isInside;

  const coordLabel = `${coordinates.lat.toFixed(5)}, ${coordinates.lng.toFixed(5)}`;

  if (!allowed) {
    return {
      allowed: false,
      regionId: region.id,
      regionName: region.name,
      districtName: null,
      coordinates,
      insideStateBoundary,
      insideDistrictBoundary,
      message: `Selected location (${coordLabel}) is outside the supported operational region (${region.name}). Incident submission and disaster analysis are currently restricted to ${region.name}.`,
    };
  }

  return {
    allowed: true,
    regionId: region.id,
    regionName: region.name,
    districtName,
    coordinates,
    insideStateBoundary,
    insideDistrictBoundary,
    message: districtName
      ? `Verified inside ${region.name} (${districtName} district).`
      : `Verified inside ${region.name} boundary.`,
  };
}
