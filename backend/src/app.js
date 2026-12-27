import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import apiRoutes from './routes/index.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { stripMongoOperators } from './utils/sanitize.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const normalizedFrontend = String(env.frontendUrl || '').trim().replace(/\/$/, '');
  const allowedOrigins = [
    normalizedFrontend,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ].filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        const cleanOrigin = origin ? origin.replace(/\/$/, '') : '';
        if (!cleanOrigin || allowedOrigins.includes(cleanOrigin)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS policy blocked origin: ${origin}`));
      },
      credentials: true,
    })
  );

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(cookieParser());

  // Strip MongoDB operator injection keys from body and query
  app.use((req, _res, next) => {
    if (req.body) req.body = stripMongoOperators(req.body);
    if (req.query) req.query = stripMongoOperators(req.query);
    next();
  });

  app.get('/favicon.ico', (_req, res) => res.status(204).end());
  app.get('/favicon.png', (_req, res) => res.status(204).end());

  // Lazily ensure MongoDB connection on serverless cold starts (Vercel)
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health' || req.path === '/config/status') return next();
    try {
      await connectDB();
      return next();
    } catch (err) {
      console.error('[DB] Connection failed:', err?.message || err);
      return res.status(503).json({
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database connection unavailable. Please verify MONGODB_URI and Atlas Network Access.',
        },
      });
    }
  });

  app.use('/api', generalLimiter, apiRoutes);

  app.get('/', (_req, res) => {
    res.json({
      name: 'AutoApply AI Backend',
      tagline: 'Apply Smarter. Save Time. Get Hired.',
      docs: '/api/health',
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

// Default export for Vercel Serverless Functions (Express entrypoint detection)
export default app;
