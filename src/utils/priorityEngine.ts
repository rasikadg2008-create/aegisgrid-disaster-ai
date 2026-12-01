import type {
  DamageAssessment,
  Detection,
  DisasterType,
  GeoFacility,
  PriorityAssessment,
  PriorityCategory,
  PriorityWeights,
  ResourceItem,
  ResourceRecommendation,
  ResourceType,
  RoadSegment,
} from '../types/disaster.ts';

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeights = {
  peopleInDangerWeight: 30,
  infrastructureDamageWeight: 25,
  hazardImpactWeight: 20,
  facilityProximityWeight: 10,
  accessibilityWeight: 15,
};

export interface PriorityInput {
  disasterType: DisasterType;
  detections: Detection[];
  damageAssessment: DamageAssessment;
  nearbyFacilities: GeoFacility[];
  roadSegments: RoadSegment[];
  weights?: PriorityWeights;
}

export function computePriorityAssessment(input: PriorityInput): PriorityAssessment {
  const w = input.weights ?? DEFAULT_PRIORITY_WEIGHTS;
  const weightSum =
    w.peopleInDangerWeight +
    w.infrastructureDamageWeight +
    w.hazardImpactWeight +
    w.facilityProximityWeight +
    w.accessibilityWeight;

  const norm = weightSum > 0 ? weightSum : 100;

  // 1. People in danger factor (0..1)
  const peopleSignals = input.detections.filter((d) =>
    /person|people|crowd|stranded|civilian|pedestrian/i.test(d.objectClass)
  );
  const peopleFactor =
    peopleSignals.length > 0
      ? Math.min(1, 0.55 + peopleSignals.length * 0.15)
      : input.damageAssessment.damageCategory === 'Severe'
        ? 0.45
        : 0.15;

  // 2. Infrastructure damage factor (0..1)
  const damageMap: Record<DamageAssessment['damageCategory'], number> = {
    Severe: 0.95,
    Moderate: 0.65,
    Low: 0.3,
    'No obvious damage': 0.05,
    'Unknown / insufficient evidence': 0.4,
  };
  const infraFactor = damageMap[input.damageAssessment.damageCategory];

  // 3. Hazard impact factor (0..1)
  const hazardDetections = input.detections.filter((d) =>
    /flood|water|fire|smoke|collapse|rubble|debris|landslide|blocked/i.test(
      `${d.objectClass} ${d.evidenceDescription}`
    )
  );
  const hazardFactor = Math.min(
    1,
    0.2 + hazardDetections.length * 0.2 + (input.damageAssessment.severity === 'critical' ? 0.3 : 0)
  );

  // 4. Critical facility proximity factor (0..1) — higher score when hospital/shelter is far or lacking
  const hospitals = input.nearbyFacilities.filter((f) => f.type === 'hospital');
  const nearestHospitalKm =
    hospitals.length > 0
      ? Math.min(...hospitals.map((h) => h.distanceKm ?? 10))
      : 20;
  const facilityFactor = Math.min(1, nearestHospitalKm / 15);

  // 5. Accessibility / road disruption factor (0..1)
  const disruptedRoads = input.roadSegments.filter(
    (r) => r.status === 'reported_disrupted' || r.status === 'congested'
  );
  const accessFactor =
    input.roadSegments.length === 0
      ? 0.5 // Unknown road network adds operational uncertainty
      : Math.min(1, 0.2 + (disruptedRoads.length / input.roadSegments.length) * 0.8);

  const rawWeighted =
    (peopleFactor * w.peopleInDangerWeight +
      infraFactor * w.infrastructureDamageWeight +
      hazardFactor * w.hazardImpactWeight +
      facilityFactor * w.facilityProximityWeight +
      accessFactor * w.accessibilityWeight) /
    norm;

  const score = Math.round(Math.max(0, Math.min(100, rawWeighted * 100)));

  let category: PriorityCategory = 'Monitoring';
  if (score >= 80) category = 'Critical';
  else if (score >= 60) category = 'High';
  else if (score >= 40) category = 'Moderate';
  else if (score >= 20) category = 'Low';

  const reasons: string[] = [
    `Damage assessment categorized as "${input.damageAssessment.damageCategory}" (weighted contribution ${(infraFactor * w.infrastructureDamageWeight).toFixed(1)} pts).`,
    peopleSignals.length > 0
      ? `${peopleSignals.length} visual signal(s) suggesting potential people or stranded occupants in area.`
      : 'No direct visual confirmation of stranded individuals; scored conservatively from structural severity.',
    input.roadSegments.length === 0
      ? 'Road network dataset unavailable; accessibility risk treated as moderate uncertainty.'
      : `${disruptedRoads.length} of ${input.roadSegments.length} mapped road segment(s) show congestion or reported disruption.`,
  ];

  const supportingEvidence: string[] = [
    ...input.damageAssessment.evidence.slice(0, 3),
    ...input.detections.slice(0, 3).map((d) => `${d.objectClass} (${Math.round(d.confidence * 100)}% visual confidence)`),
  ];

  const confidencePercent = Math.round(input.damageAssessment.confidence * 100);
  const uncertainty =
    confidencePercent < 60
      ? `Moderate-to-high uncertainty (${confidencePercent}% assessment confidence). Aerial occlusion or missing ground telemetry limits certainty.`
      : `Assessment confidence ${confidencePercent}%. All scores represent decision-support estimates pending field verification.`;

  return {
    score,
    category,
    reasons,
    uncertainty,
    supportingEvidence,
    weightsUsed: w,
  };
}

