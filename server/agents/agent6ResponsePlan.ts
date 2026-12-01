import type {
  AgentResult,
  DamageAssessment,
  DisasterType,
  GeoFacility,
  PriorityAssessment,
  ResourceItem,
  ResourceRecommendation,
  RoadSegment,
} from '../../src/types/disaster.ts';
import { generateResourceRecommendations } from '../../src/utils/priorityEngine.ts';

export interface ResponsePlanningOutput {
  recommendations: ResourceRecommendation[];
  humanApprovalNotice: string;
}

export async function runResponsePlanningAgent(params: {
  incidentName: string;
  location: string;
  disasterType: DisasterType;
  priority: PriorityAssessment;
  damage: DamageAssessment;
  availableResources: ResourceItem[];
  roadSegments: RoadSegment[];
  nearbyFacilities: GeoFacility[];
}): Promise<AgentResult<ResponsePlanningOutput>> {
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();

  const recommendations = generateResourceRecommendations(params);
  const humanApprovalNotice =
    'Decision-support proposals only. Human approval required before deployment.';

  const endMs = Date.now();
  return {
    agentId: 'agent-6-response',
    agentName: 'Response Planning Agent',
    roleDescription:
      'Recommends emergency response staging options subject to mandatory human approval.',
    status: 'completed',
    startTime,
    completionTime: new Date(endMs).toISOString(),
    durationMs: endMs - startMs,
    result: {
      recommendations,
      humanApprovalNotice,
    },
    warnings: [humanApprovalNotice],
    errors: [],
  };
}
