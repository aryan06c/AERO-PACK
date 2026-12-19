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
  const parsed = upsertRecordingSchema.safeParse(await c.req.json());
  if (!parsed.success) {
    return c.json({ error: 'Invalid recording payload', details: parsed.error.flatten() }, 400);
  }

  const d = parsed.data;
  const { orm } = getDb();
  const userId = c.var.user.id;
  const existing = await orm.recordedRide.findUnique({ where: { id: d.id }, select: { user_id: true } });
  if (existing && existing.user_id !== userId) {
    return c.json({ error: 'Recorded ride not found' }, 404);
  }

  const now = new Date().toISOString();
  const update = {
    title: d.title,
    finish_time: d.finishTime ?? null,
    active_duration_sec: d.activeDurationSec,
    total_distance_meters: d.totalDistanceMeters,
    average_speed_kmh: d.averageSpeedKmh,
    maximum_speed_kmh: d.maximumSpeedKmh ?? null,
    elevation_gain_m: d.elevationGainM ?? null,
    status: d.status,
    hide_endpoints: Number(d.hideEndpoints),
    hide_rider_name: Number(d.hideRiderName),
    updated_at: now,
  };

  const recording = await orm.recordedRide.upsert({
    where: { id: d.id, user_id: userId },
    create: {
      ...update,
      id: d.id,
      user_id: userId,
      group_ride_id: d.groupRideId ?? null,
      start_time: d.startTime,
      created_at: now,
    },
    update,
  });

  for (let offset = 0; offset < d.points.length; offset += 1000) {
    await orm.recordedRoutePoint.createMany({
      data: d.points.slice(offset, offset + 1000).map((point) => ({
        id: point.id || crypto.randomUUID(),
        recorded_ride_id: recording.id,
        latitude: point.latitude,
        longitude: point.longitude,
        altitude: point.altitude ?? null,
        accuracy: point.accuracy ?? null,
        speed: point.speed ?? null,
        recorded_at: point.timestamp,
        sequence_number: point.sequenceNumber,
      })),
      skipDuplicates: true,
    });
  }

  return c.json({ recording, syncedPoints: d.points.length }, 201);
});

recordingsRouter.get('/', requireAuth, async (c) => {
  const { orm } = getDb();
  const recordings = await orm.recordedRide.findMany({
    where: { user_id: c.var.user.id },
    orderBy: { start_time: 'desc' },
    take: 100,
    include: { _count: { select: { recorded_route_points_by_recorded_ride: true } } },
  });
  return c.json({
    recordings: recordings.map(({ _count, ...recording }) => ({
      ...recording,
      point_count: _count.recorded_route_points_by_recorded_ride,
    })),
  });
});

recordingsRouter.get('/:recordingId', requireAuth, async (c) => {
  const { orm } = getDb();
  const recording = await orm.recordedRide.findUnique({
    where: { id: c.req.param('recordingId'), user_id: c.var.user.id },
  });
  if (!recording) return c.json({ error: 'Recorded ride not found' }, 404);

  const points = await orm.recordedRoutePoint.findMany({
    where: { recorded_ride_id: recording.id },
    orderBy: { sequence_number: 'asc' },
  });
  return c.json({ recording, points });
});

recordingsRouter.delete('/:recordingId', requireAuth, async (c) => {
  const { orm } = getDb();
  const { count } = await orm.recordedRide.deleteMany({
    where: { id: c.req.param('recordingId'), user_id: c.var.user.id },
  });
  if (!count) return c.json({ error: 'Recorded ride not found' }, 404);
  return c.json({ deleted: true });
});
