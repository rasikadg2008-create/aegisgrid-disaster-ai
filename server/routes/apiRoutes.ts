import { Router, type Request, type Response } from 'express';
import { getServerConfig, isGeminiKeyPresent } from '../config/env.ts';
import { GeminiServiceError } from '../gemini/geminiClient.ts';
import {
  computeRouteWithOsrm,
  geocodeWithNominatim,
  getIntegrationProvidersStatus,
} from '../geospatial/geoProviders.ts';
import { aiAnalysisLimiter } from '../middleware/security.ts';
import {
  analyzeBodySchema,
  compareBodySchema,
  routeBodySchema,
} from '../schemas/aiSchemas.ts';
import { getOperationalRegion } from '../../src/config/regions.ts';
import { validateLocationInRegion } from '../../src/utils/geofence.ts';
import { orchestrateDisasterAssessment } from '../agents/orchestrator.ts';
import { GeminiVisionProvider } from '../vision/visionProvider.ts';
import type { Incident, TemporalComparisonResult } from '../../src/types/disaster.ts';

// Lightweight in-memory store abstraction for development (easily swappable for SQL/Firestore)
const liveIncidentStore = new Map<string, Incident>();

export function createApiRouter(): Router {
  const router = Router();

  router.get('/health', (_req: Request, res: Response) => {
    const cfg = getServerConfig();
    const region = getOperationalRegion(cfg.operationalRegionId);
    res.json({
      status: 'ok',
      geminiConfigured: isGeminiKeyPresent(),
      geminiModel: cfg.geminiModel,
      operationalRegion: {
        id: region.id,
        name: region.name,
        shortName: region.shortName,
        restrictionEnabled: region.restrictionEnabled,
      },
      providers: getIntegrationProvidersStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/incidents', (_req: Request, res: Response) => {
    res.json({
      incidents: Array.from(liveIncidentStore.values()),
    });
  });

  router.post('/incidents', (req: Request, res: Response) => {
    const body = req.body as Partial<Incident>;
    if (!body || typeof body.incidentId !== 'string' || !body.incidentId) {
      res.status(400).json({ error: 'Invalid incident payload.' });
      return;
    }
    liveIncidentStore.set(body.incidentId, body as Incident);
    res.status(201).json({ saved: true, incidentId: body.incidentId });
  });

  router.delete('/incidents/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    liveIncidentStore.delete(id);
    res.json({ deleted: true, incidentId: id });
  });

  router.post('/analyze', aiAnalysisLimiter, async (req: Request, res: Response) => {
    const parsed = analyzeBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed for analysis request.',
        details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
      return;
    }

    try {
      const cfg = getServerConfig();
      const data = parsed.data;
      const activeRegionId = data.regionId || cfg.operationalRegionId;
      const region = getOperationalRegion(activeRegionId);

      let resolvedCoords = data.coordinates ?? null;
      let hasExplicitGps = Boolean(data.hasExplicitGpsMetadata);

      if (!resolvedCoords && region.restrictionEnabled) {
        const geoLookup = await geocodeWithNominatim(data.location);
        if (geoLookup.found && geoLookup.coordinates) {
          resolvedCoords = geoLookup.coordinates;
          hasExplicitGps = false;
        }
      }

      if (region.restrictionEnabled) {
        if (!resolvedCoords) {
          res.status(422).json({
            error: `Coordinates or a resolvable location inside ${region.name} are required. Incident submission is currently restricted to ${region.name}.`,
            code: 'REGION_COORDINATES_REQUIRED',
          });
          return;
        }

        const geofence = validateLocationInRegion(resolvedCoords, region.id);
        if (!geofence.allowed) {
          res.status(422).json({
            error: geofence.message,
            code: 'OUTSIDE_OPERATIONAL_REGION',
            regionValidation: geofence,
          });
          return;
        }
      }

      console.info(
        `[LiveAI] POST /api/analyze starting: model=${cfg.geminiModel} region=${region.id} disasterType=${data.disasterType} images=${data.images.length} hasCoords=${Boolean(resolvedCoords)}`
      );

      const incident = await orchestrateDisasterAssessment({
        incidentName: data.incidentName,
        disasterType: data.disasterType,
        location: data.location,
        description: data.description,
        coordinates: resolvedCoords,
        hasExplicitGpsMetadata: hasExplicitGps,
        sourceType: data.sourceType,
        captureTimestamp: data.captureTimestamp,
        regionId: region.id,
        gnssAccuracyMeters: data.gnssAccuracyMeters ?? null,
        gnssSourceDisclosure: data.gnssSourceDisclosure ?? null,
        priorityWeights: data.priorityWeights,
        images: data.images,
      });

      console.info(
        `[LiveAI] POST /api/analyze completed: incidentId=${incident.incidentId} model=${cfg.geminiModel}`
      );
      liveIncidentStore.set(incident.incidentId, incident);
      res.json({ incident });
    } catch (err) {
      const cfg = getServerConfig();
      if (err instanceof GeminiServiceError) {
        console.error(
          `[LiveAI] POST /api/analyze failed: model=${cfg.geminiModel} code=${err.code} status=${err.statusCode} error="${err.message}"`
        );
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
        });
        return;
      }
      const msg =
        err instanceof Error ? err.message : 'Unexpected server error during analysis.';
      console.error(
        `[LiveAI] POST /api/analyze failed: model=${cfg.geminiModel} status=500 error="${msg}"`
      );
      res.status(500).json({ error: msg });
    }
  });

  router.post('/compare', aiAnalysisLimiter, async (req: Request, res: Response) => {
    const parsed = compareBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid temporal comparison payload.',
        details: parsed.error.issues.map((i) => i.message).join('; '),
      });
      return;
    }

    const cfg = getServerConfig();
    try {
      console.info(
        `[LiveAI] POST /api/compare starting: model=${cfg.geminiModel} disasterType=${parsed.data.disasterType}`
      );
      const vision = new GeminiVisionProvider();
      const result = await vision.compareTemporalImagery({
        disasterType: parsed.data.disasterType,
        location: parsed.data.location,
        imageA: {
          imageId: parsed.data.imageA.imageId,
          fileName: 'image_a.jpg',
          mimeType: parsed.data.imageA.mimeType,
          base64Data: parsed.data.imageA.base64Data,
          timestamp: parsed.data.imageA.timestamp,
        },
        imageB: {
          imageId: parsed.data.imageB.imageId,
          fileName: 'image_b.jpg',
          mimeType: parsed.data.imageB.mimeType,
          base64Data: parsed.data.imageB.base64Data,
          timestamp: parsed.data.imageB.timestamp,
        },
      });

      const comparison: TemporalComparisonResult = {
        imageAId: parsed.data.imageA.imageId,
        imageBId: parsed.data.imageB.imageId,
        imageATimestamp: parsed.data.imageA.timestamp,
        imageBTimestamp: parsed.data.imageB.timestamp,
        visibleChanges: result.visibleChanges,
        unchangedFeatures: result.unchangedFeatures,
        limitations: result.limitations,
        confidence: result.confidence,
        dataSourceMode: 'live_ai',
      };

      console.info(
        `[LiveAI] POST /api/compare completed: model=${cfg.geminiModel}`
      );
      res.json({ comparison });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        console.error(
          `[LiveAI] POST /api/compare failed: model=${cfg.geminiModel} code=${err.code} status=${err.statusCode} error="${err.message}"`
        );
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Temporal comparison failed.';
      console.error(
        `[LiveAI] POST /api/compare failed: model=${cfg.geminiModel} status=500 error="${msg}"`
      );
      res.status(500).json({ error: msg });
    }
  });

  router.get('/geocode', async (req: Request, res: Response) => {
    const cfg = getServerConfig();
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const regionId =
      typeof req.query.regionId === 'string' && req.query.regionId
        ? req.query.regionId
        : cfg.operationalRegionId;
    const result = await geocodeWithNominatim(q);
    const regionValidation =
      result.found && result.coordinates
        ? validateLocationInRegion(result.coordinates, regionId)
        : null;
    res.json({
      ...result,
      regionValidation,
    });
  });

  router.post('/route', async (req: Request, res: Response) => {
    const parsed = routeBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid origin or destination coordinates.' });
      return;
    }
    const route = await computeRouteWithOsrm(parsed.data.from, parsed.data.to);
    res.json(route);
  });

  return router;
}
