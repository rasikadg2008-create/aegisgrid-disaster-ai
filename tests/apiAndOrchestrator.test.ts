import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { orchestrateDisasterAssessment } from '../server/agents/orchestrator.ts';
import type { VisionProvider } from '../server/vision/visionProvider.ts';
import { createApp } from '../server.ts';

class MockVisionProvider implements VisionProvider {
  public readonly providerId = 'GeminiVisionProvider' as const;
  public readonly displayLabel =
    'AI visual assessment — not a verified object-detection model.';
  public readonly isVerifiedObjectDetector = false;

  async analyzeDisasterImagery() {
    return {
      sceneSummary: 'Mock UAV flood scene with submerged roadway.',
      detections: [
        {
          objectClass: 'Flooded arterial street',
          confidence: 0.89,
          evidenceDescription: 'Continuous water spanning roadway.',
          boundingBox: { xMin: 100, yMin: 200, xMax: 900, yMax: 800 },
        },
      ],
      damageCategory: 'Severe' as const,
      affectedInfrastructure: ['Arterial street', 'Ground-floor storefronts'],
      damageEvidence: ['Water covers full street width'],
      damageConfidence: 0.88,
      roadAccessNotes: 'Roadway visibly inundated.',
      appearsRoadDisrupted: true,
      limitations: ['Water depth unknown from aerial view'],
    };
  }

  async compareTemporalImagery() {
    return {
      visibleChanges: ['Water level rose across street'],
      unchangedFeatures: ['Rooflines intact'],
      limitations: ['Mock comparison'],
      confidence: 0.8,
    };
  }
}

