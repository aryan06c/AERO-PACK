import * as SQLite from 'expo-sqlite';
import type { RecordedRoutePoint } from '@/services/DistanceCalculationService';

export type RecordedRideStatus = 'RECORDING' | 'PAUSED' | 'FINISHED' | 'SAVED';

export interface RecordedRideRecord {
  id: string;
  userId: string;
  groupRideId: string | null;
  title: string;
  startTime: string;
  finishTime: string | null;
  activeDuration: number; // seconds
  accumulatedActiveMs: number;
  lastResumedAt: string | null;
  totalDistanceMeters: number;
  averageSpeed: number; // km/h
  maximumSpeed: number | null; // km/h
  elevationGain: number | null; // meters
  status: RecordedRideStatus;
  syncStatus: 'PENDING' | 'SYNCED';
  hideEndpoints: boolean;
  hideRiderName: boolean;
  createdAt: string;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('aeropack_recordings.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS recorded_rides (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          group_ride_id TEXT,
          title TEXT NOT NULL,
          start_time TEXT NOT NULL,
          finish_time TEXT,
          active_duration INTEGER NOT NULL DEFAULT 0,
          accumulated_active_ms INTEGER NOT NULL DEFAULT 0,
          last_resumed_at TEXT,
          total_distance_meters REAL NOT NULL DEFAULT 0,
          average_speed REAL NOT NULL DEFAULT 0,
          maximum_speed REAL,
          elevation_gain REAL,
          status TEXT NOT NULL,
          sync_status TEXT NOT NULL DEFAULT 'PENDING',
          hide_endpoints INTEGER NOT NULL DEFAULT 1,
          hide_rider_name INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS recorded_route_points (
          id TEXT PRIMARY KEY,
          ride_id TEXT NOT NULL,
          latitude REAL NOT NULL,
          longitude REAL NOT NULL,
          altitude REAL,
          accuracy REAL,
          speed REAL,
          timestamp TEXT NOT NULL,
          sequence_number INTEGER NOT NULL,
          UNIQUE (ride_id, sequence_number)
        );
        CREATE INDEX IF NOT EXISTS idx_rec_points_ride ON recorded_route_points(ride_id, sequence_number ASC);
      `);
      return db;
    })();
  }
  return dbPromise;
}

function mapRideRow(r: Record<string, unknown>): RecordedRideRecord {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    groupRideId: r.group_ride_id ? String(r.group_ride_id) : null,
    title: String(r.title),
    startTime: String(r.start_time),
    finishTime: r.finish_time ? String(r.finish_time) : null,
    activeDuration: Number(r.active_duration ?? 0),
    accumulatedActiveMs: Number(r.accumulated_active_ms ?? 0),
    lastResumedAt: r.last_resumed_at ? String(r.last_resumed_at) : null,
    totalDistanceMeters: Number(r.total_distance_meters ?? 0),
    averageSpeed: Number(r.average_speed ?? 0),
    maximumSpeed: r.maximum_speed !== null && r.maximum_speed !== undefined ? Number(r.maximum_speed) : null,
    elevationGain: r.elevation_gain !== null && r.elevation_gain !== undefined ? Number(r.elevation_gain) : null,
    status: (r.status as RecordedRideStatus) || 'SAVED',
    syncStatus: (r.sync_status as 'PENDING' | 'SYNCED') || 'PENDING',
    hideEndpoints: Boolean(r.hide_endpoints),
    hideRiderName: Boolean(r.hide_rider_name),
    createdAt: String(r.created_at),
  };
}

export const RidePersistenceService = {
  async saveRide(ride: RecordedRideRecord): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO recorded_rides (
        id, user_id, group_ride_id, title, start_time, finish_time, active_duration,
        accumulated_active_ms, last_resumed_at, total_distance_meters, average_speed,
        maximum_speed, elevation_gain, status, sync_status, hide_endpoints, hide_rider_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        finish_time = excluded.finish_time,
        active_duration = excluded.active_duration,
        accumulated_active_ms = excluded.accumulated_active_ms,
        last_resumed_at = excluded.last_resumed_at,
        total_distance_meters = excluded.total_distance_meters,
        average_speed = excluded.average_speed,
        maximum_speed = excluded.maximum_speed,
        elevation_gain = excluded.elevation_gain,
        status = excluded.status,
        sync_status = excluded.sync_status,
        hide_endpoints = excluded.hide_endpoints,
        hide_rider_name = excluded.hide_rider_name`,
      [
        ride.id,
        ride.userId,
        ride.groupRideId,
        ride.title,
        ride.startTime,
        ride.finishTime,
        ride.activeDuration,
        ride.accumulatedActiveMs,
        ride.lastResumedAt,
        ride.totalDistanceMeters,
        ride.averageSpeed,
        ride.maximumSpeed,
        ride.elevationGain,
        ride.status,
        ride.syncStatus,
        ride.hideEndpoints ? 1 : 0,
        ride.hideRiderName ? 1 : 0,
        ride.createdAt,
      ]
    );
  },

  async appendRoutePoint(point: RecordedRoutePoint): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      `INSERT OR IGNORE INTO recorded_route_points (
        id, ride_id, latitude, longitude, altitude, accuracy, speed, timestamp, sequence_number
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        point.id,
        point.rideId,
        point.latitude,
        point.longitude,
        point.altitude,
        point.accuracy,
        point.speed,
        point.timestamp,
        point.sequenceNumber,
      ]
    );
  },

  async getRideWithPoints(
    rideId: string
  ): Promise<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] } | null> {
    const db = await getDb();
    const rows = await db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM recorded_rides WHERE id = ? LIMIT 1',
      [rideId]
    );
    if (rows.length === 0) return null;
    const ptRows = await db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM recorded_route_points WHERE ride_id = ? ORDER BY sequence_number ASC',
      [rideId]
    );
    return {
      ride: mapRideRow(rows[0]),
      points: ptRows.map((p) => ({
        id: String(p.id),
        rideId: String(p.ride_id),
        latitude: Number(p.latitude),
        longitude: Number(p.longitude),
        altitude: p.altitude !== null && p.altitude !== undefined ? Number(p.altitude) : null,
        accuracy: p.accuracy !== null && p.accuracy !== undefined ? Number(p.accuracy) : null,
        speed: p.speed !== null && p.speed !== undefined ? Number(p.speed) : null,
        timestamp: String(p.timestamp),
        sequenceNumber: Number(p.sequence_number),
      })),
    };
  },

  async getRecoverableRide(
    userId: string
  ): Promise<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] } | null> {
    const db = await getDb();
    const rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM recorded_rides WHERE user_id = ? AND status IN ('RECORDING', 'PAUSED') ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
    if (rows.length === 0) return null;
    return this.getRideWithPoints(String(rows[0].id));
  },

  async listCompletedRides(userId: string): Promise<Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }>> {
    const db = await getDb();
    const rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM recorded_rides WHERE user_id = ? AND status IN ('FINISHED', 'SAVED') ORDER BY start_time DESC LIMIT 100`,
      [userId]
    );
    const results: Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }> = [];
    for (const r of rows) {
      const full = await this.getRideWithPoints(String(r.id));
      if (full) results.push(full);
    }
    return results;
  },

  async listPendingSyncRides(userId: string): Promise<Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }>> {
    const db = await getDb();
    const rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM recorded_rides WHERE user_id = ? AND status IN ('FINISHED', 'SAVED') AND sync_status = 'PENDING' ORDER BY start_time ASC LIMIT 50`,
      [userId]
    );
    const results: Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }> = [];
    for (const r of rows) {
      const full = await this.getRideWithPoints(String(r.id));
      if (full) results.push(full);
    }
    return results;
  },

  async deleteRide(rideId: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM recorded_route_points WHERE ride_id = ?', [rideId]);
    await db.runAsync('DELETE FROM recorded_rides WHERE id = ?', [rideId]);
  },
};
