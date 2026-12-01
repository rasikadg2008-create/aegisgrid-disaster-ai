import { z } from 'zod';

export const coordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const priorityWeightsSchema = z.object({
  peopleInDangerWeight: z.number().min(0).max(100),
  infrastructureDamageWeight: z.number().min(0).max(100),
  hazardImpactWeight: z.number().min(0).max(100),
  facilityProximityWeight: z.number().min(0).max(100),
  accessibilityWeight: z.number().min(0).max(100),
});

export const analyzeBodySchema = z.object({
  incidentName: z.string().trim().min(3).max(140),
  disasterType: z.enum([
    'flood',
    'earthquake',
    'cyclone',
    'wildfire',
    'landslide',
    'industrial',
    'other',
  ]),
  location: z.string().trim().min(2).max(200),
  description: z.string().trim().min(5).max(2000),
  coordinates: coordinatesSchema.nullable().optional(),
  hasExplicitGpsMetadata: z.boolean().optional(),
  sourceType: z.enum(['satellite', 'drone_uav', 'ground_photo', 'video_frame']),
  captureTimestamp: z.string().max(60).optional(),
  regionId: z.string().max(60).optional(),
  gnssAccuracyMeters: z.number().nonnegative().nullable().optional(),
  gnssSourceDisclosure: z.string().max(500).nullable().optional(),
  priorityWeights: priorityWeightsSchema.optional(),
  images: z
    .array(
      z.object({
        imageId: z.string().min(1).max(80),
        fileName: z.string().min(1).max(180),
        mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
        base64Data: z.string().min(10).max(12_000_000),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
      })
    )
    .min(1)
    .max(4),
});

export const compareBodySchema = z.object({
  incidentName: z.string().trim().min(2).max(140),
  disasterType: z.enum([
    'flood',
    'earthquake',
    'cyclone',
    'wildfire',
    'landslide',
    'industrial',
    'other',
  ]),
  location: z.string().trim().min(2).max(200),
  imageA: z.object({
    imageId: z.string().min(1).max(80),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    base64Data: z.string().min(10).max(12_000_000),
    timestamp: z.string().max(60),
  }),
  imageB: z.object({
    imageId: z.string().min(1).max(80),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    base64Data: z.string().min(10).max(12_000_000),
    timestamp: z.string().max(60),
  }),
});

export const routeBodySchema = z.object({
  from: coordinatesSchema,
  to: coordinatesSchema,
});

const normalizedConfidenceSchema = z.preprocess((val) => {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return val;
  if (num > 1 && num <= 100) return Number((num / 100).toFixed(3));
  return Math.max(0, Math.min(1, num));
}, z.number().min(0).max(1));

const normalizedBoxCoord = z.preprocess((val) => {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return val;
  return Math.max(0, Math.min(1000, Math.round(num)));
}, z.number().min(0).max(1000));

const optionalBoundingBoxSchema = z.preprocess((val) => {
  if (val === null || val === undefined || typeof val !== 'object') return null;
  const obj = val as Record<string, unknown>;
  if (
    obj.xMin === undefined ||
    obj.yMin === undefined ||
    obj.xMax === undefined ||
    obj.yMax === undefined
  ) {
    return null;
  }
  return val;
}, z.object({
  xMin: normalizedBoxCoord,
  yMin: normalizedBoxCoord,
  xMax: normalizedBoxCoord,
  yMax: normalizedBoxCoord,
}).nullable());

export const aiVisualFindingSchema = z.object({
  sceneSummary: z.string().min(1),
  detections: z
    .array(
      z.object({
        objectClass: z.string().min(1),
        confidence: normalizedConfidenceSchema,
        evidenceDescription: z.string().min(1),
        boundingBox: optionalBoundingBoxSchema.optional().default(null),
      })
    )
    .transform((items) => items.slice(0, 20)),
  damageCategory: z.enum([
    'No obvious damage',
    'Low',
    'Moderate',
    'Severe',
    'Unknown / insufficient evidence',
  ]),
  affectedInfrastructure: z.array(z.string()),
  damageEvidence: z.array(z.string()),
  damageConfidence: normalizedConfidenceSchema,
  roadAccessNotes: z.string(),
  appearsRoadDisrupted: z.boolean(),
  limitations: z.array(z.string()),
});

export const aiTemporalComparisonSchema = z.object({
  visibleChanges: z.array(z.string()),
  unchangedFeatures: z.array(z.string()),
  limitations: z.array(z.string()),
  confidence: normalizedConfidenceSchema,
});

export type AiVisualFinding = z.infer<typeof aiVisualFindingSchema>;
export type AiTemporalComparison = z.infer<typeof aiTemporalComparisonSchema>;
