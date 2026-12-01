export type DisasterType =
  | 'flood'
  | 'earthquake'
  | 'cyclone'
  | 'wildfire'
  | 'landslide'
  | 'industrial'
  | 'other';

export type DamageCategory =
  | 'No obvious damage'
  | 'Low'
  | 'Moderate'
  | 'Severe'
  | 'Unknown / insufficient evidence';

export type SeverityLevel = 'critical' | 'high' | 'moderate' | 'low' | 'unknown';

export type GeolocationStatus =
  | 'verified_gps'
  | 'approximate_incident'
  | 'inferred_user_input'
  | 'unknown';

export type PriorityCategory =
  | 'Critical'
  | 'High'
  | 'Moderate'
  | 'Low'
  | 'Monitoring';

export interface BoundingBox {
  /** Normalized 0..1000 coordinates relative to image dimensions */
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface Detection {
  detectionId: string;
  objectClass: string;
  boundingBox: BoundingBox | null;
  confidence: number;
  imageId: string;
  timestamp: string;
  coordinates: Coordinates | null;
  geolocationStatus: GeolocationStatus;
  geolocationLabel: string;
  evidenceDescription: string;
  sourceProvider:
    | 'GeminiVisionProvider'
    | 'FutureObjectDetectionProvider'
    | 'SimulatedDemo';
}

export interface DamageAssessment {
  damageCategory: DamageCategory;
  severity: SeverityLevel;
  affectedInfrastructure: string[];
  evidence: string[];
  confidence: number;
  limitations: string[];
}

export type AgentStatus =
  | 'idle'
  | 'running'
  | 'completed'
  | 'warning'
  | 'failed'
  | 'skipped';

export interface AgentResult<T = unknown> {
  agentId: string;
  agentName: string;
  roleDescription: string;
  status: AgentStatus;
  startTime: string;
  completionTime: string | null;
  durationMs: number | null;
  result: T | null;
  warnings: string[];
  errors: string[];
}

export interface PriorityWeights {
  peopleInDangerWeight: number;
  infrastructureDamageWeight: number;
  hazardImpactWeight: number;
  facilityProximityWeight: number;
  accessibilityWeight: number;
}

export interface PriorityAssessment {
  score: number;
  category: PriorityCategory;
  reasons: string[];
  uncertainty: string;
  supportingEvidence: string[];
  weightsUsed: PriorityWeights;
}

export type ResourceType =
  | 'Rescue team'
  | 'Medical team'
  | 'Ambulance'
  | 'Rescue vehicle'
  | 'Boat'
  | 'Food supply'
  | 'Drinking water'
  | 'Medical kit'
  | 'Temporary shelter';

export interface ResourceItem {
  resourceId: string;
  name: string;
  resourceType: ResourceType;
  quantityTotal: number;
  quantityAvailable: number;
  unit: string;
  locationName: string;
  coordinates: Coordinates | null;
  status: 'available' | 'staged' | 'deployed';
  linkedIncidentId: string | null;
  isSimulated: boolean;
}

export interface ResourceRecommendation {
  recommendationId: string;
  resourceType: ResourceType;
  quantitySuggestion: number;
  unit: string;
  recommendedAction: string;
  destination: string;
  rationale: string;
  priority: PriorityCategory;
  confidence: number;
  requiresHumanApproval: true;
  humanReviewStatus: 'pending_review' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  disclaimer: string;
}

export interface GeoFacility {
  id: string;
  name: string;
  type: 'hospital' | 'shelter' | 'fire_station' | 'command_post' | 'bridge';
  coordinates: Coordinates;
  capacity?: string;
  distanceKm?: number;
  isSimulated: boolean;
}

export interface RoadSegment {
  id: string;
  name: string;
  coordinates: Array<[number, number]>;
  status: 'clear' | 'congested' | 'unverified' | 'reported_disrupted';
  note: string;
  isSimulated: boolean;
}

export interface RiskZone {
  id: string;
  name: string;
  severity: 'critical' | 'high' | 'moderate' | 'monitoring';
  polygon: Array<[number, number]>;
  areaSqKm: number;
  rationale: string;
  isSimulated: boolean;
}

export interface CameraPoseMetadata {
  yawDeg?: number;
  pitchDeg?: number;
  rollDeg?: number;
  focalLengthMm?: number;
  sensorWidthMm?: number;
}

export interface MediaAttachment {
  imageId: string;
  fileName: string;
  mimeType: string;
  sourceType: 'satellite' | 'drone_uav' | 'ground_photo' | 'video_frame';
  previewUrl: string;
  width?: number;
  height?: number;
  captureTimestamp?: string;
  uploadTimestamp: string;
  exifGps?: (Coordinates & { altitudeMeters?: number }) | null;
  cameraPose?: CameraPoseMetadata | null;
}

export interface TemporalComparisonResult {
  imageAId: string;
  imageBId: string;
  imageATimestamp: string;
  imageBTimestamp: string;
  visibleChanges: string[];
  unchangedFeatures: string[];
  limitations: string[];
  confidence: number;
  dataSourceMode: 'live_ai' | 'demo_simulated';
}

export interface Incident {
  incidentId: string;
  incidentName: string;
  disasterType: DisasterType;
  description: string;
  location: string;
  coordinates: Coordinates | null;
  geolocationStatus: GeolocationStatus;
  createdAt: string;
  analyzedAt: string | null;
  status: 'draft' | 'analyzing' | 'assessed' | 'error';
  dataMode: 'demo_simulated' | 'live_ai';
  visionModelLabel: string;
  media: MediaAttachment[];
  detections: Detection[];
  damageAssessment: DamageAssessment | null;
  priorityAssessment: PriorityAssessment | null;
  resourceRecommendations: ResourceRecommendation[];
  agentResults: AgentResult[];
  riskZones: RiskZone[];
  nearbyFacilities: GeoFacility[];
  roadSegments: RoadSegment[];
  temporalComparison: TemporalComparisonResult | null;
  regionContext?: {
    regionId: string;
    regionName: string;
    districtName: string | null;
    geofenceVerified: boolean;
  };
  gnssAccuracyMeters?: number | null;
  gnssSourceDisclosure?: string | null;
  limitations: string[];
}

export interface IntegrationProviderStatus {
  id: string;
  name: string;
  category:
    | 'ai'
    | 'mapping'
    | 'geocoding'
    | 'routing'
    | 'gnss'
    | 'vision'
    | 'earth_observation';
  status: 'connected' | 'degraded' | 'unavailable' | 'stub';
  kind: 'real' | 'simulated' | 'unavailable';
  apiConfigured: boolean;
  dataAvailability: string;
  lastSuccessfulRequest: string | null;
  errorState: string | null;
  description: string;
}

export interface GeorefValidationPoint {
  id: string;
  label: string;
  groundTruthLat: number;
  groundTruthLng: number;
  estimatedLat: number;
  estimatedLng: number;
  errorMeters: number;
}

export type AppPageId =
  | 'command-center'
  | 'analysis'
  | 'map'
  | 'agents'
  | 'resources'
  | 'georef'
  | 'reports'
  | 'integrations';
