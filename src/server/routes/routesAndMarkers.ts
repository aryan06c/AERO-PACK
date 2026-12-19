import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { ApiEnv } from '../middleware/auth';
import { z } from 'zod';
import { getDb } from '../db/index';
import { assertRideMembership, requireAuth, writeAuditLog } from '../middleware/auth';
import {
  computeElevationGainM,
  computePolylineDistanceKm,
  generateTurnInstructions,
  parseGpxString,
  type LatLng,
} from '../utils/geo';

export const routesAndMarkersRouter = new Hono<ApiEnv>({ strict: false });

const routeUploadSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  gpxXml: z.string().optional(),
  points: z
    .array(
      z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        ele: z.number().optional(),
      })
    )
    .optional(),
  publishImmediately: z.boolean().default(true),
});

routesAndMarkersRouter.post('/:rideId/route', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isRideLeader && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only the Ride Leader can upload or edit routes' }, 403);
  }

  const parsed = routeUploadSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid route payload', details: parsed.error.flatten() }, 400);
  }

  let routeName = parsed.data.name || 'AeroPack Route';
  let points: LatLng[] = parsed.data.points || [];
  let sourceFormat: 'GPX' | 'GEOJSON' | 'CUSTOM' = 'CUSTOM';

  if (parsed.data.gpxXml) {
    const gpx = parseGpxString(parsed.data.gpxXml);
    if (gpx.points.length < 2) {
      return c.json({ error: 'GPX file must contain at least 2 valid track/route points' }, 400);
    }
    points = gpx.points;
    if (!parsed.data.name) routeName = gpx.name;
    sourceFormat = 'GPX';
  }

  if (points.length < 2) {
    return c.json({ error: 'Route must include at least 2 coordinates or a valid GPX XML string' }, 400);
  }

  const db = getDb();
  const now = new Date().toISOString();
  const totalDistKm = computePolylineDistanceKm(points);
  const elevGainM = computeElevationGainM(points);
  const turns = generateTurnInstructions(points);
  const geojsonStr = JSON.stringify({
    type: 'LineString',
    coordinates: points.map((p) => [p.lng, p.lat, p.ele ?? 0]),
  });
  const checksum = crypto.createHash('sha256').update(geojsonStr).digest('hex').slice(0, 16);

  const existingRoute = await db.query<{ id: string; current_version: number }>(
    'SELECT id, current_version FROM routes WHERE ride_id = $1 ORDER BY created_at DESC LIMIT 1',
    [rideId]
  );

  let routeId: string;
  let nextVersion = 1;

  if (existingRoute.rowCount > 0) {
    routeId = existingRoute.rows[0].id;
    nextVersion = Number(existingRoute.rows[0].current_version) + 1;
    await db.query(
      `UPDATE routes SET name = $1, source_format = $2, current_version = $3,
        published_version = CASE WHEN $4 = 1 THEN $3 ELSE published_version END,
        total_distance_km = $5, elevation_gain_m = $6, updated_at = $7
       WHERE id = $8`,
      [routeName, sourceFormat, nextVersion, parsed.data.publishImmediately ? 1 : 0, totalDistKm, elevGainM, now, routeId]
    );
  } else {
    routeId = crypto.randomUUID();
    await db.query(
      `INSERT INTO routes (id, ride_id, name, source_format, current_version, published_version, total_distance_km, elevation_gain_m, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 1, $5, $6, $7, $8, $9, $10)`,
      [routeId, rideId, routeName, sourceFormat, parsed.data.publishImmediately ? 1 : null, totalDistKm, elevGainM, c.var.user.id, now, now]
    );
  }

  const versionId = crypto.randomUUID();
  await db.query(
    `INSERT INTO route_versions (id, route_id, version_number, polyline_geojson, gpx_raw, turn_instructions, offline_package_size_bytes, checksum, is_published, published_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      versionId,
      routeId,
      nextVersion,
      geojsonStr,
      parsed.data.gpxXml ?? null,
      JSON.stringify(turns),
      Buffer.byteLength(geojsonStr) + 4096,
      checksum,
      parsed.data.publishImmediately ? 1 : 0,
      parsed.data.publishImmediately ? now : null,
      now,
    ]
  );

  await db.query('UPDATE rides SET active_route_id = $1, distance_km = $2, updated_at = $3 WHERE id = $4', [
    routeId,
    totalDistKm,
    now,
    rideId,
  ]);

  await writeAuditLog({ actorUserId: c.var.user.id, rideId, action: 'ROUTE_UPDATED', targetType: 'ROUTE', targetId: routeId, metadata: { version: nextVersion } });

  return c.json({
    routeId,
    versionNumber: nextVersion,
    checksum,
    totalDistanceKm: totalDistKm,
    elevationGainM: elevGainM,
    turnCount: turns.length,
    published: parsed.data.publishImmediately,
  }, 201);
});

routesAndMarkersRouter.get('/:rideId/route/package', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isMember && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Join the ride to download the offline route package' }, 403);
  }

  const db = getDb();
  const rideRes = await db.query('SELECT * FROM rides WHERE id = $1', [rideId]);
  if (rideRes.rowCount === 0) {
    return c.json({ error: 'Ride not found' }, 404);
  }

  const routeRes = await db.query<{
    id: string;
    name: string;
    current_version: number;
    published_version: number | null;
    total_distance_km: number;
    elevation_gain_m: number;
    version_id: string;
    version_number: number;
    polyline_geojson: string;
    turn_instructions: string;
    offline_package_size_bytes: number;
    checksum: string;
    published_at: string | null;
  }>(
    `SELECT rt.id, rt.name, rt.current_version, rt.published_version, rt.total_distance_km, rt.elevation_gain_m,
            rv.id as version_id, rv.version_number, rv.polyline_geojson, rv.turn_instructions,
            rv.offline_package_size_bytes, rv.checksum, rv.published_at
     FROM routes rt
     JOIN route_versions rv ON rv.route_id = rt.id
       AND rv.version_number = COALESCE(rt.published_version, rt.current_version)
     WHERE rt.ride_id = $1
     ORDER BY rt.updated_at DESC LIMIT 1`,
    [rideId]
  );

  const checkpoints = await db.query(
    'SELECT * FROM checkpoints WHERE ride_id = $1 ORDER BY sequence_order ASC',
    [rideId]
  );
  const markers = await db.query(
    'SELECT * FROM route_markers WHERE ride_id = $1 AND is_active = 1 ORDER BY created_at DESC',
    [rideId]
  );

  const rt = routeRes.rows[0];
  let geometry: { type: string; coordinates: number[][] } | null = null;
  let turns: unknown[] = [];
  if (rt) {
    geometry = typeof rt.polyline_geojson === 'string' ? JSON.parse(rt.polyline_geojson) : rt.polyline_geojson;
    turns = typeof rt.turn_instructions === 'string' ? JSON.parse(rt.turn_instructions) : rt.turn_instructions;
  }

  return c.json({
    downloadedAt: new Date().toISOString(),
    ride: rideRes.rows[0],
    route: rt
      ? {
          id: rt.id,
          name: rt.name,
          versionNumber: rt.version_number,
          totalDistanceKm: rt.total_distance_km,
          elevationGainM: rt.elevation_gain_m,
          checksum: rt.checksum,
          packageSizeBytes: rt.offline_package_size_bytes,
          publishedAt: rt.published_at,
          geometry,
          turnInstructions: turns,
        }
      : null,
    checkpoints: checkpoints.rows,
    markers: markers.rows,
  });
});

routesAndMarkersRouter.get('/:rideId/checkpoints', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const db = getDb();
  const rows = await db.query(
    'SELECT * FROM checkpoints WHERE ride_id = $1 ORDER BY sequence_order ASC',
    [rideId]
  );
  return c.json({ checkpoints: rows.rows });
});

const checkpointSchema = z.object({
  name: z.string().min(2).max(120),
  checkpointType: z.enum(['START', 'CHECKPOINT', 'WATER_STOP', 'FOOD_STOP', 'REST_AREA', 'FINISH']).default('CHECKPOINT'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  geofenceRadiusM: z.number().min(20).max(1000).default(100),
  distanceFromStartKm: z.number().min(0).max(2000),
  dwellSecondsRequired: z.number().int().min(0).max(600).default(5),
  targetEtaMinutes: z.number().int().min(0).max(10000).optional(),
  notes: z.string().max(300).optional(),
});

routesAndMarkersRouter.post('/:rideId/checkpoints', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isRideLeader && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only the Ride Leader can create checkpoints' }, 403);
  }
  const parsed = checkpointSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid checkpoint payload', details: parsed.error.flatten() }, 400);
  }
  const d = parsed.data;
  const db = getDb();
  const maxSeqRes = await db.query<{ max_seq: number | null }>('SELECT MAX(sequence_order) as max_seq FROM checkpoints WHERE ride_id = $1', [rideId]);
  const seq = Number(maxSeqRes.rows[0]?.max_seq ?? 0) + 1;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.query(
    `INSERT INTO checkpoints (id, ride_id, sequence_order, name, checkpoint_type, lat, lng, geofence_radius_m, distance_from_start_km, dwell_seconds_required, target_eta_minutes, notes, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [id, rideId, seq, d.name, d.checkpointType, d.lat, d.lng, d.geofenceRadiusM, d.distanceFromStartKm, d.dwellSecondsRequired, d.targetEtaMinutes ?? null, d.notes ?? null, now]
  );

  const created = await db.query('SELECT * FROM checkpoints WHERE id = $1', [id]);
  return c.json({ checkpoint: created.rows[0] }, 201);
});

const checkpointUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  checkpointType: z.enum(['START', 'CHECKPOINT', 'WATER_STOP', 'FOOD_STOP', 'REST_AREA', 'FINISH']).optional(),
  distanceFromStartKm: z.number().min(0).max(2000).optional(),
  notes: z.string().max(300).nullable().optional(),
});

routesAndMarkersRouter.patch('/:rideId/checkpoints/:checkpointId', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const checkpointId = String(c.req.param('checkpointId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isRideLeader && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only the Ride Leader can edit checkpoints' }, 403);
  }
  const parsed = checkpointUpdateSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid checkpoint update payload' }, 400);
  }
  const d = parsed.data;
  const db = getDb();
  await db.query(
    `UPDATE checkpoints SET
       name = COALESCE($1, name),
       checkpoint_type = COALESCE($2, checkpoint_type),
       distance_from_start_km = COALESCE($3, distance_from_start_km),
       notes = COALESCE($4, notes)
     WHERE id = $5 AND ride_id = $6`,
    [d.name ?? null, d.checkpointType ?? null, d.distanceFromStartKm ?? null, d.notes ?? null, checkpointId, rideId]
  );
  const updated = await db.query('SELECT * FROM checkpoints WHERE id = $1', [checkpointId]);
  return c.json({ checkpoint: updated.rows[0] });
});

