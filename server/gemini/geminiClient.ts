import { GoogleGenAI, type GenerateContentParameters, type GenerateContentResponse } from '@google/genai';
import { getServerConfig, isGeminiKeyPresent } from '../config/env.ts';

export class GeminiServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 500, code = 'GEMINI_ERROR') {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;
let lastSuccessfulCallAt: string | null = null;
let lastErrorMessage: string | null = null;

export function getGeminiTelemetry(): {
  configured: boolean;
  model: string;
  lastSuccessfulRequest: string | null;
  errorState: string | null;
} {
  const cfg = getServerConfig();
  return {
    configured: isGeminiKeyPresent(),
    model: cfg.geminiModel,
    lastSuccessfulRequest: lastSuccessfulCallAt,
    errorState: lastErrorMessage,
  };
}

function getClient(): GoogleGenAI {
  if (!isGeminiKeyPresent()) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets (or .env locally).',
      503,
      'MISSING_API_KEY'
    );
  }
  const cfg = getServerConfig();
  if (!cachedClient || cachedApiKey !== cfg.geminiApiKey) {
    cachedClient = new GoogleGenAI({
      apiKey: cfg.geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = cfg.geminiApiKey;
  }
  return cachedClient;
}

function redactSecrets(text: string): string {
  return text.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
}

function mapUpstreamError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;

  const rawMsg = redactSecrets(err instanceof Error ? err.message : String(err));
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined;

  if (
    status === 401 ||
    status === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(rawMsg)
  ) {
    return new GeminiServiceError(
      'Gemini API key was rejected or lacks permission (403). Verify GEMINI_API_KEY in Settings > Secrets.',
      403,
      'API_KEY_INVALID'
    );
  }

  if (status === 400 || /INVALID_ARGUMENT/i.test(rawMsg)) {
    return new GeminiServiceError(
      `Gemini rejected the request parameters (400): ${rawMsg.slice(0, 200)}`,
      400,
      'INVALID_REQUEST'
    );
  }

  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMsg)) {
    return new GeminiServiceError(
      'Gemini API quota exceeded (429). Wait briefly or use Demo Mode as a temporary fallback.',
      429,
      'QUOTA_EXCEEDED'
    );
  }

  if (status === 404 || /NOT_FOUND|not found/i.test(rawMsg)) {
    return new GeminiServiceError(
      `Configured Gemini model "${getServerConfig().geminiModel}" was not found (404). Check GEMINI_MODEL.`,
      404,
      'MODEL_NOT_FOUND'
    );
  }

  if (/timed out|AbortError/i.test(rawMsg)) {
    return new GeminiServiceError(
      'Gemini API request timed out. Try smaller images or fewer video frames.',
      504,
      'TIMEOUT'
    );
  }

  return new GeminiServiceError(
    `Gemini AI service error (${status ?? 'network'}): ${rawMsg.slice(0, 180)}`,
    502,
    'UPSTREAM_UNAVAILABLE'
  );
}

/**
 * Executes a Gemini generateContent call with timeout protection and bounded retries
 * (never silently masking missing keys or upstream errors).
 */
export async function callGeminiWithGuards(
  params: Omit<GenerateContentParameters, 'model'> & { model?: string }
): Promise<GenerateContentResponse> {
  const cfg = getServerConfig();
  const client = getClient();
  const model = params.model || cfg.geminiModel;

  const maxAttempts = 2;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      console.info(
        `[GeminiClient] Live AI request starting: model=${model} attempt=${attempt}/${maxAttempts}`
      );
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Request timed out'));
        }, cfg.requestTimeoutMs);
      });

      const response = await Promise.race([
        client.models.generateContent({
          ...params,
          model,
        }),
        timeoutPromise,
      ]);

      lastSuccessfulCallAt = new Date().toISOString();
      lastErrorMessage = null;
      console.info(
        `[GeminiClient] Live AI request succeeded: model=${model} attempt=${attempt}`
      );
      return response;
    } catch (err) {
      lastErr = err;
      const mapped = mapUpstreamError(err);
      const rawErrorText = redactSecrets(
        err instanceof Error ? err.message : String(err)
      );
      lastErrorMessage = mapped.message;
      console.error(
        `[GeminiClient] Live AI request failed: model=${model} attempt=${attempt} code=${mapped.code} status=${mapped.statusCode} message="${mapped.message}" rawError="${rawErrorText}"`
      );

      // Never retry non-transient errors or full request timeouts
      if (
        mapped.code === 'MISSING_API_KEY' ||
        mapped.code === 'API_KEY_INVALID' ||
        mapped.code === 'INVALID_REQUEST' ||
        mapped.code === 'QUOTA_EXCEEDED' ||
        mapped.code === 'MODEL_NOT_FOUND' ||
        mapped.code === 'TIMEOUT'
      ) {
        throw mapped;
      }

      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  throw mapUpstreamError(lastErr);
}
