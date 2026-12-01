import { z } from 'zod';

export const coordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const boundingBoxSchema = z.object({
  xMin: z.number().min(0).max(1000),
  yMin: z.number().min(0).max(1000),
  xMax: z.number().min(0).max(1000),
  yMax: z.number().min(0).max(1000),
});

export const disasterTypeSchema = z.enum([
  'flood',
  'earthquake',
  'cyclone',
  'wildfire',
  'landslide',
  'industrial',
  'other',
]);

export const damageCategorySchema = z.enum([
  'No obvious damage',
  'Low',
  'Moderate',
  'Severe',
  'Unknown / insufficient evidence',
]);

export const priorityWeightsSchema = z.object({
  peopleInDangerWeight: z.number().min(0).max(100),
  infrastructureDamageWeight: z.number().min(0).max(100),
  hazardImpactWeight: z.number().min(0).max(100),
  facilityProximityWeight: z.number().min(0).max(100),
  accessibilityWeight: z.number().min(0).max(100),
});

export const createIncidentInputSchema = z.object({
  incidentName: z
    .string()
    .trim()
    .min(3, 'Incident name must be at least 3 characters')
    .max(140, 'Incident name cannot exceed 140 characters'),
  disasterType: disasterTypeSchema,
  location: z
    .string()
    .trim()
    .min(2, 'Location description must be at least 2 characters')
    .max(200, 'Location cannot exceed 200 characters'),
  description: z
    .string()
    .trim()
    .min(5, 'Scenario description must be at least 5 characters')
    .max(2000, 'Scenario description cannot exceed 2000 characters'),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  captureTimestamp: z.string().optional(),
});

export const analyzeRequestSchema = z.object({
  incidentName: z.string().trim().min(3).max(140),
  disasterType: disasterTypeSchema,
  location: z.string().trim().min(2).max(200),
  description: z.string().trim().min(5).max(2000),
  coordinates: coordinatesSchema.nullable().optional(),
  hasExplicitGpsMetadata: z.boolean().optional(),
  sourceType: z.enum(['satellite', 'drone_uav', 'ground_photo', 'video_frame']),
  captureTimestamp: z.string().optional(),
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
    .min(1, 'At least one image or extracted video frame is required')
    .max(4, 'Maximum 4 images/frames per analysis request'),
});

export const temporalCompareSchema = z.object({
  incidentName: z.string().trim().min(2).max(140),
  disasterType: disasterTypeSchema,
  location: z.string().trim().min(2).max(200),
  imageA: z.object({
    imageId: z.string().min(1),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    base64Data: z.string().min(10).max(12_000_000),
    timestamp: z.string(),
  }),
  imageB: z.object({
    imageId: z.string().min(1),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    base64Data: z.string().min(10).max(12_000_000),
    timestamp: z.string(),
  }),
});
