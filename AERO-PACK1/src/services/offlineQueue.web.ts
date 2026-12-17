import AsyncStorage from '@react-native-async-storage/async-storage';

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

const WEB_QUEUE_KEY = 'aeropack_offline_event_queue';

export async function enqueueOfflineEvent(
  event: Omit<QueuedRideEvent, 'status' | 'retryCount'>
): Promise<void> {
  const existing = await getPendingOfflineEvents(event.rideId, true);
  if (!existing.some((e) => e.idempotencyKey === event.idempotencyKey)) {
    const allRaw = await AsyncStorage.getItem(WEB_QUEUE_KEY);
    const all: QueuedRideEvent[] = allRaw ? JSON.parse(allRaw) : [];
    all.push({ ...event, status: 'PENDING', retryCount: 0 });
    await AsyncStorage.setItem(WEB_QUEUE_KEY, JSON.stringify(all));
  }
}

export async function getPendingOfflineEvents(
  rideId?: string,
  includeSynced = false
): Promise<QueuedRideEvent[]> {
  const raw = await AsyncStorage.getItem(WEB_QUEUE_KEY);
  const all: QueuedRideEvent[] = raw ? JSON.parse(raw) : [];
  return all.filter((e) => {
    if (rideId && e.rideId !== rideId) return false;
    if (!includeSynced && e.status !== 'PENDING') return false;
    return true;
  });
}

export async function markOfflineEventsSynced(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const raw = await AsyncStorage.getItem(WEB_QUEUE_KEY);
  const all: QueuedRideEvent[] = raw ? JSON.parse(raw) : [];
  const set = new Set(keys);
  const updated = all.map((e) => (set.has(e.idempotencyKey) ? { ...e, status: 'SYNCED' as const } : e));
  await AsyncStorage.setItem(WEB_QUEUE_KEY, JSON.stringify(updated));
}