routesAndMarkersRouter.delete('/:rideId/checkpoints/:checkpointId', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const checkpointId = String(c.req.param('checkpointId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isRideLeader && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only the Ride Leader can remove checkpoints' }, 403);
  }
  const db = getDb();
  await db.query('DELETE FROM checkpoints WHERE id = $1 AND ride_id = $2', [checkpointId, rideId]);
  return c.json({ removed: true });
});

routesAndMarkersRouter.get('/:rideId/markers', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const db = getDb();
  const rows = await db.query(
    `SELECT rm.*, u.full_name as created_by_name
     FROM route_markers rm
     JOIN users u ON u.id = rm.created_by
     WHERE rm.ride_id = $1 AND rm.is_active = 1
     ORDER BY rm.created_at DESC`,
    [rideId]
  );
  return c.json({ markers: rows.rows });
});

const markerSchema = z.object({
  category: z.enum([
    'POTHOLE',
    'DANGEROUS_JUNCTION',
    'SHARP_TURN',
    'ROAD_DAMAGE',
    'WATER_STOP',
    'FOOD_STOP',
    'REST_AREA',
    'NAVIGATION_INSTRUCTION',
    'HAZARD_OTHER',
  ]),
  severity: z.enum(['INFO', 'CAUTION', 'CRITICAL']).default('CAUTION'),
  title: z.string().min(2).max(120),
  description: z.string().max(400).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  distanceFromStartKm: z.number().min(0).max(2000).optional(),
});

routesAndMarkersRouter.post('/:rideId/markers', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isMember && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only ride members can report or place markers' }, 403);
  }

  const parsed = markerSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid marker payload', details: parsed.error.flatten() }, 400);
  }
  const d = parsed.data;
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.query(
    `INSERT INTO route_markers (id, ride_id, created_by, category, severity, title, description, lat, lng, distance_from_start_km, is_active, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, $11)`,
    [id, rideId, c.var.user.id, d.category, d.severity, d.title, d.description ?? null, d.lat, d.lng, d.distanceFromStartKm ?? null, now]
  );

  const created = await db.query(
    `SELECT rm.*, u.full_name as created_by_name FROM route_markers rm JOIN users u ON u.id = rm.created_by WHERE rm.id = $1`,
    [id]
  );
  return c.json({ marker: created.rows[0] }, 201);
});

routesAndMarkersRouter.delete('/:rideId/markers/:markerId', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const markerId = String(c.req.param('markerId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isRideLeader && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only the Ride Leader can remove route markers' }, 403);
  }
  const db = getDb();
  await db.query('UPDATE route_markers SET is_active = 0 WHERE id = $1 AND ride_id = $2', [markerId, rideId]);
  return c.json({ removed: true });
});
