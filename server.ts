import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getServerConfig } from './server/config/env.ts';
import {
  generalApiLimiter,
  isOriginAllowed,
  rejectOversizedJson,
} from './server/middleware/security.ts';
import { createApiRouter } from './server/routes/apiRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function createApp() {
  const cfg = getServerConfig();
  const app = express();

  app.set('trust proxy', 1);

  // Security headers compatible with iframe preview and OpenStreetMap tiles
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestOrigin = req.headers.origin;
    if (
      requestOrigin &&
      !isOriginAllowed(requestOrigin, req.headers, cfg.allowedOrigins)
    ) {
      res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
      return;
    }
    next();
  });

  app.use(
    cors((req, callback) => {
      const requestOrigin = req.headers.origin;
      const allowed = isOriginAllowed(
        requestOrigin,
        req.headers,
        cfg.allowedOrigins
      );
      callback(null, {
        origin: allowed,
        credentials: false,
        methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type'],
      });
    })
  );

  app.use(express.json({ limit: '25mb' }));
  app.use(rejectOversizedJson);

  app.use('/api', generalApiLimiter, createApiRouter());

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Global fallback error handler (never leaks stack traces)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message =
      err instanceof Error ? err.message : 'An unexpected server error occurred.';
    res.status(500).json({ error: message });
  });

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  const cfg = getServerConfig();
  createApp()
    .then((app) => {
      app.listen(cfg.port, '0.0.0.0', () => {
        console.log(
          `AegisGrid server running on http://0.0.0.0:${cfg.port}`
        );
      });
    })
    .catch((err) => {
      console.error('Failed to start AegisGrid server:', err);
      process.exit(1);
    });
}
