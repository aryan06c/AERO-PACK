import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Hono } from 'hono';
import type { ApiEnv } from '../middleware/auth';
import { z } from 'zod';
import { getDb } from '../db/index';
import { requireAuth, signAuthToken, writeAuditLog, type UserRole } from '../middleware/auth';

export const authRouter = new Hono<ApiEnv>({ strict: false });

const registerSchema = z.object({
  email: z.string().email().optional(),
  phone: z.string().min(8).max(20).optional(),
  password: z.string().min(6),
  fullName: z.string().min(2).max(100),
  role: z.enum(['LEADER', 'MEMBER']).default('MEMBER'),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  emergencyContactRelation: z.string().optional(),
  bloodGroup: z.string().optional(),
  locationConsentAccepted: z.boolean().default(true),
}).refine((d) => Boolean(d.email || d.phone), {
  message: 'Either email or phone number is required',
});

authRouter.post('/register', async (c) => {
  const parsed = registerSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.flatten() }, 400);
  }
  const data = parsed.data;
  const db = getDb();

  if (data.email) {
    const existing = await db.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [data.email]);
    if (existing.rowCount > 0) {
      return c.json({ error: 'An account with this email already exists' }, 409);
    }
  }
  if (data.phone) {
    const existing = await db.query('SELECT id FROM users WHERE phone = $1', [data.phone]);
    if (existing.rowCount > 0) {
      return c.json({ error: 'An account with this phone already exists' }, 409);
    }
  }

  const userId = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(data.password, 10);
  const verificationCode = String(Math.floor(100000 + Math.random() * 900000));
  const now = new Date().toISOString();

  await db.query(
    `INSERT INTO users (id, email, phone, password_hash, full_name, role, is_verified, verification_code, emergency_contact_name, emergency_contact_phone, emergency_contact_relation, blood_group, location_consent_at, permissions_onboarded, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9, $10, $11, $12, 0, $13, $14)`,
    [
      userId,
      data.email ?? null,
      data.phone ?? null,
      passwordHash,
      data.fullName,
      data.role,
      verificationCode,
      data.emergencyContactName ?? null,
      data.emergencyContactPhone ?? null,
      data.emergencyContactRelation ?? null,
      data.bloodGroup ?? null,
      data.locationConsentAccepted ? now : null,
      now,
      now,
    ]
  );

  const authUser = {
    id: userId,
    email: data.email ?? null,
    phone: data.phone ?? null,
    fullName: data.fullName,
    role: data.role as UserRole,
  };
  const token = signAuthToken(authUser);

  await writeAuditLog({ actorUserId: userId, action: 'USER_REGISTERED', targetType: 'USER', targetId: userId, metadata: { role: data.role } });

  return c.json({
    token,
    user: {
      ...authUser,
      isVerified: false,
      devVerificationCode: process.env.NODE_ENV !== 'production' ? verificationCode : undefined,
      emergencyContactName: data.emergencyContactName ?? null,
      emergencyContactPhone: data.emergencyContactPhone ?? null,
      bloodGroup: data.bloodGroup ?? null,
      permissionsOnboarded: false,
    },
  }, 201);
});

const loginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(1),
});

authRouter.post('/login', async (c) => {
  const parsed = loginSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid credentials payload' }, 400);
  }
  const { identifier, password } = parsed.data;
  const db = getDb();

  const userRes = await db.query<{
    id: string;
    email: string | null;
    phone: string | null;
    password_hash: string;
    full_name: string;
    role: UserRole;
    avatar_url: string | null;
    is_verified: number | boolean;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
    emergency_contact_relation: string | null;
    blood_group: string | null;
    permissions_onboarded: number | boolean;
  }>(
    'SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR phone = $1 LIMIT 1',
    [identifier.trim()]
  );

  if (userRes.rowCount === 0) {
    return c.json({ error: 'Invalid email/phone or password' }, 401);
  }

  const row = userRes.rows[0];
  const valid = await bcrypt.compare(password, row.password_hash);
  if (!valid) {
    return c.json({ error: 'Invalid email/phone or password' }, 401);
  }

  const authUser = {
    id: row.id,
    email: row.email,
    phone: row.phone,
    fullName: row.full_name,
    role: row.role,
  };
  const token = signAuthToken(authUser);

  return c.json({
    token,
    user: {
      ...authUser,
      avatarUrl: row.avatar_url,
      isVerified: Boolean(row.is_verified),
      emergencyContactName: row.emergency_contact_name,
      emergencyContactPhone: row.emergency_contact_phone,
      emergencyContactRelation: row.emergency_contact_relation,
      bloodGroup: row.blood_group,
      permissionsOnboarded: Boolean(row.permissions_onboarded),
    },
  });
});

