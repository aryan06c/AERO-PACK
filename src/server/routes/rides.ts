import crypto from 'node:crypto';
import { Hono } from 'hono';
import type { ApiEnv } from '../middleware/auth';
import { z } from 'zod';
import { getDb } from '../db/index';
import { assertRideMembership, requireAuth, requireRole, writeAuditLog } from '../middleware/auth';
import { computePelotonSummary } from '../services/peloton';

export const ridesRouter = new Hono<ApiEnv>({ strict: false });

function generateRideCode(): string {
  return `AP-${Math.floor(1000 + Math.random() * 9000)}`;
}

ridesRouter.get('/', requireAuth, async (c) => {
  const db = getDb();
  const rows = await db.query(
    `SELECT r.*, u.full_name as leader_name,
      (SELECT COUNT(*) FROM ride_members rm2 WHERE rm2.ride_id = r.id AND rm2.left_at IS NULL) as participant_count,
      EXISTS(SELECT 1 FROM ride_members rm3 WHERE rm3.ride_id = r.id AND rm3.user_id = $1 AND rm3.left_at IS NULL) as is_member
     FROM rides r
     JOIN users u ON u.id = r.leader_id
     WHERE r.status != 'ARCHIVED'
     ORDER BY r.created_at DESC`,
    [c.var.user.id]
  );
  return c.json({ rides: rows.rows });
});

const createRideSchema = z.object({
  title: z.string().min(3).max(120),
  description: z.string().max(500).optional(),
  startLocationName: z.string().min(2).max(120),
  destinationName: z.string().min(2).max(120),
  startLat: z.number().optional(),
  startLng: z.number().optional(),
  destLat: z.number().optional(),
  destLng: z.number().optional(),
  distanceKm: z.number().min(1).max(2000),
  expectedDurationMin: z.number().int().min(10).max(10000),
  maxParticipants: z.number().int().min(2).max(500).default(100),
  rideCode: z.string().regex(/^AP-\d{4}$/).optional(),
});

ridesRouter.post('/', requireAuth, requireRole('LEADER', 'ADMIN'), async (c) => {
  const parsed = createRideSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid ride payload', details: parsed.error.flatten() }, 400);
  }
  const d = parsed.data;
  const db = getDb();
  const rideId = crypto.randomUUID();
  let rideCode = d.rideCode || generateRideCode();

  const codeCheck = await db.query('SELECT id FROM rides WHERE ride_code = $1', [rideCode]);
  if (codeCheck.rowCount > 0) {
    rideCode = generateRideCode();
  }

  const now = new Date().toISOString();
  await db.query(
    `INSERT INTO rides (id, ride_code, title, description, start_location_name, destination_name, start_lat, start_lng, dest_lat, dest_lng, distance_km, expected_duration_min, leader_id, status, max_participants, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'LOBBY', $14, $15, $16)`,
    [
      rideId,
      rideCode,
      d.title,
      d.description ?? null,
      d.startLocationName,
      d.destinationName,
      d.startLat ?? 18.5204,
      d.startLng ?? 73.8567,
      d.destLat ?? 18.9220,
      d.destLng ?? 72.8347,
      d.distanceKm,
      d.expectedDurationMin,
      c.var.user.id,
      d.maxParticipants,
      now,
      now,
    ]
  );

  // Add creator as LEADER member
  await db.query(
    `INSERT INTO ride_members (id, ride_id, user_id, role_in_ride, joined_at, readiness_gps, readiness_background_location, readiness_offline_route, readiness_bluetooth, readiness_voice, readiness_emergency_contact, peloton_status, location_sharing_enabled)
     VALUES ($1, $2, $3, 'LEADER', $4, 1, 1, 0, 0, 1, 1, 'READY', 1)`,
    [crypto.randomUUID(), rideId, c.var.user.id, now]
  );

  await writeAuditLog({ actorUserId: c.var.user.id, rideId, action: 'RIDE_CREATED', targetType: 'RIDE', targetId: rideId, metadata: { rideCode } });

  const rideRes = await db.query('SELECT * FROM rides WHERE id = $1', [rideId]);
  return c.json({ ride: rideRes.rows[0] }, 201);
});

