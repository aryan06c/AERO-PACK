import * as SQLite from 'expo-sqlite';

export type OfflineEventType = 'CHECKPOINT_ARRIVAL' | 'HAZARD_REPORT' | 'LOCATION_POINT' | 'SOS_EVENT';

export interface QueuedRideEvent {
  idempotencyKey: string;
  rideId: string;
  eventType: OfflineEventType;
  clientCreatedAt: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'SYNCED';
  retryCount: number;
}

let nativeDbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getNativeDb(): Promise<SQLite.SQLiteDatabase> {
  if (!nativeDbPromise) {
    nativeDbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('aeropack_offline.db');
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS offline_events (
          idempotency_key TEXT PRIMARY KEY,
          ride_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          client_created_at TEXT NOT NULL,
          payload TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING',
          retry_count INTEGER NOT NULL DEFAULT 0
        );
      `);
      return db;
    })();
  }
  return nativeDbPromise;
}

export async function enqueueOfflineEvent(
  event: Omit<QueuedRideEvent, 'status' | 'retryCount'>
): Promise<void> {
  const db = await getNativeDb();
  await db.runAsync(
    `INSERT OR IGNORE INTO offline_events (idempotency_key, ride_id, event_type, client_created_at, payload, status, retry_count)
     VALUES (?, ?, ?, ?, ?, 'PENDING', 0)`,
    [event.idempotencyKey, event.rideId, event.eventType, event.clientCreatedAt, JSON.stringify(event.payload)]
  );
}

export async function getPendingOfflineEvents(
  rideId?: string,
  includeSynced = false
): Promise<QueuedRideEvent[]> {
  const db = await getNativeDb();
  const rows = await db.getAllAsync<{
    idempotency_key: string;
    ride_id: string;
    event_type: OfflineEventType;
    client_created_at: string;
    payload: string;
    status: 'PENDING' | 'SYNCED';
    retry_count: number;
  }>(
    rideId
      ? `SELECT * FROM offline_events WHERE ride_id = ? ${includeSynced ? '' : "AND status = 'PENDING'"} ORDER BY client_created_at ASC`
      : `SELECT * FROM offline_events ${includeSynced ? '' : "WHERE status = 'PENDING'"} ORDER BY client_created_at ASC`,
    rideId ? [rideId] : []
  );

  return rows.map((r) => ({
    idempotencyKey: r.idempotency_key,
    rideId: r.ride_id,
    eventType: r.event_type,
    clientCreatedAt: r.client_created_at,
    payload: JSON.parse(r.payload) as Record<string, unknown>,
    status: r.status,
    retryCount: r.retry_count,
  }));
}

export async function markOfflineEventsSynced(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const db = await getNativeDb();
  for (const key of keys) {
    await db.runAsync(`UPDATE offline_events SET status = 'SYNCED' WHERE idempotency_key = ?`, [key]);
  }
}
