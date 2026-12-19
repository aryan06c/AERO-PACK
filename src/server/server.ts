import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { withJsonStore } from './db/json-store';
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

app.on('GET', ['/api/health', '/health'], (c) => c.json({
  service: 'aeropack-backend',
  status: 'OK',
  dbDriver: 'json',
  realtime: 'polling',
  timestamp: new Date().toISOString(),
}));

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
  console.error('[AeroPack] API error:', error);
  return c.json({ error: 'Internal server error' }, 500);
});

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
    return await withJsonStore(request, async (current) => app.fetch(current));
  } catch (error) {
    console.error('[AeroPack] JSON storage unavailable:', error);
    return Response.json({ error: 'AeroPack data service is unavailable' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
