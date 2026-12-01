import { describe, expect, it } from 'vitest';
import {
  assessCameraGeoreferencingCapability,
  calculateDistanceKm,
  calculateDistanceMeters,
  calculatePolygonAreaSqKm,
  detectionsToCsv,
  evaluateGeoreferencingAccuracy,
  incidentToGeoJSON,
  isPointInPolygon,
  parseGeoJSONFeatureCollection,
  validateCoordinates,
} from '../src/utils/geospatial.ts';
import { INITIAL_DEMO_INCIDENTS } from '../src/services/demoData.ts';

describe('Geospatial utilities', () => {
  it('validates coordinates accurately and rejects out-of-range values', () => {
    expect(validateCoordinates(13.0762, 80.2648)).toEqual({
      valid: true,
      coordinates: { lat: 13.0762, lng: 80.2648 },
    });
    expect(validateCoordinates(95, 80).valid).toBe(false);
    expect(validateCoordinates(13, 190).valid).toBe(false);
    expect(validateCoordinates('abc', 80).valid).toBe(false);
    expect(validateCoordinates('', '').valid).toBe(false);
  });

  it('computes geodesic distances in km and metres using Turf.js', () => {
    const a = { lat: 13.0762, lng: 80.2648 };
    const b = { lat: 13.0852, lng: 80.2648 };
    const km = calculateDistanceKm(a, b);
    const meters = calculateDistanceMeters(a, b);
    expect(km).toBeGreaterThan(0.95);
    expect(km).toBeLessThan(1.05);
    expect(meters).toBeGreaterThan(950);
    expect(meters).toBeLessThan(1050);
  });

  it('evaluates point-in-polygon and polygon area in sq km', () => {
    const square: Array<[number, number]> = [
      [13.08, 80.26],
      [13.08, 80.27],
      [13.07, 80.27],
      [13.07, 80.26],
    ];
    expect(isPointInPolygon({ lat: 13.075, lng: 80.265 }, square)).toBe(true);
    expect(isPointInPolygon({ lat: 13.09, lng: 80.265 }, square)).toBe(false);
    const area = calculatePolygonAreaSqKm(square);
    expect(area).toBeGreaterThan(1.0);
    expect(area).toBeLessThan(1.5);
  });

  it('generates valid GeoJSON without fabricating unknown detection coordinates', () => {
    const demo = INITIAL_DEMO_INCIDENTS[0];
    const geojson = incidentToGeoJSON(demo);
    const serialized = JSON.stringify(geojson);
    const parsed = parseGeoJSONFeatureCollection(serialized);
    expect(parsed.valid).toBe(true);
    expect(parsed.featuresCount).toBeGreaterThan(3);

    const detFeatures = geojson.features.filter(
      (f) => f.properties.featureKind === 'detection'
    );
    expect(detFeatures.length).toBe(demo.detections.length);
    for (const df of detFeatures) {
      expect(df.geometry).toBeNull();
      expect(df.properties.geolocationLabel).toContain('Geolocation unavailable');
    }
  });

  it('exports CSV leaving unknown lat/lng empty', () => {
    const demo = INITIAL_DEMO_INCIDENTS[0];
    const csv = detectionsToCsv(demo.incidentId, demo.detections);
    const lines = csv.split('\n');
    expect(lines[0]).toContain('Object class,Bounding box,Confidence,Latitude,Longitude');
    expect(lines.length).toBe(demo.detections.length + 1);
    // Latitude & Longitude cells must be empty when detection coordinates are null
    expect(lines[1]).toContain(',,');
  });

  it('flags missing camera pose/intrinsics and evaluates positional error against 10m target', () => {
    const check = assessCameraGeoreferencingCapability({
      exifGps: { lat: 13.07, lng: 80.26 },
      cameraPose: null,
      width: 1280,
      height: 720,
    });
    expect(check.canPerformAccurateGeoref).toBe(false);
    expect(check.missingRequirements.length).toBeGreaterThan(1);

    const evalPass = evaluateGeoreferencingAccuracy(
      [
        {
          id: 'p1',
          label: 'GCP 1',
          groundTruthLat: 13.0791,
          groundTruthLng: 80.2624,
          estimatedLat: 13.07913,
          estimatedLng: 80.26242,
        },
      ],
      10
    );
    expect(evalPass.report.meetsTarget).toBe(true);
    expect(evalPass.report.meanErrorMeters).toBeLessThan(10);
  });
});
