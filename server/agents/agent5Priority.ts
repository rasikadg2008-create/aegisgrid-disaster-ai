import type {
  AgentResult,
  DamageAssessment,
  Detection,
  DisasterType,
  GeoFacility,
  PriorityAssessment,
  PriorityWeights,
  RoadSegment,
} from '../../src/types/disaster.ts';
import {
  computePriorityAssessment,
  DEFAULT_PRIORITY_WEIGHTS,
} from '../../src/utils/priorityEngine.ts';

export async function runEmergencyPriorityAgent(params: {
  disasterType: DisasterType;
  detections: Detection[];
  damageAssessment: DamageAssessment;
  nearbyFacilities: GeoFacility[];
  roadSegments: RoadSegment[];
  weights?: PriorityWeights;
}): Promise<AgentResult<PriorityAssessment>> {
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();

  const assessment = computePriorityAssessment({
    disasterType: params.disasterType,
    detections: params.detections,
    damageAssessment: params.damageAssessment,
    nearbyFacilities: params.nearbyFacilities,
    roadSegments: params.roadSegments,
    weights: params.weights ?? DEFAULT_PRIORITY_WEIGHTS,
  });

  const endMs = Date.now();
  return {
    agentId: 'agent-5-priority',
    agentName: 'Emergency Priority Agent',
    roleDescription:
      'Computes transparent, weighted priority scores with supporting evidence and uncertainty.',
    status: 'completed',
    startTime,
    completionTime: new Date(endMs).toISOString(),
    durationMs: endMs - startMs,
    result: assessment,
    warnings: [],
    errors: [],
  };
}