authRouter.post('/verify', requireAuth, async (c) => {
  const code = String((await c.req.json<{ code?: unknown }>())?.code || '').trim();
  if (!code) {
    return c.json({ error: 'Verification code is required' }, 400);
  }
  const db = getDb();
  const userRes = await db.query<{ verification_code: string | null }>('SELECT verification_code FROM users WHERE id = $1', [c.var.user.id]);
  const stored = userRes.rows[0]?.verification_code;
  if (!stored || stored !== code) {
    return c.json({ error: 'Invalid verification code' }, 400);
  }
  await db.query('UPDATE users SET is_verified = 1, verification_code = NULL, updated_at = $1 WHERE id = $2', [
    new Date().toISOString(),
    c.var.user.id,
  ]);
  return c.json({ verified: true });
});

authRouter.get('/me', requireAuth, async (c) => {
  const db = getDb();
  const userRes = await db.query(
    `SELECT id, email, phone, full_name, role, avatar_url, is_verified, emergency_contact_name, emergency_contact_phone, emergency_contact_relation, blood_group, location_consent_at, permissions_onboarded, created_at
     FROM users WHERE id = $1`,
    [c.var.user.id]
  );
  if (userRes.rowCount === 0) {
    return c.json({ error: 'User not found' }, 404);
  }
  const u = userRes.rows[0];
  return c.json({
    id: u.id,
    email: u.email,
    phone: u.phone,
    fullName: u.full_name,
    role: u.role,
    avatarUrl: u.avatar_url,
    isVerified: Boolean(u.is_verified),
    emergencyContactName: u.emergency_contact_name,
    emergencyContactPhone: u.emergency_contact_phone,
    emergencyContactRelation: u.emergency_contact_relation,
    bloodGroup: u.blood_group,
    locationConsentAt: u.location_consent_at,
    permissionsOnboarded: Boolean(u.permissions_onboarded),
    createdAt: u.created_at,
  });
});

const profileUpdateSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  avatarUrl: z.string().max(500).nullable().optional(),
  emergencyContactName: z.string().max(100).nullable().optional(),
  emergencyContactPhone: z.string().max(25).nullable().optional(),
  emergencyContactRelation: z.string().max(50).nullable().optional(),
  bloodGroup: z.string().max(10).nullable().optional(),
  permissionsOnboarded: z.boolean().optional(),
  locationConsentAccepted: z.boolean().optional(),
});

authRouter.patch('/profile', requireAuth, async (c) => {
  const parsed = profileUpdateSchema.safeParse((await c.req.json()));
  if (!parsed.success) {
    return c.json({ error: 'Invalid profile fields', details: parsed.error.flatten() }, 400);
  }
  const d = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();

  await db.query(
    `UPDATE users SET
      full_name = COALESCE($1, full_name),
      avatar_url = COALESCE($2, avatar_url),
      emergency_contact_name = COALESCE($3, emergency_contact_name),
      emergency_contact_phone = COALESCE($4, emergency_contact_phone),
      emergency_contact_relation = COALESCE($5, emergency_contact_relation),
      blood_group = COALESCE($6, blood_group),
      permissions_onboarded = COALESCE($7, permissions_onboarded),
      location_consent_at = CASE WHEN $8 = 1 THEN COALESCE(location_consent_at, $9) ELSE location_consent_at END,
      updated_at = $9
     WHERE id = $10`,
    [
      d.fullName ?? null,
      d.avatarUrl ?? null,
      d.emergencyContactName ?? null,
      d.emergencyContactPhone ?? null,
      d.emergencyContactRelation ?? null,
      d.bloodGroup ?? null,
      d.permissionsOnboarded === undefined ? null : d.permissionsOnboarded ? 1 : 0,
      d.locationConsentAccepted ? 1 : 0,
      now,
      c.var.user.id,
    ]
  );

  return c.json({ updated: true });
});
