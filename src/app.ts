import path from 'node:path';
import compression from 'compression';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { createHealthRouter } from './routes/health.js';
import { createPlanRouter } from './routes/plan.js';
import { GeminiAiCaller, type AiCaller } from './services/geminiClient.js';
import { PlanCache } from './services/planCache.js';

export interface AppOptions {
  ai?: AiCaller;
  cache?: PlanCache;
  publicDir?: string;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  const ai = options.ai ?? new GeminiAiCaller();
  const cache = options.cache ?? new PlanCache(50);
  const publicDir = options.publicDir ?? path.resolve(process.cwd(), 'public');

  app.set('trust proxy', 1);

  app.use(
    helmet({
      xFrameOptions: false,
      crossOriginOpenerPolicy: false,
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'", 'https://aistudio.google.com', 'https://*.google.com'],
          upgradeInsecureRequests: null,
        },
      },
    })
  );

  app.use(
    compression({
      filter: (req, res) => {
        if (req.path === '/api/plan') {
          return false;
        }
        const contentType = String(res.getHeader('Content-Type') ?? '');
        if (contentType.includes('text/event-stream')) {
          return false;
        }
        return compression.filter(req, res);
      },
    })
  );

  app.use(express.json({ limit: '20kb' }));

  const planRateLimiter = rateLimit({
    windowMs: options.rateLimitWindowMs ?? 15 * 60 * 1000,
    limit: options.rateLimitMax ?? 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many plan requests. Please wait a few minutes before trying again.',
    },
  });

  app.use('/api/plan', planRateLimiter);
  app.use('/api', createHealthRouter());
  app.use('/api', createPlanRouter({ ai, cache }));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(express.static(publicDir, { maxAge: '1h', etag: true }));

  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  // Body parser & generic error handler (no secrets or personal data leaked)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) {
      return;
    }
    let status = 500;
    if (typeof err === 'object' && err !== null && 'status' in err) {
      if (typeof err.status === 'number') {
        status = err.status;
      }
    }

    if (status === 413) {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (status === 400) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}
