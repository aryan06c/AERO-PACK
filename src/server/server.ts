import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { getDb, retryableDatabaseError, withDatabase } from './db/index';
import { Prisma } from './db/generated/client';
import type { ApiEnv } from './middleware/auth';
import { adminRouter } from './routes/admin';
import { authRouter } from './routes/auth';
import { recordingsRouter } from './routes/recordings';
import { ridesRouter } from './routes/rides';
import { routesAndMarkersRouter } from './routes/routesAndMarkers';
import { sosAndCommsRouter } from './routes/sosAndComms';
import { telemetryRouter } from './routes/telemetry';

const app = new Hono<ApiEnv>({ strict: false });
const rateWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000;
const rateMax = Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 300;
const requestCounts = new Map<string, number>();
let windowStarted = Date.now();
app.use(secureHeaders({ crossOriginResourcePolicy: false }));
app.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

const corsOrigins = process.env.CORS_ORIGIN;
if (corsOrigins) {
  app.use('/api/*', cors({
    origin: corsOrigins === '*' ? '*' : corsOrigins.split(',').map((origin) => origin.trim()),
    allowHeaders: ['Authorization', 'Content-Type'],
  }));
}
app.use('/api/*', bodyLimit({
  maxSize: 4 * 1024 * 1024,
  onError: (c) => c.json({ error: 'Request body is too large' }, 413),
}));

app.on('GET', ['/api/health', '/health'], async (c) => {
  await getDb().orm.user.findFirst({ select: { id: true } });
  return c.json({
    service: 'aeropack-backend',
    status: 'OK',
    dbDriver: 'postgresql',
    orm: 'prisma',
    realtime: 'polling',
    timestamp: new Date().toISOString(),
  });
});

app.route('/api/auth', authRouter);
app.route('/api/rides', ridesRouter);
app.route('/api/rides', routesAndMarkersRouter);
app.route('/api/rides', telemetryRouter);
app.route('/api/rides', sosAndCommsRouter);
app.route('/api/recordings', recordingsRouter);
app.route('/api/admin', adminRouter);
app.notFound((c) => c.json({ error: 'API route not found' }, 404));

app.onError((error, c) => {
  if (error instanceof SyntaxError) return c.json({ error: 'Invalid JSON request body' }, 400);
  if (retryableDatabaseError(error)) throw error;
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return c.json({ error: 'A record with those details already exists' }, 409);
  }
  console.error('[AeroPack] API error:', error instanceof Prisma.PrismaClientKnownRequestError ? error.code : error.name);
  return c.json({ error: 'Internal server error' }, 500);
});

class RollbackResponse extends Error {
  constructor(readonly response: Response) {
    super('An unsuccessful API mutation must be rolled back');
  }
}

export async function handleApiRequest(request: Request) {
  try {
    if (process.env.VERCEL === '1' && !process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is required on Vercel');
    }
    if (request.method === 'OPTIONS') return await app.fetch(request);
    const now = Date.now();
    if (now - windowStarted >= rateWindowMs) {
      requestCounts.clear();
      windowStarted = now;
    }
    const client = process.env.VERCEL === '1'
      ? request.headers.get('x-vercel-forwarded-for') || 'unknown'
      : 'local';
    const count = (requestCounts.get(client) ?? 0) + 1;
    requestCounts.set(client, count);
    if (count > rateMax) {
      return Response.json({ error: 'Too many requests. Please try again shortly.' }, {
        status: 429,
        headers: { 'Retry-After': String(Math.ceil((windowStarted + rateWindowMs - now) / 1000)) },
      });
    }
    const write = !['GET', 'HEAD'].includes(request.method);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await withDatabase(async () => {
          const response = await app.fetch(request.clone());
          if (write && response.status >= 400) throw new RollbackResponse(response);
          return response;
        }, write);
      } catch (error) {
        if (error instanceof RollbackResponse) return error.response;
        if (!retryableDatabaseError(error)) throw error;
      }
    }
    return Response.json({ error: 'Concurrent update. Please retry.' }, {
      status: 409,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('[AeroPack] Database request failed:', error instanceof Prisma.PrismaClientKnownRequestError ? error.code : 'connection or configuration error');
    return Response.json({ error: 'AeroPack data service is unavailable' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
