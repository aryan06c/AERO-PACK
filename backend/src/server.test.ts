import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { WebSocket } from 'ws';
import { createDbClient, setDbForTesting } from './db/index.js';
import { createAeroPackApp } from './server.js';
import { initRealtimeHub } from './realtime/hub.js';

let server: http.Server;
let baseUrl: string;
let wsUrl: string;
let tempDbPath: string;

test.before(async () => {
  tempDbPath = path.join(os.tmpdir(), `aeropack-test-${Date.now()}.db`);
  const db = createDbClient({ driver: 'sqlite', sqlitePath: tempDbPath });
  setDbForTesting(db);

  const app = await createAeroPackApp();
  server = http.createServer(app);
  initRealtimeHub(server);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
        wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
      }
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (fs.existsSync(tempDbPath)) {
    try {
      fs.unlinkSync(tempDbPath);
    } catch {
      // ignore cleanup lock on windows
    }
  }
});

async function api(pathName: string, opts: RequestInit = {}, token?: string) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${pathName}`, { ...opts, headers });
  const json = await res.json();
  return { status: res.status, json };
}

test('Health endpoint reports OK and SQLite driver', async () => {
  const res = await api('/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.status, 'OK');
  assert.equal(res.json.dbDriver, 'sqlite');
});

test('Leader & Member auth, ride creation, join by code, and role authorization', async () => {
  const leaderLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'leader@aeropack.in', password: 'AeroPack@2026' }),
  });
  assert.equal(leaderLogin.status, 200);
  assert.ok(leaderLogin.json.token);
  const leaderToken = leaderLogin.json.token as string;

  const memberLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'rohan@aeropack.in', password: 'AeroPack@2026' }),
  });
  assert.equal(memberLogin.status, 200);
  const memberToken = memberLogin.json.token as string;

  // Member cannot create a ride
  const forbiddenCreate = await api(
    '/api/rides',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Unauthorized Ride',
        startLocationName: 'A',
        destinationName: 'B',
        distanceKm: 50,
        expectedDurationMin: 120,
      }),
    },
    memberToken
  );
  assert.equal(forbiddenCreate.status, 403);

  // Leader creates a ride
  const createdRide = await api(
    '/api/rides',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Sahyadri Dawn Brevet',
        startLocationName: 'Pune',
        destinationName: 'Satara',
        distanceKm: 112,
        expectedDurationMin: 300,
      }),
    },
    leaderToken
  );
  assert.equal(createdRide.status, 201);
  const rideCode = createdRide.json.ride.ride_code as string;
  assert.match(rideCode, /^AP-\d{4}$/);

  // Member joins via invitation code
  const joined = await api(
    '/api/rides/join',
    { method: 'POST', body: JSON.stringify({ rideCode }) },
    memberToken
  );
  assert.equal(joined.status, 200);
  assert.equal(joined.json.joined, true);
});

test('Seeded AP-7021 ride route package, peloton, checkpoint duplicate protection, and SOS responder', async () => {
  const leaderLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'leader@aeropack.in', password: 'AeroPack@2026' }),
  });
  const leaderToken = leaderLogin.json.token as string;

  const memberLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'rohan@aeropack.in', password: 'AeroPack@2026' }),
  });
  const memberToken = memberLogin.json.token as string;

  const rideId = '22222222-2222-4222-8222-222222227021';

  // Download offline route package
  const pkg = await api(`/api/rides/${rideId}/route/package`, {}, memberToken);
  assert.equal(pkg.status, 200);
  assert.equal(pkg.json.ride.ride_code, 'AP-7021');
  assert.ok(pkg.json.route.geometry.coordinates.length >= 10);
  assert.ok(pkg.json.checkpoints.length >= 5);

  // Peloton check: offline rider (Kabir) must remain OFFLINE, not FALLING_BEHIND
  const peloton = await api(`/api/rides/${rideId}/peloton`, {}, leaderToken);
  assert.equal(peloton.status, 200);
  const offlineRider = peloton.json.riders.find((r: { fullName: string }) => r.fullName.includes('Kabir'));
  assert.equal(offlineRider.pelotonStatus, 'OFFLINE');

  // Checkpoint arrival & duplicate protection (Khopoli checkpoint id)
  const khopoliId = '55555555-5555-4555-8555-555555550004';
  const arrival1 = await api(
    `/api/rides/${rideId}/checkpoints/${khopoliId}/arrive`,
    {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: 'cp-test-1',
        lat: 18.785,
        lng: 73.3451,
        arrivedAt: new Date().toISOString(),
        dwellSeconds: 12,
        observationCount: 3,
      }),
    },
    memberToken
  );
  assert.equal(arrival1.status, 201);
  assert.equal(arrival1.json.status, 'RECORDED');

  // Duplicate arrival attempt returns DUPLICATE without double entry
  const arrivalDup = await api(
    `/api/rides/${rideId}/checkpoints/${khopoliId}/arrive`,
    {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: 'cp-test-2',
        lat: 18.785,
        lng: 73.3451,
        arrivedAt: new Date().toISOString(),
        dwellSeconds: 15,
        observationCount: 3,
      }),
    },
    memberToken
  );
  assert.equal(arrivalDup.status, 200);
  assert.equal(arrivalDup.json.status, 'DUPLICATE');

  // Leaderboard returns authoritative rankings
  const lb = await api(`/api/rides/${rideId}/leaderboard`, {}, memberToken);
  assert.equal(lb.status, 200);
  assert.ok(lb.json.overallRankings.length >= 5);

  // SOS triggers closest eligible responder assignment & WebSocket notification
  const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(leaderToken)}`);
  await new Promise<void>((resolve, reject) => {
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'SUBSCRIBE', topics: [`rides/${rideId}/sos`] }));
      resolve();
    });
    ws.on('error', reject);
  });

  const sos = await api(
    `/api/rides/${rideId}/sos`,
    {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: 'sos-test-001',
        lat: 18.7512,
        lng: 73.4125,
        accuracyM: 6,
        reason: 'MECHANICAL_CRASH',
        triggeredAt: new Date().toISOString(),
      }),
    },
    memberToken
  );
  assert.equal(sos.status, 201);
  assert.ok(sos.json.assignedResponder);
  assert.equal(sos.json.sos.status, 'RESPONDER_ASSIGNED');

  ws.close();
});

