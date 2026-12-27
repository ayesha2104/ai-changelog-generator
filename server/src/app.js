import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from './lib/errors.js';
import { createChangelogRouter } from './routes/changelog.js';

const CLIENT_BUILD = fileURLToPath(new URL('../../client/dist', import.meta.url));

/** Builds the app from injected clients, so tests can point them at fakes. */
export function createApp({ config, llm, github, log = console }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY_HOPS);
  app.use(cors({ origin: config.CLIENT_ORIGIN }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      models: { map: config.MAP_MODEL, reduce: config.REDUCE_MODEL },
      llm_key: Boolean(config.LLM_API_KEY),
      github_token: Boolean(config.GITHUB_TOKEN),
    });
  });

  // Every run costs money, so limit how many one visitor can start.
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.RATE_LIMIT_PER_15_MIN,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) =>
      next(new AppError(429, 'rate_limited', 'Too many runs. Try again in a few minutes.')),
  });
  app.use('/api/changelog', limiter, createChangelogRouter({ config, llm, github }));

  // After `npm run build` in client/, one process serves both the UI and API.
  if (existsSync(CLIENT_BUILD)) app.use(express.static(CLIENT_BUILD));

  app.use((req, res, next) => next(new AppError(404, 'not_found', 'Not found.')));

  // Express identifies error handlers by their four arguments.
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (res.destroyed) return;
    let known = error;
    if (!(error instanceof AppError)) {
      known = error.type?.startsWith('entity.')
        ? new AppError(error.status, 'invalid_body', 'The request body is not valid JSON or is too large.')
        : new AppError(500, 'internal_error', 'Something went wrong.');
    }
    if (known.status >= 500) log.error(`${req.method} ${req.originalUrl} ${known.code}:`, error.cause ?? error);
    res.status(known.status).json({ error: { code: known.code, message: known.message } });
  });

  return app;
}