ridesRouter.post('/join', requireAuth, async (c) => {
  const code = String((await c.req.json<{ rideCode?: unknown }>())?.rideCode || '').trim().toUpperCase();
  if (!code) {
    return c.json({ error: 'Invitation rideCode is required (e.g. AP-7021)' }, 400);
  }
  const db = getDb();
  const rideRes = await db.query<{ id: string; status: string; max_participants: number; leader_id: string }>(
    'SELECT id, status, max_participants, leader_id FROM rides WHERE UPPER(ride_code) = $1',
    [code]
  );
  if (rideRes.rowCount === 0) {
    return c.json({ error: `No ride found with invitation code ${code}` }, 404);
  }
  const ride = rideRes.rows[0];
  if (ride.status === 'ENDED' || ride.status === 'ARCHIVED') {
    return c.json({ error: 'Cannot join an ended or archived ride' }, 400);
  }

  const existing = await db.query(
    'SELECT id FROM ride_members WHERE ride_id = $1 AND user_id = $2 AND left_at IS NULL',
    [ride.id, c.var.user.id]
  );
  if (existing.rowCount === 0) {
    const countRes = await db.query<{ cnt: number | string }>(
      'SELECT COUNT(*) as cnt FROM ride_members WHERE ride_id = $1 AND left_at IS NULL',
      [ride.id]
    );
    if (Number(countRes.rows[0]?.cnt ?? 0) >= ride.max_participants) {
      return c.json({ error: 'Ride has reached maximum participant capacity' }, 409);
    }

    const userRes = await db.query<{ emergency_contact_phone: string | null }>(
      'SELECT emergency_contact_phone FROM users WHERE id = $1',
      [c.var.user.id]
    );
    const hasEmg = Boolean(userRes.rows[0]?.emergency_contact_phone);

    await db.query(
      `INSERT INTO ride_members (id, ride_id, user_id, role_in_ride, joined_at, readiness_emergency_contact, peloton_status, location_sharing_enabled)
       VALUES ($1, $2, $3, $4, $5, $6, 'READY', 1)
       ON CONFLICT (ride_id, user_id) DO UPDATE SET left_at = NULL`,
      [
        crypto.randomUUID(),
        ride.id,
        c.var.user.id,
        ride.leader_id === c.var.user.id ? 'LEADER' : 'MEMBER',
        new Date().toISOString(),
        hasEmg ? 1 : 0,
      ]
    );
    await writeAuditLog({ actorUserId: c.var.user.id, rideId: ride.id, action: 'RIDE_JOINED', targetType: 'RIDE', targetId: ride.id });
  }

  const fullRide = await db.query('SELECT * FROM rides WHERE id = $1', [ride.id]);
  return c.json({ joined: true, ride: fullRide.rows[0] });
});

ridesRouter.get('/:rideId', requireAuth, async (c) => {
  const { rideId } = c.req.param();
  const db = getDb();
  const rideRes = await db.query(
    `SELECT r.*, u.full_name as leader_name, u.phone as leader_phone,
      (SELECT COUNT(*) FROM ride_members rm WHERE rm.ride_id = r.id AND rm.left_at IS NULL) as participant_count
     FROM rides r
     JOIN users u ON u.id = r.leader_id
     WHERE r.id = $1`,
    [rideId]
  );
  if (rideRes.rowCount === 0) {
    return c.json({ error: 'Ride not found' }, 404);
  }

  const membership = await db.query(
    'SELECT * FROM ride_members WHERE ride_id = $1 AND user_id = $2 AND left_at IS NULL',
    [rideId, c.var.user.id]
  );

  const routeRes = await db.query(
    `SELECT rt.id, rt.name, rt.current_version, rt.published_version, rt.total_distance_km, rt.elevation_gain_m,
            rv.offline_package_size_bytes, rv.checksum, rv.published_at
     FROM routes rt
     LEFT JOIN route_versions rv ON rv.route_id = rt.id AND rv.version_number = COALESCE(rt.published_version, rt.current_version)
     WHERE rt.ride_id = $1
     ORDER BY rt.updated_at DESC LIMIT 1`,
    [rideId]
  );

  return c.json({
    ride: rideRes.rows[0],
    myMembership: membership.rows[0] ?? null,
    activeRoute: routeRes.rows[0] ?? null,
  });
});

ridesRouter.get('/:rideId/participants', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isMember && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only ride participants can view member details' }, 403);
  }
  const db = getDb();
  const rows = await db.query(
    `SELECT rm.*, u.full_name, u.email, u.phone, u.role as account_role, u.emergency_contact_phone
     FROM ride_members rm
     JOIN users u ON u.id = rm.user_id
     WHERE rm.ride_id = $1 AND rm.left_at IS NULL
     ORDER BY CASE rm.role_in_ride WHEN 'LEADER' THEN 0 WHEN 'SWEEP' THEN 1 WHEN 'MEDIC' THEN 2 ELSE 3 END, u.full_name ASC`,
    [rideId]
  );
  return c.json({ participants: rows.rows });
});

const readinessSchema = z.object({
  gps: z.boolean().optional(),
  backgroundLocation: z.boolean().optional(),
  offlineRoute: z.boolean().optional(),
  bluetooth: z.boolean().optional(),
  voice: z.boolean().optional(),
  emergencyContact: z.boolean().optional(),
});

