import { Hono } from 'hono';
import type { ApiEnv } from '../middleware/auth';
import { getDb } from '../db/index';
import { requireAuth, requireRole, writeAuditLog } from '../middleware/auth';

export const adminRouter = new Hono<ApiEnv>({ strict: false });

adminRouter.use(requireAuth, requireRole('ADMIN'));

adminRouter.get('/overview', async (c) => {
  const db = getDb();
  const usersRes = await db.query<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM users');
  const ridesRes = await db.query<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM rides WHERE status = 'ACTIVE'`);
  const totalRidesRes = await db.query<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM rides');
  const membersRes = await db.query<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM ride_members WHERE left_at IS NULL');
  const sosOpenRes = await db.query<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM sos_requests WHERE status != 'RESOLVED'`);

  const rides = await db.query(
    `SELECT r.id, r.ride_code, r.title, r.status, r.distance_km, u.full_name as leader_name,
      (SELECT COUNT(*) FROM ride_members rm WHERE rm.ride_id = r.id AND rm.left_at IS NULL) as participants
     FROM rides r JOIN users u ON u.id = r.leader_id ORDER BY r.created_at DESC LIMIT 20`
  );

  const users = await db.query(
    `SELECT id, email, phone, full_name, role, is_verified, permissions_onboarded, created_at FROM users ORDER BY created_at DESC LIMIT 50`
  );

  // Protect private rider locations: admin overview exposes only incident status & timestamps, not routine rider GPS streams
  const incidents = await db.query(
    `SELECT sr.id, sr.ride_id, sr.status, sr.reason, sr.triggered_at, sr.acknowledged_at, sr.resolved_at, u.full_name as rider_name
     FROM sos_requests sr JOIN users u ON u.id = sr.rider_id ORDER BY sr.server_received_at DESC LIMIT 25`
  );

  return c.json({
    stats: {
      registeredUsers: Number(usersRes.rows[0]?.cnt ?? 0),
      activeRides: Number(ridesRes.rows[0]?.cnt ?? 0),
      totalRides: Number(totalRidesRes.rows[0]?.cnt ?? 0),
      activeParticipations: Number(membersRes.rows[0]?.cnt ?? 0),
      openEmergencies: Number(sosOpenRes.rows[0]?.cnt ?? 0),
      dbDriver: 'postgresql',
    },
    rides: rides.rows,
    users: users.rows,
    incidents: incidents.rows,
  });
});

adminRouter.get('/logs', async (c) => {
  const db = getDb();
  const logs = await db.query(
    `SELECT al.*, u.full_name as actor_name FROM audit_logs al LEFT JOIN users u ON u.id = al.actor_user_id ORDER BY al.created_at DESC LIMIT 100`
  );
  return c.json({ logs: logs.rows });
});

adminRouter.patch('/users/:userId/role', async (c) => {
  const userId = String(c.req.param('userId'));
  const role = String((await c.req.json<{ role?: unknown }>())?.role || '').toUpperCase();
  if (!['LEADER', 'MEMBER', 'ADMIN'].includes(role)) {
    return c.json({ error: 'Invalid role' }, 400);
  }
  const db = getDb();
  await db.query('UPDATE users SET role = $1, updated_at = $2 WHERE id = $3', [role, new Date().toISOString(), userId]);
  await writeAuditLog({ actorUserId: c.var.user.id, action: 'ADMIN_ROLE_UPDATED', targetType: 'USER', targetId: userId, metadata: { role } });
  return c.json({ updated: true, role });
});