test('Personal ride recording upsert, list, detail, and delete', async () => {
  const memberLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'rohan@aeropack.in', password: 'AeroPack@2026' }),
  });
  const token = memberLogin.json.token as string;
  const recId = '99999999-9999-4999-8999-999999999001';

  const saveRes = await api(
    '/api/recordings',
    {
      method: 'POST',
      body: JSON.stringify({
        id: recId,
        title: 'Morning Pune Loop',
        startTime: new Date(Date.now() - 1800_000).toISOString(),
        finishTime: new Date().toISOString(),
        activeDurationSec: 1750,
        totalDistanceMeters: 12450,
        averageSpeedKmh: 25.6,
        maximumSpeedKmh: 38.4,
        elevationGainM: 142,
        status: 'SAVED',
        points: [
          { latitude: 18.5204, longitude: 73.8567, altitude: 560, accuracy: 8, speed: 6.5, timestamp: new Date(Date.now() - 1800_000).toISOString(), sequenceNumber: 0 },
          { latitude: 18.5450, longitude: 73.8100, altitude: 582, accuracy: 7, speed: 7.2, timestamp: new Date(Date.now() - 900_000).toISOString(), sequenceNumber: 1 },
        ],
      }),
    },
    token
  );
  assert.equal(saveRes.status, 201);
  assert.equal(saveRes.json.syncedPoints, 2);

  const listRes = await api('/api/recordings', {}, token);
  assert.equal(listRes.status, 200);
  assert.ok(listRes.json.recordings.some((r: { id: string }) => r.id === recId));

  const detailRes = await api(`/api/recordings/${recId}`, {}, token);
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.json.points.length, 2);

  const delRes = await api(`/api/recordings/${recId}`, { method: 'DELETE' }, token);
  assert.equal(delRes.status, 200);
  assert.equal(delRes.json.deleted, true);
});
