import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb } from './index.js';
import { runMigrations } from './schema.js';
import { computeElevationGainM, computePolylineDistanceKm, generateTurnInstructions } from '../utils/geo.js';
// Realistic Pune -> Mumbai (160 km) cycling corridor waypoints
const PUNE_MUMBAI_POINTS = [
    { lat: 18.5204, lng: 73.8567, ele: 560 }, // Pune (Deccan / Shivajinagar)
    { lat: 18.5912, lng: 73.7389, ele: 575 }, // Wakad / Hinjewadi
    { lat: 18.6750, lng: 73.6810, ele: 590 }, // Somatane
    { lat: 18.7481, lng: 73.5515, ele: 605 }, // Vadgaon / Kamshet
    { lat: 18.7546, lng: 73.4062, ele: 622 }, // Lonavala
    { lat: 18.7652, lng: 73.3568, ele: 540 }, // Khandala Ghat Descent
    { lat: 18.7850, lng: 73.3451, ele: 210 }, // Khopoli Base
    { lat: 18.8842, lng: 73.2185, ele: 85 }, // Khalapur / Chowk
    { lat: 18.9894, lng: 73.1175, ele: 28 }, // Panvel
    { lat: 19.0330, lng: 73.0297, ele: 18 }, // Kharghar / Vashi Bridge
    { lat: 19.0445, lng: 72.9201, ele: 14 }, // Chembur
    { lat: 19.0178, lng: 72.8478, ele: 12 }, // Dadar
    { lat: 18.9220, lng: 72.8347, ele: 10 }, // Mumbai (Gateway of India)
];
export async function seedDatabaseIfEmpty(db) {
    const existing = await db.query('SELECT COUNT(*) as count FROM rides');
    const count = Number(existing.rows[0]?.count ?? 0);
    if (count > 0) {
        return;
    }
    const now = new Date().toISOString();
    const passwordHash = await bcrypt.hash('AeroPack@2026', 10);
    const leaderId = '11111111-1111-4111-8111-111111111101';
    const adminId = '11111111-1111-4111-8111-111111111102';
    const member1Id = '11111111-1111-4111-8111-111111111103';
    const member2Id = '11111111-1111-4111-8111-111111111104';
    const member3Id = '11111111-1111-4111-8111-111111111105';
    const member4Id = '11111111-1111-4111-8111-111111111106';
    const users = [
        {
            id: leaderId,
            email: 'leader@aeropack.in',
            phone: '+919820000001',
            full_name: 'Aarav Deshmukh',
            role: 'LEADER',
            emergency_contact_name: 'Meera Deshmukh',
            emergency_contact_phone: '+919820000091',
            emergency_contact_relation: 'Spouse',
            blood_group: 'O+',
        },
        {
            id: adminId,
            email: 'admin@aeropack.in',
            phone: '+919820000002',
            full_name: 'Command Ops Admin',
            role: 'ADMIN',
            emergency_contact_name: 'AeroPack Dispatch',
            emergency_contact_phone: '+919820000099',
            emergency_contact_relation: 'Operations',
            blood_group: 'A+',
        },
        {
            id: member1Id,
            email: 'rohan@aeropack.in',
            phone: '+919820000003',
            full_name: 'Rohan Kulkarni',
            role: 'MEMBER',
            emergency_contact_name: 'Sanjay Kulkarni',
            emergency_contact_phone: '+919820000093',
            emergency_contact_relation: 'Father',
            blood_group: 'B+',
        },
        {
            id: member2Id,
            email: 'priya@aeropack.in',
            phone: '+919820000004',
            full_name: 'Priya Nair',
            role: 'MEMBER',
            emergency_contact_name: 'Anil Nair',
            emergency_contact_phone: '+919820000094',
            emergency_contact_relation: 'Brother',
            blood_group: 'AB+',
        },
        {
            id: member3Id,
            email: 'vikram@aeropack.in',
            phone: '+919820000005',
            full_name: 'Vikram Joshi (Sweep)',
            role: 'MEMBER',
            emergency_contact_name: 'Neha Joshi',
            emergency_contact_phone: '+919820000095',
            emergency_contact_relation: 'Spouse',
            blood_group: 'O-',
        },
        {
            id: member4Id,
            email: 'kabir@aeropack.in',
            phone: '+919820000006',
            full_name: 'Kabir Mehta',
            role: 'MEMBER',
            emergency_contact_name: 'Ritu Mehta',
            emergency_contact_phone: '+919820000096',
            emergency_contact_relation: 'Mother',
            blood_group: 'A-',
        },
    ];
    for (const u of users) {
        await db.query(`INSERT INTO users (id, email, phone, password_hash, full_name, role, is_verified, emergency_contact_name, emergency_contact_phone, emergency_contact_relation, blood_group, location_consent_at, permissions_onboarded, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`, [
            u.id,
            u.email,
            u.phone,
            passwordHash,
            u.full_name,
            u.role,
            1,
            u.emergency_contact_name,
            u.emergency_contact_phone,
            u.emergency_contact_relation,
            u.blood_group,
            now,
            1,
            now,
            now,
        ]);
    }
    const rideId = '22222222-2222-4222-8222-222222227021';
    const routeId = '33333333-3333-4333-8333-333333337021';
    const routeVersionId = '44444444-4444-4444-8444-444444447021';
    await db.query(`INSERT INTO rides (id, ride_code, title, description, start_location_name, destination_name, start_lat, start_lng, dest_lat, dest_lng, distance_km, expected_duration_min, leader_id, status, scheduled_start_at, started_at, active_route_id, max_participants, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`, [
        rideId,
        'AP-7021',
        'Deccan Sahyadri Century: Pune -> Mumbai',
        'Endurance peloton expedition across the Sahyadri ghats with 5 coordinated checkpoints and sweep support.',
        'Pune (Shivajinagar)',
        'Mumbai (Gateway of India)',
        PUNE_MUMBAI_POINTS[0].lat,
        PUNE_MUMBAI_POINTS[0].lng,
        PUNE_MUMBAI_POINTS[PUNE_MUMBAI_POINTS.length - 1].lat,
        PUNE_MUMBAI_POINTS[PUNE_MUMBAI_POINTS.length - 1].lng,
        160,
        420,
        leaderId,
        'ACTIVE',
        now,
        now,
        routeId,
        100,
        now,
        now,
    ]);
    const geojson = {
        type: 'LineString',
        coordinates: PUNE_MUMBAI_POINTS.map((p) => [p.lng, p.lat, p.ele ?? 0]),
    };
    const turns = generateTurnInstructions(PUNE_MUMBAI_POINTS);
    const rawPayload = JSON.stringify(geojson);
    const checksum = crypto.createHash('sha256').update(rawPayload).digest('hex').slice(0, 16);
    await db.query(`INSERT INTO routes (id, ride_id, name, source_format, current_version, published_version, total_distance_km, elevation_gain_m, created_by, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`, [
        routeId,
        rideId,
        'NH-48 Old Highway Sahyadri Corridor',
        'GEOJSON',
        1,
        1,
        computePolylineDistanceKm(PUNE_MUMBAI_POINTS) || 160,
        computeElevationGainM(PUNE_MUMBAI_POINTS),
        leaderId,
        now,
        now,
    ]);
    await db.query(`INSERT INTO route_versions (id, route_id, version_number, polyline_geojson, turn_instructions, offline_package_size_bytes, checksum, is_published, published_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [
        routeVersionId,
        routeId,
        1,
        rawPayload,
        JSON.stringify(turns),
        Buffer.byteLength(rawPayload) + 4096,
        checksum,
        1,
        now,
        now,
    ]);
    const memberships = [
        { userId: leaderId, roleInRide: 'LEADER', status: 'ON_ROUTE', lat: 18.7546, lng: 73.4062, progress: 44.5, speed: 9.2, distLeader: 0, battery: 89, conn: 'ONLINE' },
        { userId: member1Id, roleInRide: 'MEMBER', status: 'ON_ROUTE', lat: 18.7512, lng: 73.4125, progress: 43.8, speed: 8.8, distLeader: 760, battery: 82, conn: 'ONLINE' },
        { userId: member2Id, roleInRide: 'MEDIC', status: 'ON_ROUTE', lat: 18.7495, lng: 73.4190, progress: 42.9, speed: 8.4, distLeader: 1460, battery: 74, conn: 'ONLINE' },
        { userId: member3Id, roleInRide: 'SWEEP', status: 'FALLING_BEHIND', lat: 18.7481, lng: 73.5515, progress: 33.2, speed: 5.9, distLeader: 15320, battery: 61, conn: 'ONLINE' },
        { userId: member4Id, roleInRide: 'MEMBER', status: 'OFFLINE', lat: 18.6750, lng: 73.6810, progress: 22.0, speed: 0, distLeader: 30200, battery: 43, conn: 'OFFLINE' },
    ];
    for (const m of memberships) {
        await db.query(`INSERT INTO ride_members (id, ride_id, user_id, role_in_ride, joined_at, readiness_gps, readiness_background_location, readiness_offline_route, readiness_bluetooth, readiness_voice, readiness_emergency_contact, peloton_status, location_sharing_enabled)
       VALUES ($1, $2, $3, $4, $5, 1, 1, 1, 1, 1, 1, $6, 1)`, [crypto.randomUUID(), rideId, m.userId, m.roleInRide, now, m.status]);
        const recordedAt = m.conn === 'OFFLINE' ? new Date(Date.now() - 12 * 60 * 1000).toISOString() : now;
        await db.query(`INSERT INTO rider_locations (ride_id, user_id, lat, lng, accuracy_m, speed_mps, heading_deg, route_progress_pct, distance_from_leader_m, distance_from_route_m, tracking_mode, source, recorded_at, received_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`, [rideId, m.userId, m.lat, m.lng, 8, m.speed, 295, m.progress, m.distLeader, 12, 'NORMAL', 'SIMULATED', recordedAt, recordedAt]);
        await db.query(`INSERT INTO device_status (ride_id, user_id, battery_pct, is_charging, connectivity, network_type, ble_peers_nearby, gps_mode, bytes_sent_session, bytes_received_session, app_version, updated_at)
       VALUES ($1, $2, $3, 0, $4, $5, $6, 'NORMAL', 42800, 118400, '1.0.0', $7)`, [rideId, m.userId, m.battery, m.conn, m.conn === 'OFFLINE' ? 'NONE' : '4G', 3, recordedAt]);
    }
    const checkpoints = [
        { id: '55555555-5555-4555-8555-555555550001', seq: 1, name: 'Pune Start Gate (Shivajinagar)', type: 'START', lat: 18.5204, lng: 73.8567, dist: 0, eta: 0, notes: 'Pre-ride briefing & helmet check' },
        { id: '55555555-5555-4555-8555-555555550002', seq: 2, name: 'Kamshet Hydration Point', type: 'WATER_STOP', lat: 18.7481, lng: 73.5515, dist: 46, eta: 105, notes: 'Electrolytes & water refill station' },
        { id: '55555555-5555-4555-8555-555555550003', seq: 3, name: 'Lonavala Regroup & Chikki Stop', type: 'FOOD_STOP', lat: 18.7546, lng: 73.4062, dist: 68, eta: 165, notes: 'Mandatory peloton regroup before Khandala descent' },
        { id: '55555555-5555-4555-8555-555555550004', seq: 4, name: 'Khopoli Ghat Base Check', type: 'REST_AREA', lat: 18.7850, lng: 73.3451, dist: 82, eta: 205, notes: 'Brake check after ghat descent' },
        { id: '55555555-5555-4555-8555-555555550005', seq: 5, name: 'Panvel Highway Hub', type: 'CHECKPOINT', lat: 18.9894, lng: 73.1175, dist: 118, eta: 300, notes: 'Final hydration & traffic marshaling' },
        { id: '55555555-5555-4555-8555-555555550006', seq: 6, name: 'Mumbai Gateway Finish', type: 'FINISH', lat: 18.9220, lng: 72.8347, dist: 160, eta: 420, notes: 'Group finish & recovery zone' },
    ];
    for (const cp of checkpoints) {
        await db.query(`INSERT INTO checkpoints (id, ride_id, route_version_id, sequence_order, name, checkpoint_type, lat, lng, geofence_radius_m, distance_from_start_km, dwell_seconds_required, target_eta_minutes, notes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 120, $9, 5, $10, $11, $12)`, [cp.id, rideId, routeVersionId, cp.seq, cp.name, cp.type, cp.lat, cp.lng, cp.dist, cp.eta, cp.notes, now]);
    }
    // Seed checkpoint arrivals for Kamshet & Lonavala
    const cp1TimeBase = Date.now() - 95 * 60 * 1000;
    const arrivals = [
        { cp: checkpoints[1].id, user: leaderId, offset: 0, rank: 1 },
        { cp: checkpoints[1].id, user: member1Id, offset: 90_000, rank: 2 },
        { cp: checkpoints[1].id, user: member2Id, offset: 180_000, rank: 3 },
        { cp: checkpoints[1].id, user: member3Id, offset: 780_000, rank: 4 },
        { cp: checkpoints[2].id, user: leaderId, offset: 2400_000, rank: 1 },
        { cp: checkpoints[2].id, user: member1Id, offset: 2520_000, rank: 2 },
        { cp: checkpoints[2].id, user: member2Id, offset: 2680_000, rank: 3 },
    ];
    for (const a of arrivals) {
        await db.query(`INSERT INTO checkpoint_arrivals (id, idempotency_key, ride_id, checkpoint_id, user_id, arrived_at, dwell_seconds, observation_count, rank_position, verified, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 14, 3, $7, 1, $8)`, [
            crypto.randomUUID(),
            `seed-${a.cp}-${a.user}`,
            rideId,
            a.cp,
            a.user,
            new Date(cp1TimeBase + a.offset).toISOString(),
            a.rank,
            now,
        ]);
    }
    // Seed hazard and navigation markers
    const markers = [
        { category: 'SHARP_TURN', severity: 'CRITICAL', title: 'Battery Hill Hairpin Descent', description: 'Steep 9% grade switchbacks on Khandala ghat. Control speed & keep single file.', lat: 18.7652, lng: 73.3568, km: 74.2 },
        { category: 'POTHOLE', severity: 'CAUTION', title: 'Left Shoulder Potholes', description: 'Deep asphalt cracks near Somatane toll approach.', lat: 18.6750, lng: 73.6810, km: 27.5 },
        { category: 'DANGEROUS_JUNCTION', severity: 'CRITICAL', title: 'Panvel Expressway Merge', description: 'Heavy truck merge lane—stay in marked cycling corridor.', lat: 18.9894, lng: 73.1175, km: 118.0 },
        { category: 'WATER_STOP', severity: 'INFO', title: 'Support Van Hydration', description: 'Cold water & ORS sachets available at Lonavala plaza.', lat: 18.7546, lng: 73.4062, km: 68.0 },
    ];
    for (const mk of markers) {
        await db.query(`INSERT INTO route_markers (id, ride_id, created_by, category, severity, title, description, lat, lng, distance_from_start_km, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, $11)`, [crypto.randomUUID(), rideId, leaderId, mk.category, mk.severity, mk.title, mk.description, mk.lat, mk.lng, mk.km, now]);
    }
    await db.query(`INSERT INTO announcements (id, ride_id, sender_id, category, priority, title, message, voice_enabled, created_at)
     VALUES ($1, $2, $3, 'REGROUP', 3, $4, $5, 1, $6)`, [
        crypto.randomUUID(),
        rideId,
        leaderId,
        'Lonavala Regroup Before Ghat Descent',
        'All groups hold at Lonavala checkpoint for 10 minutes before descending Khandala ghat together.',
        now,
    ]);
}
// Allow running directly via `tsx src/db/seed.ts`
const isDirect = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirect) {
    (async () => {
        const db = getDb();
        await runMigrations(db);
        await seedDatabaseIfEmpty(db);
        console.log('[AeroPack] Seed complete (Ride AP-7021 Pune -> Mumbai ready).');
        await db.close();
    })().catch((err) => {
        console.error('[AeroPack] Seed failed:', err);
        process.exit(1);
    });
}
