import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OPERATIONAL_REGION_ID,
  getOperationalRegion,
  listOperationalRegions,
} from '../src/config/regions.ts';
import {
  resolveDistrictForCoordinates,
  validateLocationInRegion,
} from '../src/utils/geofence.ts';

describe('Tamil Nadu Region Boundary & Geofencing Validation', () => {
  it('configures Tamil Nadu, India as the default operational region with real GeoJSON polygons', () => {
    const region = getOperationalRegion();
    expect(region.id).toBe(DEFAULT_OPERATIONAL_REGION_ID);
    expect(region.id).toBe('tamil-nadu');
    expect(region.restrictionEnabled).toBe(true);
    expect(region.boundaryGeoJson.features.length).toBeGreaterThan(0);
    expect(region.districtsGeoJson.features.length).toBeGreaterThanOrEqual(30);
    expect(listOperationalRegions().length).toBeGreaterThanOrEqual(1);
  });

  it('accepts incident locations inside Tamil Nadu and resolves their districts', () => {
    const insideCases = [
      { label: 'Chennai', coords: { lat: 13.0762, lng: 80.2648 }, expectedDistrict: 'Chennai' },
      { label: 'Coimbatore', coords: { lat: 11.0168, lng: 76.9558 }, expectedDistrict: 'Coimbatore' },
      { label: 'Madurai', coords: { lat: 9.9252, lng: 78.1198 }, expectedDistrict: 'Madurai' },
      { label: 'Kanniyakumari', coords: { lat: 8.0883, lng: 77.5385 }, expectedDistrict: 'Kanniyakumari' },
      { label: 'Ramanathapuram', coords: { lat: 9.2876, lng: 79.3129 }, expectedDistrict: 'Ramanathapuram' },
    ];

    for (const c of insideCases) {
      const result = validateLocationInRegion(c.coords);
      expect(result.allowed, `${c.label} should be inside Tamil Nadu`).toBe(true);
      expect(result.districtName).toBe(c.expectedDistrict);
      expect(resolveDistrictForCoordinates(c.coords)).toBe(c.expectedDistrict);
    }
  });

  it('rejects locations outside Tamil Nadu—including points inside a naive rectangular bounding box', () => {
    const outsideCases = [
      // Bengaluru falls inside TN's min/max lat-lng rectangle (8..13.5N, 76.2..80.3E)
      // so this explicitly proves we use the real state polygon, not a bounding box!
      { label: 'Bengaluru, Karnataka', coords: { lat: 12.9716, lng: 77.5946 } },
      { label: 'Kochi, Kerala', coords: { lat: 9.9312, lng: 76.2673 } },
      { label: 'Bay of Bengal Offshore', coords: { lat: 12.5, lng: 81.5 } },
      { label: 'Nellore, Andhra Pradesh', coords: { lat: 14.4426, lng: 79.9865 } },
      { label: 'Mumbai, Maharashtra', coords: { lat: 19.076, lng: 72.8777 } },
    ];

    for (const c of outsideCases) {
      const result = validateLocationInRegion(c.coords);
      expect(result.allowed, `${c.label} must be rejected`).toBe(false);
      expect(result.districtName).toBeNull();
      expect(result.message).toContain('outside the supported operational region');
      expect(result.message).toContain('Tamil Nadu');
    }
  });
});
