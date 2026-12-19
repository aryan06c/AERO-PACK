import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { ApiEnv } from '../middleware/auth';
import { z } from 'zod';
import { getDb } from '../db/index';
import { requireAuth } from '../middleware/auth';

export const recordingsRouter = new Hono<ApiEnv>({ strict: false });

const pointSchema = z.object({
  id: z.string().min(4).max(120).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  altitude: z.number().nullable().optional(),
  accuracy: z.number().min(0).max(5000).nullable().optional(),
  speed: z.number().min(0).max(80).nullable().optional(),
  timestamp: z.string(),
  sequenceNumber: z.number().int().min(0),
});

const upsertRecordingSchema = z.object({
  id: z.string().min(8).max(120),
  groupRideId: z.string().nullable().optional(),
  title: z.string().min(1).max(140).default('AeroPack Ride'),
  startTime: z.string(),
  finishTime: z.string().nullable().optional(),
  activeDurationSec: z.number().int().min(0),
  totalDistanceMeters: z.number().min(0),
  averageSpeedKmh: z.number().min(0).max(120),
  maximumSpeedKmh: z.number().min(0).max(150).nullable().optional(),
  elevationGainM: z.number().min(0).max(20000).nullable().optional(),
  status: z.enum(['RECORDING', 'PAUSED', 'FINISHED', 'SAVED']).default('SAVED'),
  hideEndpoints: z.boolean().default(true),
  hideRiderName: z.boolean().default(false),
  points: z.array(pointSchema).max(20000).default([]),
});

recordingsRouter.post('/', requireAuth, async (c) => {
  const parsed = upsertRecordingSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid recording payload', details: parsed.error.flatten() }, 400);
  }

  const d = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();

  await db.query(
    `INSERT INTO recorded_rides (
      id, user_id, group_ride_id, title, start_time, finish_time, active_duration_sec,
      total_distance_meters, average_speed_kmh, maximum_speed_kmh, elevation_gain_m,
      status, hide_endpoints, hide_rider_name, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      finish_time = EXCLUDED.finish_time,
      active_duration_sec = EXCLUDED.active_duration_sec,
      total_distance_meters = EXCLUDED.total_distance_meters,
      average_speed_kmh = EXCLUDED.average_speed_kmh,
      maximum_speed_kmh = EXCLUDED.maximum_speed_kmh,
      elevation_gain_m = EXCLUDED.elevation_gain_m,
      status = EXCLUDED.status,
      hide_endpoints = EXCLUDED.hide_endpoints,
      hide_rider_name = EXCLUDED.hide_rider_name,
      updated_at = EXCLUDED.updated_at`,
    [
      d.id,
      c.var.user.id,
      d.groupRideId ?? null,
      d.title,
      d.startTime,
      d.finishTime ?? null,
      d.activeDurationSec,
      d.totalDistanceMeters,
      d.averageSpeedKmh,
      d.maximumSpeedKmh ?? null,
      d.elevationGainM ?? null,
      d.status,
      d.hideEndpoints ? 1 : 0,
      d.hideRiderName ? 1 : 0,
      now,
      now,
    ]
  );

  for (const pt of d.points) {
    await db.query(
      `INSERT INTO recorded_route_points (
        id, recorded_ride_id, latitude, longitude, altitude, accuracy, speed, recorded_at, sequence_number
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (recorded_ride_id, sequence_number) DO NOTHING`,
      [
        pt.id || crypto.randomUUID(),
        d.id,
        pt.latitude,
        pt.longitude,
        pt.altitude ?? null,
        pt.accuracy ?? null,
        pt.speed ?? null,
        pt.timestamp,
        pt.sequenceNumber,
      ]
    );
  }

  const saved = await db.query('SELECT * FROM recorded_rides WHERE id = $1 AND user_id = $2', [d.id, c.var.user.id]);
  return c.json({ recording: saved.rows[0], syncedPoints: d.points.length }, 201);
});

recordingsRouter.get('/', requireAuth, async (c) => {
  const db = getDb();
  const ridesRes = await db.query(
    `SELECT rr.*,
      (SELECT COUNT(*) FROM recorded_route_points rp WHERE rp.recorded_ride_id = rr.id) as point_count
     FROM recorded_rides rr
     WHERE rr.user_id = $1
     ORDER BY rr.start_time DESC
     LIMIT 100`,
    [c.var.user.id]
  );
  return c.json({ recordings: ridesRes.rows });
});

recordingsRouter.get('/:recordingId', requireAuth, async (c) => {
  const recordingId = String(c.req.param('recordingId'));
  const db = getDb();
  const rideRes = await db.query('SELECT * FROM recorded_rides WHERE id = $1 AND user_id = $2', [recordingId, c.var.user.id]);
  if (rideRes.rowCount === 0) {
    return c.json({ error: 'Recorded ride not found' }, 404);
  }
  const pointsRes = await db.query(
    'SELECT * FROM recorded_route_points WHERE recorded_ride_id = $1 ORDER BY sequence_number ASC',
    [recordingId]
  );
  return c.json({ recording: rideRes.rows[0], points: pointsRes.rows });
});

recordingsRouter.delete('/:recordingId', requireAuth, async (c) => {
  const recordingId = String(c.req.param('recordingId'));
  const db = getDb();
  const result = await db.query('DELETE FROM recorded_rides WHERE id = $1 AND user_id = $2', [recordingId, c.var.user.id]);
  if (result.rowCount === 0) {
    return c.json({ error: 'Recorded ride not found' }, 404);
  }
  return c.json({ deleted: true });
});
