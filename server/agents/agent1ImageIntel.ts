import { GeminiServiceError } from '../gemini/geminiClient.ts';
import type { AgentResult, Detection } from '../../src/types/disaster.ts';
import type { AiVisualFinding } from '../schemas/aiSchemas.ts';
import type { VisionImageInput, VisionProvider } from '../vision/visionProvider.ts';

export interface ImageIntelOutput {
  sceneSummary: string;
  visualFinding: AiVisualFinding;
  rawDetections: Omit<
    Detection,
    'coordinates' | 'geolocationStatus' | 'geolocationLabel'
  >[];
}

export async function runImageIntelligenceAgent(params: {
  visionProvider: VisionProvider;
  disasterType: string;
  location: string;
  description: string;
  images: VisionImageInput[];
  captureTimestamp: string;
}): Promise<AgentResult<ImageIntelOutput>> {
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();

  try {
    const finding = await params.visionProvider.analyzeDisasterImagery({
      disasterType: params.disasterType,
      location: params.location,
      description: params.description,
      images: params.images,
    });

    const primaryImageId = params.images[0]?.imageId ?? 'img-1';

    const rawDetections = finding.detections.map((d, idx) => ({
      detectionId: `det-${Date.now()}-${idx + 1}`,
      objectClass: d.objectClass,
      boundingBox: d.boundingBox ?? null,
      confidence: Number(d.confidence.toFixed(2)),
      imageId: primaryImageId,
      timestamp: params.captureTimestamp,
      evidenceDescription: d.evidenceDescription,
      sourceProvider: params.visionProvider.providerId,
    }));

    const warnings: string[] = [params.visionProvider.displayLabel];
    if (rawDetections.length === 0) {
      warnings.push('No discrete disaster features or objects were confidently isolated in the imagery.');
    }

    const endMs = Date.now();
    return {
      agentId: 'agent-1-image-intel',
      agentName: 'Image Intelligence Agent',
      roleDescription:
        'Analyzes uploaded imagery for visible objects, structures, vehicles, and hazard evidence.',
      status: warnings.length > 0 ? 'warning' : 'completed',
      startTime,
      completionTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      result: {
        sceneSummary: finding.sceneSummary,
        visualFinding: finding,
        rawDetections,
      },
      warnings,
      errors: [],
    };
  } catch (err) {
    if (err instanceof GeminiServiceError) {
      throw err;
    }
    const endMs = Date.now();
    const message = err instanceof Error ? err.message : 'Image intelligence agent failed.';
    return {
      agentId: 'agent-1-image-intel',
      agentName: 'Image Intelligence Agent',
      roleDescription:
        'Analyzes uploaded imagery for visible objects, structures, vehicles, and hazard evidence.',
      status: 'failed',
      startTime,
      completionTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      result: null,
      warnings: [],
      errors: [message],
    };
  }
}
