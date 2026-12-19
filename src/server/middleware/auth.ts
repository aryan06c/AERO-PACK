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
  const { orm } = getDb();
  const ride = await orm.ride.findUnique({ where: { id: rideId }, select: { leader_id: true } });
  if (!ride) return { isMember: false, roleInRide: null, isRideLeader: false };

  const isRideLeader = ride.leader_id === userId;
  const member = await orm.rideMember.findUnique({
    where: { ride_id_user_id: { ride_id: rideId, user_id: userId }, left_at: null },
    select: { role_in_ride: true },
  });
  if (!member) {
    return { isMember: isRideLeader, roleInRide: isRideLeader ? 'LEADER' : null, isRideLeader };
  }
  return {
    isMember: true,
    roleInRide: member.role_in_ride,
    isRideLeader: isRideLeader || member.role_in_ride === 'LEADER',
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
  await getDb().orm.auditLog.create({
    data: {
      actor_user_id: params.actorUserId ?? null,
      ride_id: params.rideId ?? null,
      action: params.action,
      target_type: params.targetType ?? null,
      target_id: params.targetId ?? null,
      metadata: JSON.stringify(params.metadata ?? {}),
      created_at: new Date().toISOString(),
    },
  });
}