ridesRouter.patch('/:rideId/readiness', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const parsed = readinessSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid readiness payload' }, 400);
  }
  const d = parsed.data;
  const db = getDb();
  await db.query(
    `UPDATE ride_members SET
      readiness_gps = COALESCE($1, readiness_gps),
      readiness_background_location = COALESCE($2, readiness_background_location),
      readiness_offline_route = COALESCE($3, readiness_offline_route),
      readiness_bluetooth = COALESCE($4, readiness_bluetooth),
      readiness_voice = COALESCE($5, readiness_voice),
      readiness_emergency_contact = COALESCE($6, readiness_emergency_contact)
     WHERE ride_id = $7 AND user_id = $8`,
    [
      d.gps === undefined ? null : d.gps ? 1 : 0,
      d.backgroundLocation === undefined ? null : d.backgroundLocation ? 1 : 0,
      d.offlineRoute === undefined ? null : d.offlineRoute ? 1 : 0,
      d.bluetooth === undefined ? null : d.bluetooth ? 1 : 0,
      d.voice === undefined ? null : d.voice ? 1 : 0,
      d.emergencyContact === undefined ? null : d.emergencyContact ? 1 : 0,
      rideId,
      c.var.user.id,
    ]
  );
  const updated = await db.query('SELECT * FROM ride_members WHERE ride_id = $1 AND user_id = $2', [rideId, c.var.user.id]);
  return c.json({ membership: updated.rows[0] ?? null });
});

ridesRouter.patch('/:rideId/status', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const status = String((await c.req.json<{ status?: unknown }>())?.status || '').toUpperCase();
  if (!['LOBBY', 'ACTIVE', 'PAUSED', 'ENDED'].includes(status)) {
    return c.json({ error: 'Invalid ride status' }, 400);
  }

  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isRideLeader && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only the Ride Leader can change ride status' }, 403);
  }

  const db = getDb();
  const now = new Date().toISOString();
  if (status === 'ACTIVE') {
    await db.query(
      `UPDATE rides SET status = 'ACTIVE', started_at = COALESCE(started_at, $1), updated_at = $1 WHERE id = $2`,
      [now, rideId]
    );
  } else if (status === 'ENDED') {
    await db.query(
      `UPDATE rides SET status = 'ENDED', ended_at = $1, updated_at = $1 WHERE id = $2`,
      [now, rideId]
    );
    // Privacy safeguard: stop ride-location sharing when ride ends
    await db.query(`UPDATE ride_members SET location_sharing_enabled = 0 WHERE ride_id = $1`, [rideId]);
  } else {
    await db.query(`UPDATE rides SET status = $1, updated_at = $2 WHERE id = $3`, [status, now, rideId]);
  }

  await writeAuditLog({ actorUserId: c.var.user.id, rideId, action: `RIDE_STATUS_${status}`, targetType: 'RIDE', targetId: rideId });

  const updated = await db.query('SELECT * FROM rides WHERE id = $1', [rideId]);
  return c.json({ ride: updated.rows[0] });
});

const editRideSchema = z.object({
  title: z.string().min(3).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  startLocationName: z.string().min(2).max(120).optional(),
  destinationName: z.string().min(2).max(120).optional(),
  distanceKm: z.number().min(1).max(2000).optional(),
  expectedDurationMin: z.number().int().min(10).max(10000).optional(),
});

ridesRouter.patch('/:rideId', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isRideLeader && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only the Ride Leader can edit ride information' }, 403);
  }
  const parsed = editRideSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid ride update payload', details: parsed.error.flatten() }, 400);
  }
  const d = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();
  await db.query(
    `UPDATE rides SET
       title = COALESCE($1, title),
       description = COALESCE($2, description),
       start_location_name = COALESCE($3, start_location_name),
       destination_name = COALESCE($4, destination_name),
       distance_km = COALESCE($5, distance_km),
       expected_duration_min = COALESCE($6, expected_duration_min),
       updated_at = $7
     WHERE id = $8`,
    [
      d.title ?? null,
      d.description ?? null,
      d.startLocationName ?? null,
      d.destinationName ?? null,
      d.distanceKm ?? null,
      d.expectedDurationMin ?? null,
      now,
      rideId,
    ]
  );
  const updated = await db.query('SELECT * FROM rides WHERE id = $1', [rideId]);
  return c.json({ ride: updated.rows[0] });
});

ridesRouter.get('/:rideId/peloton', requireAuth, async (c) => {
  const rideId = String(c.req.param('rideId'));
  const check = await assertRideMembership(rideId, c.var.user.id);
  if (!check.isMember && c.var.user.role !== 'ADMIN') {
    return c.json({ error: 'Only authorized ride members can view peloton positions' }, 403);
  }
  const summary = await computePelotonSummary(rideId);
  return c.json(summary);
});
