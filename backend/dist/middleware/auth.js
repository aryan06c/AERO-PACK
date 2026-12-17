import jwt from 'jsonwebtoken';
import { getDb } from '../db/index.js';
const JWT_SECRET = process.env.JWT_SECRET || 'aeropack-dev-secret-change-in-production';
export function signAuthToken(user) {
    return jwt.sign({
        sub: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
    }, JWT_SECRET, { expiresIn: (process.env.JWT_EXPIRES_IN || '7d') });
}
export function verifyAuthToken(token) {
    const payload = jwt.verify(token, JWT_SECRET);
    return {
        id: String(payload.sub),
        email: payload.email ? String(payload.email) : null,
        phone: payload.phone ? String(payload.phone) : null,
        fullName: String(payload.fullName || 'Rider'),
        role: payload.role || 'MEMBER',
    };
}
export function requireAuth(req, res, next) {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Authentication required' });
        return;
    }
    const token = header.slice(7).trim();
    try {
        req.user = verifyAuthToken(token);
        next();
    }
    catch {
        res.status(401).json({ error: 'Invalid or expired session token' });
    }
}
export function requireRole(...allowed) {
    return (req, res, next) => {
        if (!req.user) {
            res.status(401).json({ error: 'Authentication required' });
            return;
        }
        if (!allowed.includes(req.user.role)) {
            res.status(403).json({ error: `Role ${req.user.role} is not authorized for this operation` });
            return;
        }
        next();
    };
}
export async function assertRideMembership(rideId, userId) {
    const db = getDb();
    const rideRes = await db.query('SELECT leader_id FROM rides WHERE id = $1', [rideId]);
    if (rideRes.rowCount === 0) {
        return { isMember: false, roleInRide: null, isRideLeader: false };
    }
    const isRideLeader = rideRes.rows[0].leader_id === userId;
    const memRes = await db.query('SELECT role_in_ride FROM ride_members WHERE ride_id = $1 AND user_id = $2 AND left_at IS NULL', [rideId, userId]);
    if (memRes.rowCount === 0) {
        return { isMember: isRideLeader, roleInRide: isRideLeader ? 'LEADER' : null, isRideLeader };
    }
    return {
        isMember: true,
        roleInRide: memRes.rows[0].role_in_ride,
        isRideLeader: isRideLeader || memRes.rows[0].role_in_ride === 'LEADER',
    };
}
export async function writeAuditLog(params) {
    try {
        const db = getDb();
        await db.query(`INSERT INTO audit_logs (actor_user_id, ride_id, action, target_type, target_id, metadata, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`, [
            params.actorUserId ?? null,
            params.rideId ?? null,
            params.action,
            params.targetType ?? null,
            params.targetId ?? null,
            JSON.stringify(params.metadata ?? {}),
            new Date().toISOString(),
        ]);
    }
    catch (err) {
        console.error('[AeroPack] Failed to write audit log:', err);
    }
}
