import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth, requireRole, writeAuditLog, type AuthenticatedRequest } from '../middleware/auth.js';
import { getRealtimeStats } from '../realtime/hub.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('ADMIN'));

adminRouter.get('/overview', async (_req, res) => {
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

  res.json({
    stats: {
      registeredUsers: Number(usersRes.rows[0]?.cnt ?? 0),
      activeRides: Number(ridesRes.rows[0]?.cnt ?? 0),
      totalRides: Number(totalRidesRes.rows[0]?.cnt ?? 0),
      activeParticipations: Number(membersRes.rows[0]?.cnt ?? 0),
      openEmergencies: Number(sosOpenRes.rows[0]?.cnt ?? 0),
      realtime: getRealtimeStats(),
      dbDriver: db.driver,
    },
    rides: rides.rows,
    users: users.rows,
    incidents: incidents.rows,
  });
});

adminRouter.get('/logs', async (_req, res) => {
  const db = getDb();
  const logs = await db.query(
    `SELECT al.*, u.full_name as actor_name FROM audit_logs al LEFT JOIN users u ON u.id = al.actor_user_id ORDER BY al.created_at DESC LIMIT 100`
  );
  res.json({ logs: logs.rows });
});

adminRouter.patch('/users/:userId/role', async (req: AuthenticatedRequest, res) => {
  const userId = String(req.params.userId);
  const role = String(req.body?.role || '').toUpperCase();
  if (!['LEADER', 'MEMBER', 'ADMIN'].includes(role)) {
    res.status(400).json({ error: 'Invalid role' });
    return;
  }
  const db = getDb();
  await db.query('UPDATE users SET role = $1, updated_at = $2 WHERE id = $3', [role, new Date().toISOString(), userId]);
  await writeAuditLog({ actorUserId: req.user!.id, action: 'ADMIN_ROLE_UPDATED', targetType: 'USER', targetId: userId, metadata: { role } });
  res.json({ updated: true, role });
});