export function generateResourceRecommendations(params: {
  incidentName: string;
  location: string;
  disasterType: DisasterType;
  priority: PriorityAssessment;
  damage: DamageAssessment;
  availableResources: ResourceItem[];
  roadSegments: RoadSegment[];
  nearbyFacilities: GeoFacility[];
}): ResourceRecommendation[] {
  const recs: ResourceRecommendation[] = [];
  const { priority, damage, disasterType, location, availableResources } = params;

  const findAvailable = (type: ResourceType) =>
    availableResources
      .filter((r) => r.resourceType === type && r.quantityAvailable > 0)
      .reduce((acc, r) => acc + r.quantityAvailable, 0);

  const disruptedAccess = params.roadSegments.some(
    (r) => r.status === 'reported_disrupted'
  );
  const nearestShelter = params.nearbyFacilities.find((f) => f.type === 'shelter');
  const nearestHospital = params.nearbyFacilities.find((f) => f.type === 'hospital');

  const addRec = (
    resourceType: ResourceType,
    quantitySuggestion: number,
    unit: string,
    recommendedAction: string,
    destination: string,
    rationale: string,
    confidence: number
  ) => {
    const avail = findAvailable(resourceType);
    const adjustedQty = avail > 0 ? Math.min(quantitySuggestion, avail) : quantitySuggestion;
    const stockNote =
      avail === 0
        ? ' Note: Current local inventory shows 0 available units; mutual-aid staging required.'
        : ` (${avail} ${unit} currently available in inventory).`;

    recs.push({
      recommendationId: `rec-${recs.length + 1}-${resourceType.toLowerCase().replace(/\s+/g, '-')}`,
      resourceType,
      quantitySuggestion: adjustedQty,
      unit,
      recommendedAction,
      destination,
      rationale: `${rationale}${stockNote}`,
      priority: priority.category,
      confidence,
      requiresHumanApproval: true,
      humanReviewStatus: 'pending_review',
      disclaimer: 'Human approval required before deployment.',
    });
  };

  if (priority.score >= 55 || damage.damageCategory === 'Severe') {
    addRec(
      'Rescue team',
      priority.score >= 80 ? 3 : 2,
      'teams',
      'Stage urban search and rescue reconnaissance unit',
      location,
      `Priority score ${priority.score}/100 (${priority.category}) with ${damage.damageCategory} visible structural/hazard impact.`,
      Math.min(0.9, damage.confidence + 0.05)
    );
  }

  if (disasterType === 'flood' || disasterType === 'cyclone') {
    addRec(
      'Boat',
      priority.score >= 70 ? 4 : 2,
      'boats',
      'Pre-position shallow-draft rescue boats along perimeter',
      location,
      `Waterborne hazard (${disasterType}) ${disruptedAccess ? 'with disrupted surface road segments' : 'requiring water access readiness'}.`,
      0.78
    );
  }

  if (priority.score >= 45) {
    addRec(
      'Ambulance',
      priority.score >= 75 ? 4 : 2,
      'vehicles',
      'Assign standby ambulance staging near verified access corridor',
      nearestHospital ? `${location} -> ${nearestHospital.name}` : location,
      nearestHospital
        ? `Nearest mapped hospital (${nearestHospital.name}, ${nearestHospital.distanceKm ?? '?'} km) identified for potential triage transport.`
        : 'Medical transport staging recommended pending casualty confirmation.',
      0.74
    );

    addRec(
      'Medical kit',
      priority.score >= 75 ? 25 : 10,
      'kits',
      'Allocate trauma & emergency medical supply kits',
      location,
      'Supports field first-aid stabilization before hospital transfer.',
      0.76
    );
  }

  if (priority.score >= 40) {
    addRec(
      'Drinking water',
      priority.score >= 75 ? 500 : 200,
      'litres',
      'Dispatch potable drinking water pallets to staging point',
      nearestShelter ? nearestShelter.name : location,
      'Utility disruption is common in moderate-to-severe hazard zones.',
      0.81
    );

    addRec(
      'Temporary shelter',
      1,
      'facility',
      'Verify shelter intake capacity and prepare evacuation reception',
      nearestShelter ? nearestShelter.name : `${location} Safe Zone`,
      nearestShelter
        ? `${nearestShelter.name} mapped as nearest shelter facility (${nearestShelter.distanceKm ?? '?'} km).`
        : 'Identify verified high-ground shelter site for displaced residents.',
      0.72
    );
  }

  if (recs.length === 0) {
    addRec(
      'Rescue vehicle',
      1,
      'vehicle',
      'Conduct ground verification patrol',
      location,
      `Priority category is ${priority.category} (${priority.score}/100). Ground verification recommended to confirm conditions.`,
      0.65
    );
  }

  return recs;
}
