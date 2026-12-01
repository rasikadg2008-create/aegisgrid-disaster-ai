import { describe, expect, it } from 'vitest';
import {
  computePriorityAssessment,
  DEFAULT_PRIORITY_WEIGHTS,
  generateResourceRecommendations,
} from '../src/utils/priorityEngine.ts';
import { INITIAL_DEMO_RESOURCES } from '../src/services/demoData.ts';

describe('Priority scoring and resource recommendation engine', () => {
  it('produces higher priority scores for severe damage with people signals than low damage', () => {
    const severe = computePriorityAssessment({
      disasterType: 'earthquake',
      detections: [
        {
          detectionId: 'd1',
          objectClass: 'Stranded people on roof',
          boundingBox: null,
          confidence: 0.88,
          imageId: 'i1',
          timestamp: '2026-11-30T10:00:00Z',
          coordinates: null,
          geolocationStatus: 'unknown',
          geolocationLabel: 'Unknown',
          evidenceDescription: 'Visible civilians waving on roof.',
          sourceProvider: 'GeminiVisionProvider',
        },
      ],
      damageAssessment: {
        damageCategory: 'Severe',
        severity: 'critical',
        affectedInfrastructure: ['Apartment block'],
        evidence: ['Collapsed lower floors'],
        confidence: 0.9,
        limitations: [],
      },
      nearbyFacilities: [],
      roadSegments: [],
      weights: DEFAULT_PRIORITY_WEIGHTS,
    });

    const low = computePriorityAssessment({
      disasterType: 'flood',
      detections: [],
      damageAssessment: {
        damageCategory: 'No obvious damage',
        severity: 'low',
        affectedInfrastructure: [],
        evidence: ['Clear streets'],
        confidence: 0.85,
        limitations: [],
      },
      nearbyFacilities: [
        {
          id: 'h1',
          name: 'Hospital',
          type: 'hospital',
          coordinates: { lat: 13.08, lng: 80.26 },
          distanceKm: 1.2,
          isSimulated: true,
        },
      ],
      roadSegments: [
        {
          id: 'r1',
          name: 'Main Road',
          coordinates: [
            [13.08, 80.26],
            [13.09, 80.27],
          ],
          status: 'clear',
          note: 'Clear',
          isSimulated: true,
        },
      ],
    });

    expect(severe.score).toBeGreaterThan(low.score);
    expect(['Critical', 'High']).toContain(severe.category);
    expect(severe.reasons.length).toBeGreaterThan(0);
    expect(severe.uncertainty).toBeTruthy();
  });

  it('always requires human approval on all resource recommendations', () => {
    const priority = computePriorityAssessment({
      disasterType: 'flood',
      detections: [],
      damageAssessment: {
        damageCategory: 'Severe',
        severity: 'critical',
        affectedInfrastructure: ['Roadways'],
        evidence: ['Standing water across corridor'],
        confidence: 0.8,
        limitations: [],
      },
      nearbyFacilities: [],
      roadSegments: [],
    });

    const recs = generateResourceRecommendations({
      incidentName: 'Test Flood',
      location: 'Sector 4',
      disasterType: 'flood',
      priority,
      damage: {
        damageCategory: 'Severe',
        severity: 'critical',
        affectedInfrastructure: ['Roadways'],
        evidence: ['Standing water'],
        confidence: 0.8,
        limitations: [],
      },
      availableResources: INITIAL_DEMO_RESOURCES,
      roadSegments: [],
      nearbyFacilities: [],
    });

    expect(recs.length).toBeGreaterThan(0);
    expect(recs.some((r) => r.resourceType === 'Boat')).toBe(true);
    for (const r of recs) {
      expect(r.requiresHumanApproval).toBe(true);
      expect(r.humanReviewStatus).toBe('pending_review');
      expect(r.disclaimer).toContain('Human approval required');
    }
  });
});
