import type {
  AgentResult,
  Coordinates,
  GeoFacility,
  RoadSegment,
} from '../../src/types/disaster.ts';
import { sortFacilitiesByDistance } from '../../src/utils/geospatial.ts';

export interface AccessibilityOutput {
  nearestHospitalKm: number | null;
  nearestShelterKm: number | null;
  sortedFacilities: GeoFacility[];
  roadSegments: RoadSegment[];
  spatialFindings: string[];
  missingDataWarnings: string[];
}

export async function runAccessibilityAgent(params: {
  incidentCoordinates: Coordinates | null;
  nearbyFacilities: GeoFacility[];
  roadAccessNotes: string;
  appearsRoadDisrupted: boolean;
}): Promise<AgentResult<AccessibilityOutput>> {
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();
  const warnings: string[] = [];
  const missingDataWarnings: string[] = [];
  const spatialFindings: string[] = [];

  const sortedFacilities = sortFacilitiesByDistance(
    params.incidentCoordinates,
    params.nearbyFacilities
  );

  const hospitals = sortedFacilities.filter((f) => f.type === 'hospital');
  const shelters = sortedFacilities.filter((f) => f.type === 'shelter');
  const nearestHospitalKm = hospitals[0]?.distanceKm ?? null;
  const nearestShelterKm = shelters[0]?.distanceKm ?? null;

  if (!params.incidentCoordinates) {
    missingDataWarnings.push(
      'Incident coordinates unavailable — distance to hospitals and shelters cannot be calculated.'
    );
  } else {
    spatialFindings.push(
      `Nearest reference hospital marker (simulated overlay): ${nearestHospitalKm ?? 'N/A'} km geodesic distance.`
    );
  }

  // No live municipal road-closure feed is connected in this environment
  missingDataWarnings.push(
    'Live municipal road-network & traffic closure dataset not connected; route passability relies only on visual imagery cues.'
  );

  if (params.appearsRoadDisrupted) {
    spatialFindings.push(
      `Visual imagery suggests potential roadway obstruction: ${params.roadAccessNotes}`
    );
  } else {
    spatialFindings.push(
      `No conclusive visual road blockage observed in supplied frame(s): ${params.roadAccessNotes}`
    );
  }

  warnings.push(...missingDataWarnings);

  const endMs = Date.now();
  return {
    agentId: 'agent-4-accessibility',
    agentName: 'Accessibility & Spatial Analysis Agent',
    roleDescription:
      'Evaluates facility distances, visual roadway constraints, and missing GIS road-network data.',
    status: warnings.length > 0 ? 'warning' : 'completed',
    startTime,
    completionTime: new Date(endMs).toISOString(),
    durationMs: endMs - startMs,
    result: {
      nearestHospitalKm,
      nearestShelterKm,
      sortedFacilities,
      roadSegments: [],
      spatialFindings,
      missingDataWarnings,
    },
    warnings,
    errors: [],
  };
}
