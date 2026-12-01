import type {
  AgentResult,
  Coordinates,
  DisasterType,
  Incident,
  MediaAttachment,
  PriorityWeights,
  ResourceItem,
} from '../../src/types/disaster.ts';
import { INITIAL_DEMO_RESOURCES } from '../../src/services/demoData.ts';
import { sanitizeFilename } from '../middleware/security.ts';
import { GeminiVisionProvider, type VisionProvider } from '../vision/visionProvider.ts';
import { runImageIntelligenceAgent } from './agent1ImageIntel.ts';
import { runDamageAssessmentAgent } from './agent2DamageAssess.ts';
import { runGeospatialIntelligenceAgent } from './agent3Geospatial.ts';
import { runAccessibilityAgent } from './agent4Accessibility.ts';
import { runEmergencyPriorityAgent } from './agent5Priority.ts';
import { runResponsePlanningAgent } from './agent6ResponsePlan.ts';

export interface OrchestratorInput {
  incidentName: string;
  disasterType: DisasterType;
  location: string;
  description: string;
  coordinates: Coordinates | null;
  hasExplicitGpsMetadata: boolean;
  sourceType: 'satellite' | 'drone_uav' | 'ground_photo' | 'video_frame';
  captureTimestamp?: string;
  regionId?: string;
  gnssAccuracyMeters?: number | null;
  gnssSourceDisclosure?: string | null;
  priorityWeights?: PriorityWeights;
  images: Array<{
    imageId: string;
    fileName: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    base64Data: string;
    width?: number;
    height?: number;
  }>;
  availableResources?: ResourceItem[];
  visionProvider?: VisionProvider;
}

/**
 * Structured 6-agent disaster assessment orchestrator.
 * Runs agents sequentially with explicit state tracking, error isolation, and combined output validation.
 */
export async function orchestrateDisasterAssessment(
  input: OrchestratorInput
): Promise<Incident> {
  const visionProvider = input.visionProvider ?? new GeminiVisionProvider();
  const createdAt = new Date().toISOString();
  const captureTimestamp = input.captureTimestamp || createdAt;
  const incidentId = `INC-LIVE-${Date.now()}`;

  const agentResults: AgentResult<unknown>[] = [];

  // Step 1: Image Intelligence Agent (calls VisionProvider)
  const agent1 = await runImageIntelligenceAgent({
    visionProvider,
    disasterType: input.disasterType,
    location: input.location,
    description: input.description,
    images: input.images,
    captureTimestamp,
  });
  agentResults.push(agent1);

  if (agent1.status === 'failed' || !agent1.result) {
    throw new Error(
      agent1.errors[0] || 'Image Intelligence Agent failed to analyze imagery.'
    );
  }

  // Step 2: Damage Assessment Agent
  const agent2 = await runDamageAssessmentAgent({
    visualFinding: agent1.result.visualFinding,
  });
  agentResults.push(agent2);

  if (!agent2.result) {
    throw new Error('Damage Assessment Agent produced no output.');
  }

  // Step 3: Geospatial Intelligence Agent
  const agent3 = await runGeospatialIntelligenceAgent({
    suppliedCoordinates: input.coordinates,
    hasExplicitGpsMetadata: input.hasExplicitGpsMetadata,
    rawDetections: agent1.result.rawDetections,
    severity: agent2.result.severity,
    regionId: input.regionId,
  });
  agentResults.push(agent3);

  const geoData = agent3.result ?? {
    incidentCoordinates: input.coordinates,
    geolocationStatus: 'unknown' as const,
    geolocationNote: 'Geolocation unavailable',
    geolocatedDetections: [],
    riskZones: [],
    nearbyFacilities: [],
    regionContext: undefined,
  };

  // Step 4: Accessibility & Spatial Analysis Agent
  const agent4 = await runAccessibilityAgent({
    incidentCoordinates: geoData.incidentCoordinates,
    nearbyFacilities: geoData.nearbyFacilities,
    roadAccessNotes: agent1.result.visualFinding.roadAccessNotes,
    appearsRoadDisrupted: agent1.result.visualFinding.appearsRoadDisrupted,
  });
  agentResults.push(agent4);

  const accessData = agent4.result ?? {
    nearestHospitalKm: null,
    nearestShelterKm: null,
    sortedFacilities: geoData.nearbyFacilities,
    roadSegments: [],
    spatialFindings: [],
    missingDataWarnings: [],
  };

  // Step 5: Emergency Priority Agent
  const agent5 = await runEmergencyPriorityAgent({
    disasterType: input.disasterType,
    detections: geoData.geolocatedDetections,
    damageAssessment: agent2.result,
    nearbyFacilities: accessData.sortedFacilities,
    roadSegments: accessData.roadSegments,
    weights: input.priorityWeights,
  });
  agentResults.push(agent5);

  if (!agent5.result) {
    throw new Error('Emergency Priority Agent failed to calculate score.');
  }

  // Step 6: Response Planning Agent
  const agent6 = await runResponsePlanningAgent({
    incidentName: input.incidentName,
    location: input.location,
    disasterType: input.disasterType,
    priority: agent5.result,
    damage: agent2.result,
    availableResources: input.availableResources ?? INITIAL_DEMO_RESOURCES,
    roadSegments: accessData.roadSegments,
    nearbyFacilities: accessData.sortedFacilities,
  });
  agentResults.push(agent6);

  const media: MediaAttachment[] = input.images.map((img) => ({
    imageId: img.imageId,
    fileName: sanitizeFilename(img.fileName),
    mimeType: img.mimeType,
    sourceType: input.sourceType,
    previewUrl: `data:${img.mimeType};base64,${img.base64Data}`,
    width: img.width,
    height: img.height,
    captureTimestamp,
    uploadTimestamp: createdAt,
    exifGps: input.hasExplicitGpsMetadata && input.coordinates ? input.coordinates : null,
    cameraPose: null,
  }));

  const limitations = Array.from(
    new Set([
      visionProvider.displayLabel,
      ...agent2.result.limitations,
      ...agent3.warnings,
      ...agent4.warnings,
    ])
  );

  return {
    incidentId,
    incidentName: input.incidentName,
    disasterType: input.disasterType,
    description: input.description,
    location: input.location,
    coordinates: geoData.incidentCoordinates,
    geolocationStatus: geoData.geolocationStatus,
    createdAt,
    analyzedAt: new Date().toISOString(),
    status: 'assessed',
    dataMode: 'live_ai',
    visionModelLabel: visionProvider.displayLabel,
    media,
    detections: geoData.geolocatedDetections,
    damageAssessment: agent2.result,
    priorityAssessment: agent5.result,
    resourceRecommendations: agent6.result?.recommendations ?? [],
    agentResults,
    riskZones: geoData.riskZones,
    nearbyFacilities: accessData.sortedFacilities,
    roadSegments: accessData.roadSegments,
    temporalComparison: null,
    regionContext: geoData.regionContext,
    gnssAccuracyMeters: input.gnssAccuracyMeters ?? null,
    gnssSourceDisclosure: input.gnssSourceDisclosure ?? null,
    limitations,
  };
}
