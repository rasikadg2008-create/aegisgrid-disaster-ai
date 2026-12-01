import dotenv from 'dotenv';

dotenv.config();

export interface ServerConfig {
  port: number;
  geminiApiKey: string;
  geminiModel: string;
  appUrl: string;
  allowedOrigins: string[];
  operationalRegionId: string;
  requestTimeoutMs: number;
}

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === 'MY_APP_URL' || trimmed === 'MY_ALLOWED_ORIGIN') {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function addUniqueOrigin(list: string[], candidate: string | null): void {
  if (candidate && !list.includes(candidate)) {
    list.push(candidate);
  }
}

export function getServerConfig(): ServerConfig {
  const port = Number(process.env.PORT || 3000);
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const geminiModel =
    (process.env.GEMINI_MODEL || '').trim() || 'gemini-4-hydrogen';
  const appUrl = normalizeOrigin(process.env.APP_URL || '') || '';
  const operationalRegionId = (
    process.env.OPERATIONAL_REGION || 'tamil-nadu'
  ).trim();
  const rawOrigins = (process.env.ALLOWED_ORIGIN || '').trim();

  const configuredOrigins: string[] = [];

  if (rawOrigins) {
    for (const part of rawOrigins.split(',')) {
      addUniqueOrigin(configuredOrigins, normalizeOrigin(part));
    }
  }

  // Always allow the runtime-injected APP_URL and SHARED_APP_URL (when present)
  addUniqueOrigin(configuredOrigins, appUrl || null);
  addUniqueOrigin(
    configuredOrigins,
    normalizeOrigin(process.env.SHARED_APP_URL || '')
  );

  // If running in Google AI Studio Cloud Run preview, pair exact ais-dev <-> ais-pre sibling origins
  // without introducing wildcard domain matching.
  if (appUrl) {
    const previewMatch = appUrl.match(
      /^https:\/\/(ais-(?:dev|pre)-)([a-z0-9-]+)\.([a-z0-9-]+)\.run\.app$/i
    );
    if (previewMatch) {
      const prefix = previewMatch[1].toLowerCase();
      const siblingPrefix = prefix === 'ais-dev-' ? 'ais-pre-' : 'ais-dev-';
      const siblingOrigin = `https://${siblingPrefix}${previewMatch[2]}.${previewMatch[3]}.run.app`;
      addUniqueOrigin(configuredOrigins, siblingOrigin);
    }
  }

  // Include exact host entries injected via NG_ALLOWED_HOSTS (never wildcards)
  const ngHosts = (process.env.NG_ALLOWED_HOSTS || '').trim();
  if (ngHosts) {
    for (const host of ngHosts.split(',')) {
      const cleaned = host.trim();
      if (cleaned && !cleaned.includes('*') && !cleaned.includes('/')) {
        addUniqueOrigin(configuredOrigins, normalizeOrigin(`https://${cleaned}`));
      }
    }
  }

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    geminiApiKey,
    geminiModel,
    appUrl,
    allowedOrigins: configuredOrigins,
    operationalRegionId,
    requestTimeoutMs: 90_000,
  };
}

export function isGeminiKeyPresent(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}
