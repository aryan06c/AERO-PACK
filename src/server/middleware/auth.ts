import type { MiddlewareHandler } from 'hono';
import jwt from 'jsonwebtoken';
import { getDb } from '../db/index';

export type UserRole = 'LEADER' | 'MEMBER' | 'ADMIN';

export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: UserRole;
}

export interface ApiEnv {
  Variables: { user: AuthUser };
}

function jwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.VERCEL === '1') throw new Error('JWT_SECRET is required on Vercel');
  return 'aeropack-dev-secret-change-in-production';
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role,
    },
    jwtSecret(),
    { expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'] }
  );
}

export function verifyAuthToken(token: string): AuthUser {
  const payload = jwt.verify(token, jwtSecret()) as jwt.JwtPayload;
  return {
    id: String(payload.sub),
    email: payload.email ? String(payload.email) : null,
    phone: payload.phone ? String(payload.phone) : null,
    fullName: String(payload.fullName || 'Rider'),
    role: (payload.role as UserRole) || 'MEMBER',
  };
}

export const requireAuth: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const header = c.req.header('Authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  try {
    c.set('user', verifyAuthToken(header.slice(7).trim()));
  } catch {
    return c.json({ error: 'Invalid or expired session token' }, 401);
  }
  await next();
};

export function requireRole(...allowed: UserRole[]): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    if (!c.var.user) {
      return c.json({ error: 'Authentication required' }, 401);
    }
    if (!allowed.includes(c.var.user.role)) {
      return c.json({ error: `Role ${c.var.user.role} is not authorized for this operation` }, 403);
    }
    await next();
  };
}

export async function assertRideMembership(rideId: string, userId: string): Promise<{ isMember: boolean; roleInRide: string | null; isRideLeader: boolean }> {
  const db = getDb();
  const rideRes = await db.query<{ leader_id: string }>('SELECT leader_id FROM rides WHERE id = $1', [rideId]);
  if (rideRes.rowCount === 0) {
    return { isMember: false, roleInRide: null, isRideLeader: false };
  }
  const isRideLeader = rideRes.rows[0].leader_id === userId;
  const memRes = await db.query<{ role_in_ride: string }>(
    'SELECT role_in_ride FROM ride_members WHERE ride_id = $1 AND user_id = $2 AND left_at IS NULL',
    [rideId, userId]
  );
  if (memRes.rowCount === 0) {
    return { isMember: isRideLeader, roleInRide: isRideLeader ? 'LEADER' : null, isRideLeader };
  }
  return {
    isMember: true,
    roleInRide: memRes.rows[0].role_in_ride,
    isRideLeader: isRideLeader || memRes.rows[0].role_in_ride === 'LEADER',
  };
}

export async function writeAuditLog(params: {
  actorUserId?: string | null;
  rideId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const db = getDb();
    await db.query(
      `INSERT INTO audit_logs (actor_user_id, ride_id, action, target_type, target_id, metadata, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        params.actorUserId ?? null,
        params.rideId ?? null,
        params.action,
        params.targetType ?? null,
        params.targetId ?? null,
        JSON.stringify(params.metadata ?? {}),
        new Date().toISOString(),
      ]
    );
  } catch (err) {
    console.error('[AeroPack] Failed to write audit log:', err);
  }
}
