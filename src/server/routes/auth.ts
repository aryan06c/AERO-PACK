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
  const { orm } = getDb();

  if (data.email) {
    const existing = await orm.user.findFirst({ where: { email: { equals: data.email, mode: 'insensitive' } }, select: { id: true } });
    if (existing) {
      return c.json({ error: 'An account with this email already exists' }, 409);
    }
  }
  if (data.phone) {
    const existing = await orm.user.findUnique({ where: { phone: data.phone }, select: { id: true } });
    if (existing) {
      return c.json({ error: 'An account with this phone already exists' }, 409);
    }
  }

  const userId = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(data.password, 10);
  const verificationCode = String(crypto.randomInt(100_000, 1_000_000));
  const now = new Date().toISOString();

  await orm.user.create({
    data: {
      id: userId,
      email: data.email,
      phone: data.phone,
      password_hash: passwordHash,
      full_name: data.fullName,
      role: data.role,
      verification_code: verificationCode,
      emergency_contact_name: data.emergencyContactName,
      emergency_contact_phone: data.emergencyContactPhone,
      emergency_contact_relation: data.emergencyContactRelation,
      blood_group: data.bloodGroup,
      location_consent_at: data.locationConsentAccepted ? now : null,
      created_at: now,
      updated_at: now,
    },
  });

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
  const { orm } = getDb();

  const login = identifier.trim();
  const row = await orm.user.findFirst({
    where: { OR: [{ email: { equals: login, mode: 'insensitive' } }, { phone: login }] },
  });
  if (!row) {
    return c.json({ error: 'Invalid email/phone or password' }, 401);
  }
  const valid = await bcrypt.compare(password, row.password_hash);
  if (!valid) {
    return c.json({ error: 'Invalid email/phone or password' }, 401);
  }

  const authUser = {
    id: row.id,
    email: row.email,
    phone: row.phone,
    fullName: row.full_name,
    role: row.role as UserRole,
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
  const { orm } = getDb();
  const user = await orm.user.findUnique({
    where: { id: c.var.user.id },
    select: { verification_code: true },
  });
  const stored = user?.verification_code;
  if (!stored || stored !== code) {
    return c.json({ error: 'Invalid verification code' }, 400);
  }
  await orm.user.update({
    where: { id: c.var.user.id },
    data: { is_verified: 1, verification_code: null, updated_at: new Date().toISOString() },
  });
  return c.json({ verified: true });
});

authRouter.get('/me', requireAuth, async (c) => {
  const { orm } = getDb();
  const u = await orm.user.findUnique({ where: { id: c.var.user.id } });
  if (!u) return c.json({ error: 'User not found' }, 404);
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
  const { orm } = getDb();
  const now = new Date().toISOString();

  await orm.user.updateMany({
    where: { id: c.var.user.id },
    data: {
      full_name: d.fullName,
      avatar_url: d.avatarUrl ?? undefined,
      emergency_contact_name: d.emergencyContactName ?? undefined,
      emergency_contact_phone: d.emergencyContactPhone ?? undefined,
      emergency_contact_relation: d.emergencyContactRelation ?? undefined,
      blood_group: d.bloodGroup ?? undefined,
      permissions_onboarded: d.permissionsOnboarded === undefined ? undefined : Number(d.permissionsOnboarded),
      updated_at: now,
    },
  });

  if (d.locationConsentAccepted) {
    await orm.user.updateMany({
      where: { id: c.var.user.id, location_consent_at: null },
      data: { location_consent_at: now },
    });
  }

  return c.json({ updated: true });
});
