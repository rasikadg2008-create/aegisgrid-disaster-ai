import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import {
  TAMIL_NADU_DISTRICTS_GEOJSON,
  type DistrictBoundaryProps,
} from '../data/tamilNaduDistricts.ts';
import {
  TAMIL_NADU_STATE_BOUNDARY,
  type OperationalBoundaryProps,
} from '../data/tamilNaduStateBoundary.ts';
import type { Coordinates } from '../types/disaster.ts';

export interface OperationalRegionConfig {
  id: string;
  name: string;
  shortName: string;
  country: string;
  defaultCenter: Coordinates;
  defaultZoom: number;
  restrictionEnabled: boolean;
  boundaryGeoJson: FeatureCollection<Polygon | MultiPolygon, OperationalBoundaryProps>;
  districtsGeoJson: FeatureCollection<Polygon | MultiPolygon, DistrictBoundaryProps>;
  boundaryAttribution: string;
  districtsAttribution: string;
  notes: string[];
  referenceLocations: Array<{
    name: string;
    district: string;
    coordinates: Coordinates;
  }>;
}

export const DEFAULT_OPERATIONAL_REGION_ID = 'tamil-nadu';

/**
 * Configurable operational region registry.
 * Additional states/regions can be registered here with their GeoJSON boundaries
 * without changing geofencing or API validation logic.
 */
export const OPERATIONAL_REGIONS: Record<string, OperationalRegionConfig> = {
  'tamil-nadu': {
    id: 'tamil-nadu',
    name: 'Tamil Nadu, India',
    shortName: 'Tamil Nadu',
    country: 'India',
    defaultCenter: { lat: 11.1271, lng: 78.6569 },
    defaultZoom: 7,
    restrictionEnabled: true,
    boundaryGeoJson: TAMIL_NADU_STATE_BOUNDARY,
    districtsGeoJson: TAMIL_NADU_DISTRICTS_GEOJSON,
    boundaryAttribution: 'OpenStreetMap Nominatim (admin_level=4, © OpenStreetMap contributors)',
    districtsAttribution:
      'Open-source Census/DataMeet-derived Tamil Nadu 32-district GeoJSON dataset',
    notes: [
      'Boundary validation uses Turf.js point-in-polygon against the state MultiPolygon and district polygons (not a rectangular bounding box).',
      'District overlay uses an open-source 32-district baseline; recently bifurcated districts remain grouped under parent administrative polygons.',
    ],
    referenceLocations: [
      { name: 'Chennai Coastal Basin', district: 'Chennai', coordinates: { lat: 13.0762, lng: 80.2648 } },
      { name: 'Cuddalore Port Sector', district: 'Cuddalore', coordinates: { lat: 11.748, lng: 79.7714 } },
      { name: 'Nagapattinam Delta Coast', district: 'Nagapattinam', coordinates: { lat: 10.7672, lng: 79.8449 } },
      { name: 'Coimbatore Urban Corridor', district: 'Coimbatore', coordinates: { lat: 11.0168, lng: 76.9558 } },
      { name: 'Madurai Vaigai Basin', district: 'Madurai', coordinates: { lat: 9.9252, lng: 78.1198 } },
      { name: 'The Nilgiris Slope Zone', district: 'The Nilgiris', coordinates: { lat: 11.4102, lng: 76.695 } },
      { name: 'Thoothukudi Harbor', district: 'Thoothukudi', coordinates: { lat: 8.7642, lng: 78.1348 } },
      { name: 'Kanniyakumari Southern Tip', district: 'Kanniyakumari', coordinates: { lat: 8.0883, lng: 77.5385 } },
    ],
  },
};

export function getOperationalRegion(
  regionId: string = DEFAULT_OPERATIONAL_REGION_ID
): OperationalRegionConfig {
  return (
    OPERATIONAL_REGIONS[regionId] ??
    OPERATIONAL_REGIONS[DEFAULT_OPERATIONAL_REGION_ID]
  );
}

export function listOperationalRegions(): OperationalRegionConfig[] {
  return Object.values(OPERATIONAL_REGIONS);
}
