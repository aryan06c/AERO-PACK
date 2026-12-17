import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { assertRideMembership, requireAuth, writeAuditLog } from '../middleware/auth.js';
import { publishToRideTopic } from '../realtime/hub.js';
import { findClosestEligibleResponder } from '../services/peloton.js';
export const sosAndCommsRouter = Router();
const sosCreateSchema = z.object({
    idempotencyKey: z.string().min(4).max(120),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracyM: z.number().min(0).max(5000).optional(),
    reason: z.string().max(120).default('EMERGENCY_ASSISTANCE'),
    notes: z.string().max(500).optional(),
    triggeredAt: z.string(),
});
sosAndCommsRouter.post('/:rideId/sos', requireAuth, async (req, res) => {
    const rideId = String(req.params.rideId);
    const check = await assertRideMembership(rideId, req.user.id);
    if (!check.isMember) {
        res.status(403).json({ error: 'Only ride participants can trigger SOS' });
        return;
    }
    const parsed = sosCreateSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid SOS payload', details: parsed.error.flatten() });
        return;
    }
    const d = parsed.data;
    const db = getDb();
    const existing = await db.query('SELECT * FROM sos_requests WHERE idempotency_key = $1', [d.idempotencyKey]);
    if (existing.rowCount > 0) {
        res.status(200).json({ sos: existing.rows[0], duplicate: true });
        return;
    }
    const sosId = crypto.randomUUID();
    const responder = await findClosestEligibleResponder(rideId, req.user.id, { lat: d.lat, lng: d.lng });
    const initialStatus = responder ? 'RESPONDER_ASSIGNED' : 'SENT';
    const now = new Date().toISOString();
    await db.query(`INSERT INTO sos_requests (id, idempotency_key, ride_id, rider_id, lat, lng, accuracy_m, reason, notes, status, assigned_responder_id, triggered_at, server_received_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`, [
        sosId,
        d.idempotencyKey,
        rideId,
        req.user.id,
        d.lat,
        d.lng,
        d.accuracyM ?? null,
        d.reason,
        d.notes ?? null,
        initialStatus,
        responder?.userId ?? null,
        d.triggeredAt,
        now,
    ]);
    if (responder) {
        await db.query(`INSERT INTO sos_responses (id, sos_id, responder_id, action, distance_m, eta_minutes, note, created_at)
       VALUES ($1, $2, $3, 'ASSIGNED', $4, $5, $6, $7)`, [
            crypto.randomUUID(),
            sosId,
            responder.userId,
            responder.distanceM,
            responder.etaMinutes,
            `Auto-assigned closest eligible ${responder.roleInRide}`,
            now,
        ]);
    }
    await db.query(`UPDATE ride_members SET peloton_status = 'SOS' WHERE ride_id = $1 AND user_id = $2`, [rideId, req.user.id]);
    await writeAuditLog({
        actorUserId: req.user.id,
        rideId,
        action: 'SOS_TRIGGERED',
        targetType: 'SOS',
        targetId: sosId,
        metadata: { responderId: responder?.userId ?? null, lat: d.lat, lng: d.lng },
    });
    const sosRecord = await db.query(`SELECT sr.*, u.full_name as rider_name, u.phone as rider_phone, u.emergency_contact_phone,
            ru.full_name as responder_name
     FROM sos_requests sr
     JOIN users u ON u.id = sr.rider_id
     LEFT JOIN users ru ON ru.id = sr.assigned_responder_id
     WHERE sr.id = $1`, [sosId]);
    publishToRideTopic(rideId, 'sos', 'SOS_CREATED', {
        sos: sosRecord.rows[0],
        assignedResponder: responder,
    });
    res.status(201).json({
        sos: sosRecord.rows[0],
        assignedResponder: responder,
        serverAcknowledgedAt: now,
    });
});
sosAndCommsRouter.get('/:rideId/sos', requireAuth, async (req, res) => {
    const rideId = String(req.params.rideId);
    const check = await assertRideMembership(rideId, req.user.id);
    if (!check.isMember && req.user.role !== 'ADMIN') {
        res.status(403).json({ error: 'Only ride participants can view SOS incidents' });
        return;
    }
    const db = getDb();
    const rows = await db.query(`SELECT sr.*, u.full_name as rider_name, u.phone as rider_phone, u.emergency_contact_name, u.emergency_contact_phone,
            ru.full_name as responder_name
     FROM sos_requests sr
     JOIN users u ON u.id = sr.rider_id
     LEFT JOIN users ru ON ru.id = sr.assigned_responder_id
     WHERE sr.ride_id = $1
     ORDER BY sr.server_received_at DESC`, [rideId]);
    res.json({ incidents: rows.rows });
});
const respondSchema = z.object({
    action: z.enum(['ACKNOWLEDGED', 'EN_ROUTE', 'RESOLVED']),
    note: z.string().max(300).optional(),
    etaMinutes: z.number().int().min(1).max(240).optional(),
});
sosAndCommsRouter.post('/:rideId/sos/:sosId/respond', requireAuth, async (req, res) => {
    const rideId = String(req.params.rideId);
    const sosId = String(req.params.sosId);
    const check = await assertRideMembership(rideId, req.user.id);
    if (!check.isMember && req.user.role !== 'ADMIN') {
        res.status(403).json({ error: 'Only ride participants or admins can respond to SOS' });
        return;
    }
    const parsed = respondSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid SOS response payload' });
        return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const nextStatus = parsed.data.action === 'ACKNOWLEDGED'
        ? 'ACKNOWLEDGED'
        : parsed.data.action === 'EN_ROUTE'
            ? 'RESPONDER_EN_ROUTE'
            : 'RESOLVED';
    await db.query(`INSERT INTO sos_responses (id, sos_id, responder_id, action, eta_minutes, note, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`, [crypto.randomUUID(), sosId, req.user.id, parsed.data.action, parsed.data.etaMinutes ?? null, parsed.data.note ?? null, now]);
    await db.query(`UPDATE sos_requests SET
       status = $1,
       assigned_responder_id = COALESCE(assigned_responder_id, $2),
       acknowledged_at = CASE WHEN $1 IN ('ACKNOWLEDGED', 'RESPONDER_EN_ROUTE') THEN COALESCE(acknowledged_at, $3) ELSE acknowledged_at END,
       resolved_at = CASE WHEN $1 = 'RESOLVED' THEN $3 ELSE resolved_at END
     WHERE id = $4 AND ride_id = $5`, [nextStatus, req.user.id, now, sosId, rideId]);
    const sosRes = await db.query('SELECT rider_id FROM sos_requests WHERE id = $1', [sosId]);
    if (nextStatus === 'RESOLVED' && sosRes.rows[0]) {
        await db.query(`UPDATE ride_members SET peloton_status = 'ACTIVE' WHERE ride_id = $1 AND user_id = $2`, [
            rideId,
            sosRes.rows[0].rider_id,
        ]);
    }
    await writeAuditLog({ actorUserId: req.user.id, rideId, action: `SOS_${nextStatus}`, targetType: 'SOS', targetId: sosId });
    publishToRideTopic(rideId, 'sos', 'SOS_UPDATED', { sosId, status: nextStatus, responderId: req.user.id, responderName: req.user.fullName, updatedAt: now });
    const updated = await db.query('SELECT * FROM sos_requests WHERE id = $1', [sosId]);
    res.json({ sos: updated.rows[0] });
});
const announcementSchema = z.object({
    category: z.enum(['TEXT', 'VOICE', 'HAZARD', 'REGROUP', 'ROUTE_CHANGE', 'EMERGENCY']).default('TEXT'),
    priority: z.number().int().min(1).max(5).default(3),
    title: z.string().min(2).max(120),
    message: z.string().min(2).max(600),
    voiceEnabled: z.boolean().default(true),
});
sosAndCommsRouter.post('/:rideId/announcements', requireAuth, async (req, res) => {
    const rideId = String(req.params.rideId);
    const check = await assertRideMembership(rideId, req.user.id);
    if (!check.isRideLeader && req.user.role !== 'ADMIN') {
        res.status(403).json({ error: 'Only the Ride Leader can broadcast announcements' });
        return;
    }
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid announcement payload', details: parsed.error.flatten() });
        return;
    }
    const d = parsed.data;
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.query(`INSERT INTO announcements (id, ride_id, sender_id, category, priority, title, message, voice_enabled, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [id, rideId, req.user.id, d.category, d.priority, d.title, d.message, d.voiceEnabled ? 1 : 0, now]);
    const row = await db.query(`SELECT a.*, u.full_name as sender_name FROM announcements a JOIN users u ON u.id = a.sender_id WHERE a.id = $1`, [id]);
    publishToRideTopic(rideId, 'alerts', 'ANNOUNCEMENT', row.rows[0]);
    res.status(201).json({ announcement: row.rows[0] });
});
sosAndCommsRouter.get('/:rideId/announcements', requireAuth, async (req, res) => {
    const rideId = String(req.params.rideId);
    const db = getDb();
    const rows = await db.query(`SELECT a.*, u.full_name as sender_name
     FROM announcements a
     JOIN users u ON u.id = a.sender_id
     WHERE a.ride_id = $1
     ORDER BY a.created_at DESC LIMIT 50`, [rideId]);
    res.json({ announcements: rows.rows });
});
