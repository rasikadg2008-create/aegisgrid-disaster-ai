import rateLimit from 'express-rate-limit';
import type { Request, Response, NextFunction } from 'express';

export const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this client. Please wait a minute before retrying.',
  },
});

export const aiAnalysisLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'AI analysis rate limit reached (12 requests/minute). Please wait briefly before running another analysis.',
  },
});

/**
 * Sanitizes untrusted user text (incident names, descriptions, filenames) before placing
 * inside structured prompt wrappers to reduce prompt-injection risk.
 */
export function sanitizeUntrustedText(input: string, maxLength = 1500): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/```/g, "'''")
    .trim()
    .slice(0, maxLength);
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '.')
    .slice(0, 120);
  return cleaned || 'uploaded_image';
}

export function rejectOversizedJson(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (
    err &&
    typeof err === 'object' &&
    'type' in err &&
    (err as { type?: string }).type === 'entity.too.large'
  ) {
    res.status(413).json({
      error: 'Request payload exceeds the maximum allowed upload size (25 MB). Please compress or send fewer frames.',
    });
    return;
  }
  next(err);
}

/**
 * Strictly validates an incoming browser Origin header against:
 * 1. Explicit allowlisted origins (`ALLOWED_ORIGIN` + runtime-resolved `APP_URL` / paired preview origin)
 * 2. Exact same-origin match against `X-Forwarded-Host` or `Host`
 * 3. Exact local loopback hostname (`localhost` or `127.0.0.1`) over http/https (prevents prefix spoofing like localhost:3000.evil.com)
 */
export function isOriginAllowed(
  requestOrigin: string | undefined,
  headers: Request['headers'],
  allowedOrigins: string[]
): boolean {
  if (!requestOrigin) {
    return true;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(requestOrigin);
  } catch {
    return false;
  }

  if (
    (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') ||
    parsedOrigin.origin !== requestOrigin
  ) {
    return false;
  }

  if (allowedOrigins.includes(parsedOrigin.origin)) {
    return true;
  }

  if (
    parsedOrigin.hostname === 'localhost' ||
    parsedOrigin.hostname === '127.0.0.1'
  ) {
    return true;
  }

  const forwardedHostRaw = headers['x-forwarded-host'];
  const forwardedHost = (
    Array.isArray(forwardedHostRaw) ? forwardedHostRaw[0] : forwardedHostRaw || ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();

  const rawHost = (headers.host || '').trim().toLowerCase();
  const hostCandidates = [forwardedHost, rawHost].filter(Boolean);

  for (const host of hostCandidates) {
    if (
      parsedOrigin.origin.toLowerCase() === `https://${host}` ||
      parsedOrigin.origin.toLowerCase() === `http://${host}`
    ) {
      return true;
    }
  }

  return false;
}