describe('Agent Orchestrator & Express API endpoints', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const app = await createApp();
    process.env.NODE_ENV = prevEnv;
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('orchestrates all 6 agents sequentially and preserves honest geolocation status', async () => {
    const incident = await orchestrateDisasterAssessment({
      incidentName: 'Test Flood Assessment',
      disasterType: 'flood',
      location: 'Test Basin',
      description: 'Testing full 6-agent orchestration pipeline.',
      coordinates: { lat: 13.0762, lng: 80.2648 },
      hasExplicitGpsMetadata: false,
      sourceType: 'drone_uav',
      images: [
        {
          imageId: 'img-1',
          fileName: 'test.jpg',
          mimeType: 'image/jpeg',
          base64Data: 'AAAA',
          width: 800,
          height: 600,
        },
      ],
      visionProvider: new MockVisionProvider(),
    });

    expect(incident.agentResults.length).toBe(6);
    expect(incident.detections.length).toBe(1);
    expect(incident.detections[0].coordinates).toBeNull();
    expect(incident.detections[0].geolocationLabel).toContain(
      'Geolocation unavailable'
    );
    expect(incident.regionContext?.regionId).toBe('tamil-nadu');
    expect(incident.regionContext?.districtName).toBe('Chennai');
    expect(incident.regionContext?.geofenceVerified).toBe(true);
    expect(incident.priorityAssessment?.score).toBeGreaterThan(50);
    expect(incident.resourceRecommendations.length).toBeGreaterThan(0);
    expect(
      incident.resourceRecommendations.every((r) => r.requiresHumanApproval)
    ).toBe(true);
  });

  it('serves /api/health with operationalRegion and enforces Tamil Nadu geofencing on /api/analyze', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as {
      status: string;
      operationalRegion?: { id: string; name: string; restrictionEnabled: boolean };
      providers: Array<{ id: string }>;
    };
    expect(healthJson.status).toBe('ok');
    expect(healthJson.operationalRegion?.id).toBe('tamil-nadu');
    expect(healthJson.providers.some((p) => p.id === 'turf-geofence')).toBe(true);
    expect(healthJson.providers.some((p) => p.id === 'browser-gnss')).toBe(true);

    const badAnalyze = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ incidentName: 'x' }),
    });
    expect(badAnalyze.status).toBe(400);
    const badJson = (await badAnalyze.json()) as { error: string };
    expect(badJson.error).toContain('Validation failed');

    // Out-of-region incident (Bengaluru, outside Tamil Nadu) must be blocked with 422 before calling Gemini
    const outOfRegionRes = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        incidentName: 'Bengaluru Out-of-Region Test',
        disasterType: 'flood',
        location: 'Bengaluru, Karnataka',
        description: 'Testing strict regional geofence boundary enforcement.',
        coordinates: { lat: 12.9716, lng: 77.5946 },
        hasExplicitGpsMetadata: false,
        sourceType: 'drone_uav',
        images: [
          {
            imageId: 'img-1',
            fileName: 'test.jpg',
            mimeType: 'image/jpeg',
            base64Data: 'AAAA_TEST_DATA_BASE64',
          },
        ],
      }),
    });
    expect(outOfRegionRes.status).toBe(422);
    const outJson = (await outOfRegionRes.json()) as {
      code: string;
      error: string;
    };
    expect(outJson.code).toBe('OUTSIDE_OPERATIONAL_REGION');
    expect(outJson.error).toContain('Tamil Nadu');

    const badRoute = await fetch(`${baseUrl}/api/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: { lat: 999, lng: 0 }, to: { lat: 10, lng: 10 } }),
    });
    expect(badRoute.status).toBe(400);
  });

  it('auto-resolves AI Studio Dev & Shared preview origins and blocks untrusted origins with 403', async () => {
    const devOrigin =
      'https://ais-dev-tu2vq3s53hop4zcjwaqtrz-337780556856.asia-east1.run.app';
    const sharedOrigin =
      'https://ais-pre-tu2vq3s53hop4zcjwaqtrz-337780556856.asia-east1.run.app';

    const { getServerConfig } = await import('../server/config/env.ts');
    const prevAppUrl = process.env.APP_URL;
    const prevAllowedOrigin = process.env.ALLOWED_ORIGIN;
    try {
      process.env.APP_URL = devOrigin;
      delete process.env.ALLOWED_ORIGIN;
      const resolvedCfg = getServerConfig();
      expect(resolvedCfg.allowedOrigins).toContain(devOrigin);
      expect(resolvedCfg.allowedOrigins).toContain(sharedOrigin);
    } finally {
      if (prevAppUrl === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = prevAppUrl;
      if (prevAllowedOrigin === undefined) delete process.env.ALLOWED_ORIGIN;
      else process.env.ALLOWED_ORIGIN = prevAllowedOrigin;
    }

    // Allowed Development App URL origin
    const allowedDevRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: devOrigin },
    });
    expect(allowedDevRes.status).toBe(200);
    expect(allowedDevRes.headers.get('access-control-allow-origin')).toBe(devOrigin);

    // Allowed Shared App URL origin
    const allowedSharedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: sharedOrigin },
    });
    expect(allowedSharedRes.status).toBe(200);
    expect(allowedSharedRes.headers.get('access-control-allow-origin')).toBe(
      sharedOrigin
    );

    // Untrusted external origin must be rejected with 403
    const evilRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil.example' },
    });
    expect(evilRes.status).toBe(403);
    expect(evilRes.headers.get('access-control-allow-origin')).toBeNull();

    // Prefix-spoofed localhost domain must be rejected with 403
    const spoofRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:3000.evil.example' },
    });
    expect(spoofRes.status).toBe(403);
    expect(spoofRes.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('never falls back to demo data when Live AI fails and defaults GEMINI_MODEL cleanly', async () => {
    const { getServerConfig } = await import('../server/config/env.ts');
    const { GeminiServiceError } = await import('../server/gemini/geminiClient.ts');

    const prevModel = process.env.GEMINI_MODEL;
    try {
      delete process.env.GEMINI_MODEL;
      expect(getServerConfig().geminiModel).toBe('gemini-4-hydrogen');
      process.env.GEMINI_MODEL = '   ';
      expect(getServerConfig().geminiModel).toBe('gemini-4-hydrogen');
    } finally {
      if (prevModel === undefined) delete process.env.GEMINI_MODEL;
      else process.env.GEMINI_MODEL = prevModel;
    }

    const failingProvider: VisionProvider = {
      providerId: 'GeminiVisionProvider',
      displayLabel: 'AI visual assessment — not a verified object-detection model.',
      isVerifiedObjectDetector: false,
      async analyzeDisasterImagery() {
        throw new GeminiServiceError('Upstream Gemini error (503)', 503, 'UPSTREAM_UNAVAILABLE');
      },
      async compareTemporalImagery() {
        throw new GeminiServiceError('Upstream Gemini error (503)', 503, 'UPSTREAM_UNAVAILABLE');
      },
    };

    await expect(
      orchestrateDisasterAssessment({
        incidentName: 'Live Failure Propagation Check',
        disasterType: 'flood',
        location: 'Chennai, Tamil Nadu',
        description: 'Testing strict error propagation in Live AI mode.',
        coordinates: { lat: 13.0762, lng: 80.2648 },
        hasExplicitGpsMetadata: true,
        sourceType: 'drone_uav',
        images: [
          {
            imageId: 'img-fail-1',
            fileName: 'test.jpg',
            mimeType: 'image/jpeg',
            base64Data: 'AAAA_TEST_DATA',
          },
        ],
        visionProvider: failingProvider,
      })
    ).rejects.toThrow('Upstream Gemini error (503)');
  });
});
