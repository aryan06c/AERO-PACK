import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { getDb } from './db/index.js';
import { runMigrations } from './db/schema.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { getRealtimeStats } from './realtime/hub.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { ridesRouter } from './routes/rides.js';
import { recordingsRouter } from './routes/recordings.js';
import { routesAndMarkersRouter } from './routes/routesAndMarkers.js';
import { sosAndCommsRouter } from './routes/sosAndComms.js';
import { telemetryRouter } from './routes/telemetry.js';

export async function createAeroPackApp() {
  const db = getDb();
  await runMigrations(db);
  await seedDatabaseIfEmpty(db);

  const app = express();
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN === '*' || !process.env.CORS_ORIGIN ? true : process.env.CORS_ORIGIN.split(','),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '4mb' }));

  const limiter = rateLimit({
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
    max: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 300),
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', limiter);

  app.get('/health', (_req, res) => {
    res.json({
      service: 'aeropack-backend',
      status: 'OK',
      dbDriver: db.driver,
      realtime: getRealtimeStats(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/rides', ridesRouter);
  app.use('/api/rides', routesAndMarkersRouter);
  app.use('/api/rides', telemetryRouter);
  app.use('/api/rides', sosAndCommsRouter);
  app.use('/api/recordings', recordingsRouter);
  app.use('/api/admin', adminRouter);

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[AeroPack] Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

