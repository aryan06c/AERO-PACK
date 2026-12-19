import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { assertRideMembership, requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { publishToRideTopic } from '../realtime/hub.js';
import { computePelotonSummary } from '../services/peloton.js';
import { haversineMeters, projectOntoRoute, type LatLng } from '../utils/geo.js';

export const telemetryRouter = Router();

const locationSampleSchema = z.object({
  idempotencyKey: z.string().min(4).max(120).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(5000).optional(),
  speedMps: z.number().min(0).max(60).optional(),
  headingDeg: z.number().min(0).max(360).optional(),
  altitudeM: z.number().optional(),
  trackingMode: z.enum(['NORMAL', 'APPROACHING_CHECKPOINT', 'APPROACHING_TURN', 'FRAGMENTED', 'STOPPED', 'BATTERY_SAVER', 'SOS']).default('NORMAL'),
  source: z.enum(['GPS', 'SIMULATED']).default('GPS'),
  recordedAt: z.string(),
});

const batchSchema = z.object({
  samples: z.array(locationSampleSchema).min(1).max(100),
  deviceStatus: z
    .object({
      batteryPct: z.number().int().min(0).max(100).optional(),
      isCharging: z.boolean().optional(),
      connectivity: z.enum(['ONLINE', 'POOR', 'OFFLINE']).default('ONLINE'),
      networkType: z.string().max(20).optional(),
      blePeersNearby: z.number().int().min(0).max(200).optional(),
      gpsMode: z.string().max(40).optional(),
      bytesSentSession: z.number().int().min(0).optional(),
      bytesReceivedSession: z.number().int().min(0).optional(),
    })
    .optional(),
});

async function getActiveRoutePoints(rideId: string): Promise<LatLng[]> {
  const db = getDb();
  const routeRes = await db.query<{ polyline_geojson: string }>(
    `SELECT rv.polyline_geojson
     FROM routes rt
     JOIN route_versions rv ON rv.route_id = rt.id
       AND rv.version_number = COALESCE(rt.published_version, rt.current_version)
     WHERE rt.ride_id = $1
     ORDER BY rt.updated_at DESC LIMIT 1`,
    [rideId]
  );
  if (routeRes.rowCount === 0) return [];
  const parsed =
    typeof routeRes.rows[0].polyline_geojson === 'string'
      ? JSON.parse(routeRes.rows[0].polyline_geojson)
      : routeRes.rows[0].polyline_geojson;
  const coords = (parsed?.coordinates ?? []) as number[][];
  return coords.map((c) => ({ lng: c[0], lat: c[1], ele: c[2] }));
}

telemetryRouter.post('/:rideId/locations/batch', requireAuth, async (req: AuthenticatedRequest, res) => {
  const rideId = String(req.params.rideId);
  const check = await assertRideMembership(rideId, req.user!.id);
  if (!check.isMember) {
    res.status(403).json({ error: 'Only ride participants can submit telemetry' });
    return;
  }

  const parsed = batchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid telemetry batch', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const rideRes = await db.query<{ status: string }>('SELECT status FROM rides WHERE id = $1', [rideId]);
  if (rideRes.rows[0]?.status === 'ENDED') {
    res.status(400).json({ error: 'Ride has ended; location sharing is disabled' });
    return;
  }

  const routePoints = await getActiveRoutePoints(rideId);
  const samples = [...parsed.data.samples].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
  );

  let insertedHistory = 0;
  for (const s of samples) {
    const idem = s.idempotencyKey || `${rideId}:${req.user!.id}:${s.recordedAt}`;
    const existing = await db.query('SELECT id FROM location_history WHERE idempotency_key = $1', [idem]);
    if (existing.rowCount === 0) {
      await db.query(
        `INSERT INTO location_history (ride_id, user_id, lat, lng, accuracy_m, speed_mps, heading_deg, source, idempotency_key, recorded_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [rideId, req.user!.id, s.lat, s.lng, s.accuracyM ?? null, s.speedMps ?? null, s.headingDeg ?? null, s.source, idem, s.recordedAt]
      );
      insertedHistory++;
    }
  }

  const latest = samples[samples.length - 1];
  const proj = projectOntoRoute({ lat: latest.lat, lng: latest.lng }, routePoints);
  const now = new Date().toISOString();

  await db.query(
    `INSERT INTO rider_locations (ride_id, user_id, lat, lng, accuracy_m, speed_mps, heading_deg, altitude_m, route_progress_pct, distance_from_route_m, tracking_mode, source, recorded_at, received_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     ON CONFLICT (ride_id, user_id) DO UPDATE SET
       lat = EXCLUDED.lat,
       lng = EXCLUDED.lng,
       accuracy_m = EXCLUDED.accuracy_m,
       speed_mps = EXCLUDED.speed_mps,
       heading_deg = EXCLUDED.heading_deg,
       altitude_m = EXCLUDED.altitude_m,
       route_progress_pct = EXCLUDED.route_progress_pct,
       distance_from_route_m = EXCLUDED.distance_from_route_m,
       tracking_mode = EXCLUDED.tracking_mode,
       source = EXCLUDED.source,
       recorded_at = EXCLUDED.recorded_at,
       received_at = EXCLUDED.received_at`,
    [
      rideId,
      req.user!.id,
      latest.lat,
      latest.lng,
      latest.accuracyM ?? null,
      latest.speedMps ?? null,
      latest.headingDeg ?? null,
      latest.altitudeM ?? null,
      proj.progressPct,
      proj.distanceFromRouteM,
      latest.trackingMode,
      latest.source,
      latest.recordedAt,
      now,
    ]
  );

  if (parsed.data.deviceStatus) {
    const ds = parsed.data.deviceStatus;
    await db.query(
      `INSERT INTO device_status (ride_id, user_id, battery_pct, is_charging, connectivity, network_type, ble_peers_nearby, gps_mode, bytes_sent_session, bytes_received_session, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (ride_id, user_id) DO UPDATE SET
         battery_pct = COALESCE(EXCLUDED.battery_pct, device_status.battery_pct),
         is_charging = COALESCE(EXCLUDED.is_charging, device_status.is_charging),
         connectivity = EXCLUDED.connectivity,
         network_type = COALESCE(EXCLUDED.network_type, device_status.network_type),
         ble_peers_nearby = COALESCE(EXCLUDED.ble_peers_nearby, device_status.ble_peers_nearby),
         gps_mode = COALESCE(EXCLUDED.gps_mode, device_status.gps_mode),
         bytes_sent_session = COALESCE(EXCLUDED.bytes_sent_session, device_status.bytes_sent_session),
         bytes_received_session = COALESCE(EXCLUDED.bytes_received_session, device_status.bytes_received_session),
         updated_at = EXCLUDED.updated_at`,
      [
        rideId,
        req.user!.id,
        ds.batteryPct ?? null,
        ds.isCharging === undefined ? null : ds.isCharging ? 1 : 0,
        ds.connectivity,
        ds.networkType ?? null,
        ds.blePeersNearby ?? 0,
        ds.gpsMode ?? latest.trackingMode,
        ds.bytesSentSession ?? 0,
        ds.bytesReceivedSession ?? 0,
        now,
      ]
    );
  }

  const summary = await computePelotonSummary(rideId);
  const mySnapshot = summary.riders.find((r) => r.userId === req.user!.id);
  publishToRideTopic(rideId, 'locations', 'RIDER_LOCATION_UPDATED', mySnapshot ?? { userId: req.user!.id, lat: latest.lat, lng: latest.lng });
  publishToRideTopic(rideId, 'peloton', 'PELOTON_SUMMARY', {
    activeRiders: summary.activeRiders,
    fallingBehindRiders: summary.fallingBehindRiders,
    offlineRiders: summary.offlineRiders,
    fragmentationSpreadM: summary.fragmentationSpreadM,
  });

  res.json({
    accepted: samples.length,
    insertedHistory,
    routeProgressPct: proj.progressPct,
    distanceFromRouteM: proj.distanceFromRouteM,
  });
});

const arrivalSchema = z.object({
  idempotencyKey: z.string().min(4).max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  arrivedAt: z.string(),
  dwellSeconds: z.number().int().min(0).max(3600).default(10),
  observationCount: z.number().int().min(1).max(100).default(2),
});

async function recordCheckpointArrival(params: {
  rideId: string;
  checkpointId: string;
  userId: string;
  data: z.infer<typeof arrivalSchema>;
}): Promise<{ status: 'RECORDED' | 'DUPLICATE' | 'OUT_OF_GEOFENCE'; arrival?: Record<string, unknown>; distanceM?: number }> {
  const db = getDb();
  const cpRes = await db.query<{ id: string; lat: number; lng: number; geofence_radius_m: number; dwell_seconds_required: number }>(
    'SELECT id, lat, lng, geofence_radius_m, dwell_seconds_required FROM checkpoints WHERE id = $1 AND ride_id = $2',
    [params.checkpointId, params.rideId]
  );
  if (cpRes.rowCount === 0) {
    throw new Error('Checkpoint not found');
  }
  const cp = cpRes.rows[0];
  const distanceM = Math.round(haversineMeters({ lat: params.data.lat, lng: params.data.lng }, { lat: Number(cp.lat), lng: Number(cp.lng) }));

  // Geofence validation (allow slight GPS buffer +60m)
  if (distanceM > Number(cp.geofence_radius_m) + 60) {
    return { status: 'OUT_OF_GEOFENCE', distanceM };
  }

  // Duplicate check by (checkpoint_id, user_id) or idempotencyKey
  const existing = await db.query(
    'SELECT * FROM checkpoint_arrivals WHERE (checkpoint_id = $1 AND user_id = $2) OR idempotency_key = $3 LIMIT 1',
    [params.checkpointId, params.userId, params.data.idempotencyKey]
  );
  if (existing.rowCount > 0) {
    return { status: 'DUPLICATE', arrival: existing.rows[0] };
  }

  // Server-authoritative ranking by arrival timestamp
  const rankRes = await db.query<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM checkpoint_arrivals WHERE checkpoint_id = $1 AND arrived_at <= $2',
    [params.checkpointId, params.data.arrivedAt]
  );
  const rankPosition = Number(rankRes.rows[0]?.cnt ?? 0) + 1;
  const arrivalId = crypto.randomUUID();
  const verified = params.data.dwellSeconds >= Number(cp.dwell_seconds_required) || params.data.observationCount >= 2;

  await db.query(
    `INSERT INTO checkpoint_arrivals (id, idempotency_key, ride_id, checkpoint_id, user_id, arrived_at, dwell_seconds, observation_count, rank_position, verified, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      arrivalId,
      params.data.idempotencyKey,
      params.rideId,
      params.checkpointId,
      params.userId,
      params.data.arrivedAt,
      params.data.dwellSeconds,
      params.data.observationCount,
      rankPosition,
      verified ? 1 : 0,
      new Date().toISOString(),
    ]
  );

  // Recompute authoritative rank order for this checkpoint
  const ordered = await db.query<{ id: string }>(
    'SELECT id FROM checkpoint_arrivals WHERE checkpoint_id = $1 ORDER BY arrived_at ASC, created_at ASC',
    [params.checkpointId]
  );
  for (let idx = 0; idx < ordered.rows.length; idx++) {
    await db.query('UPDATE checkpoint_arrivals SET rank_position = $1 WHERE id = $2', [idx + 1, ordered.rows[idx].id]);
  }

  const finalRow = await db.query('SELECT * FROM checkpoint_arrivals WHERE id = $1', [arrivalId]);
  publishToRideTopic(params.rideId, 'checkpoints', 'CHECKPOINT_ARRIVAL', finalRow.rows[0]);
  return { status: 'RECORDED', arrival: finalRow.rows[0], distanceM };
}

telemetryRouter.post('/:rideId/checkpoints/:checkpointId/arrive', requireAuth, async (req: AuthenticatedRequest, res) => {
  const rideId = String(req.params.rideId);
  const checkpointId = String(req.params.checkpointId);
  const check = await assertRideMembership(rideId, req.user!.id);
  if (!check.isMember) {
    res.status(403).json({ error: 'Only ride participants can check in at checkpoints' });
    return;
  }

  const parsed = arrivalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid checkpoint arrival payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const result = await recordCheckpointArrival({
      rideId,
      checkpointId,
      userId: req.user!.id,
      data: parsed.data,
    });
    if (result.status === 'OUT_OF_GEOFENCE') {
      res.status(422).json({ error: 'Rider is outside checkpoint geofence', distanceM: result.distanceM });
      return;
    }
    res.status(result.status === 'RECORDED' ? 201 : 200).json(result);
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

telemetryRouter.get('/:rideId/leaderboard', requireAuth, async (req: AuthenticatedRequest, res) => {
  const rideId = String(req.params.rideId);
  const db = getDb();

  const rideRes = await db.query<{ distance_km: number; title: string }>('SELECT distance_km, title FROM rides WHERE id = $1', [rideId]);
  if (rideRes.rowCount === 0) {
    res.status(404).json({ error: 'Ride not found' });
    return;
  }
  const totalDistanceKm = Number(rideRes.rows[0].distance_km || 0);

  const checkpointsRes = await db.query<{
    id: string;
    sequence_order: number;
    name: string;
    checkpoint_type: string;
    distance_from_start_km: number;
    lat: number;
    lng: number;
    geofence_radius_m: number;
  }>('SELECT * FROM checkpoints WHERE ride_id = $1 ORDER BY sequence_order ASC', [rideId]);

  const arrivalsRes = await db.query<{
    id: string;
    checkpoint_id: string;
    user_id: string;
    full_name: string;
    role_in_ride: string;
    arrived_at: string;
    dwell_seconds: number;
    rank_position: number;
    verified: number | boolean;
  }>(
    `SELECT ca.*, u.full_name, COALESCE(rm.role_in_ride, 'MEMBER') as role_in_ride
     FROM checkpoint_arrivals ca
     JOIN users u ON u.id = ca.user_id
     LEFT JOIN ride_members rm ON rm.ride_id = ca.ride_id AND rm.user_id = ca.user_id
     WHERE ca.ride_id = $1
     ORDER BY ca.rank_position ASC, ca.arrived_at ASC`,
    [rideId]
  );

  const membersRes = await db.query<{ user_id: string; full_name: string; role_in_ride: string }>(
    `SELECT rm.user_id, u.full_name, rm.role_in_ride
     FROM ride_members rm JOIN users u ON u.id = rm.user_id
     WHERE rm.ride_id = $1 AND rm.left_at IS NULL`,
    [rideId]
  );

  const checkpoints = checkpointsRes.rows;
  const totalCheckpoints = checkpoints.length;

  // Per-rider overall progress & next checkpoint calculation
  const riderSummary = membersRes.rows.map((m) => {
    const riderArrivals = arrivalsRes.rows.filter((a) => a.user_id === m.user_id);
    const completedIds = new Set(riderArrivals.map((a) => a.checkpoint_id));
    const completedCount = completedIds.size;
    const lastCompletedCp = [...checkpoints].reverse().find((cp) => completedIds.has(cp.id));
    const nextCheckpoint = checkpoints.find((cp) => !completedIds.has(cp.id)) ?? null;
    const coveredKm = lastCompletedCp ? Number(lastCompletedCp.distance_from_start_km) : 0;
    const remainingDistanceKm = Math.max(0, Math.round((totalDistanceKm - coveredKm) * 10) / 10);
    const latestArrivalAt = riderArrivals.length > 0 ? riderArrivals[riderArrivals.length - 1].arrived_at : null;

    return {
      userId: m.user_id,
      fullName: m.full_name,
      roleInRide: m.role_in_ride,
      completedCheckpoints: completedCount,
      totalCheckpoints,
      completionPct: totalCheckpoints > 0 ? Math.round((completedCount / totalCheckpoints) * 100) : 0,
      nextCheckpoint: nextCheckpoint ? { id: nextCheckpoint.id, name: nextCheckpoint.name, distanceKm: nextCheckpoint.distance_from_start_km } : null,
      remainingDistanceKm,
      latestArrivalAt,
    };
  });

  riderSummary.sort((a, b) => {
    if (b.completedCheckpoints !== a.completedCheckpoints) return b.completedCheckpoints - a.completedCheckpoints;
    if (a.latestArrivalAt && b.latestArrivalAt) return a.latestArrivalAt.localeCompare(b.latestArrivalAt);
    return a.latestArrivalAt ? -1 : b.latestArrivalAt ? 1 : a.fullName.localeCompare(b.fullName);
  });

  const rankedOverall = riderSummary.map((r, idx) => ({ rank: idx + 1, ...r }));

  const byCheckpoint = checkpoints.map((cp) => ({
    checkpoint: cp,
    arrivals: arrivalsRes.rows
      .filter((a) => a.checkpoint_id === cp.id)
      .map((a) => ({
        id: a.id,
        userId: a.user_id,
        fullName: a.full_name,
        roleInRide: a.role_in_ride,
        arrivedAt: a.arrived_at,
        dwellSeconds: a.dwell_seconds,
        rank: a.rank_position,
        verified: Boolean(a.verified),
      })),
  }));

  res.json({
    rideId,
    totalDistanceKm,
    overallRankings: rankedOverall,
    checkpoints: byCheckpoint,
  });
});

// Unified offline-first synchronization endpoint with idempotency keys
const syncQueueSchema = z.object({
  events: z.array(
    z.object({
      idempotencyKey: z.string().min(4).max(120),
      eventType: z.enum(['CHECKPOINT_ARRIVAL', 'HAZARD_REPORT', 'LOCATION_POINT']),
      clientCreatedAt: z.string(),
      payload: z.record(z.unknown()),
    })
  ),
});

telemetryRouter.post('/:rideId/sync', requireAuth, async (req: AuthenticatedRequest, res) => {
  const rideId = String(req.params.rideId);
  const check = await assertRideMembership(rideId, req.user!.id);
  if (!check.isMember) {
    res.status(403).json({ error: 'Only ride members can sync ride events' });
    return;
  }

  const parsed = syncQueueSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sync batch', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const results: Array<{ idempotencyKey: string; status: 'SYNCED' | 'DUPLICATE' | 'REJECTED'; detail?: string }> = [];

  for (const ev of parsed.data.events) {
    const seen = await db.query('SELECT id FROM ride_events WHERE idempotency_key = $1', [ev.idempotencyKey]);
    if (seen.rowCount > 0) {
      results.push({ idempotencyKey: ev.idempotencyKey, status: 'DUPLICATE' });
      continue;
    }

    try {
      if (ev.eventType === 'CHECKPOINT_ARRIVAL') {
        const cpId = String(ev.payload.checkpointId || '');
        const cpRes = await recordCheckpointArrival({
          rideId,
          checkpointId: cpId,
          userId: req.user!.id,
          data: {
            idempotencyKey: ev.idempotencyKey,
            lat: Number(ev.payload.lat),
            lng: Number(ev.payload.lng),
            arrivedAt: String(ev.payload.arrivedAt || ev.clientCreatedAt),
            dwellSeconds: Number(ev.payload.dwellSeconds ?? 10),
            observationCount: Number(ev.payload.observationCount ?? 2),
          },
        });
        if (cpRes.status === 'OUT_OF_GEOFENCE') {
          results.push({ idempotencyKey: ev.idempotencyKey, status: 'REJECTED', detail: 'Outside geofence' });
          continue;
        }
      } else if (ev.eventType === 'HAZARD_REPORT') {
        const mkId = crypto.randomUUID();
        await db.query(
          `INSERT INTO route_markers (id, ride_id, created_by, category, severity, title, description, lat, lng, is_active, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, $10)`,
          [
            mkId,
            rideId,
            req.user!.id,
            String(ev.payload.category || 'HAZARD_OTHER'),
            String(ev.payload.severity || 'CAUTION'),
            String(ev.payload.title || 'Rider Hazard Report'),
            ev.payload.description ? String(ev.payload.description) : null,
            Number(ev.payload.lat),
            Number(ev.payload.lng),
            ev.clientCreatedAt,
          ]
        );
        publishToRideTopic(rideId, 'alerts', 'MARKER_ADDED', { id: mkId, title: ev.payload.title, lat: ev.payload.lat, lng: ev.payload.lng });
      } else if (ev.eventType === 'LOCATION_POINT') {
        await db.query(
          `INSERT INTO location_history (ride_id, user_id, lat, lng, accuracy_m, speed_mps, heading_deg, source, idempotency_key, recorded_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (idempotency_key) DO NOTHING`,
          [
            rideId,
            req.user!.id,
            Number(ev.payload.lat),
            Number(ev.payload.lng),
            ev.payload.accuracyM ? Number(ev.payload.accuracyM) : null,
            ev.payload.speedMps ? Number(ev.payload.speedMps) : null,
            ev.payload.headingDeg ? Number(ev.payload.headingDeg) : null,
            String(ev.payload.source || 'GPS'),
            ev.idempotencyKey,
            ev.clientCreatedAt,
          ]
        );
      }

      await db.query(
        `INSERT INTO ride_events (id, idempotency_key, ride_id, user_id, event_type, payload, client_created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [crypto.randomUUID(), ev.idempotencyKey, rideId, req.user!.id, ev.eventType, JSON.stringify(ev.payload), ev.clientCreatedAt]
      );
      results.push({ idempotencyKey: ev.idempotencyKey, status: 'SYNCED' });
    } catch (err) {
      results.push({ idempotencyKey: ev.idempotencyKey, status: 'REJECTED', detail: (err as Error).message });
    }
  }

  res.json({ results });
});
