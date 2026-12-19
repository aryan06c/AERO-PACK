import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RecordedRoutePoint } from '@/services/DistanceCalculationService';

export type RecordedRideStatus = 'RECORDING' | 'PAUSED' | 'FINISHED' | 'SAVED';

export interface RecordedRideRecord {
  id: string;
  userId: string;
  groupRideId: string | null;
  title: string;
  startTime: string;
  finishTime: string | null;
  activeDuration: number;
  accumulatedActiveMs: number;
  lastResumedAt: string | null;
  totalDistanceMeters: number;
  averageSpeed: number;
  maximumSpeed: number | null;
  elevationGain: number | null;
  status: RecordedRideStatus;
  syncStatus: 'PENDING' | 'SYNCED';
  hideEndpoints: boolean;
  hideRiderName: boolean;
  createdAt: string;
}

const RIDES_KEY = 'aeropack_recorded_rides_v1';
const POINTS_PREFIX = 'aeropack_recorded_points_v1_';

async function loadAllRides(): Promise<RecordedRideRecord[]> {
  const raw = await AsyncStorage.getItem(RIDES_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as RecordedRideRecord[];
  } catch {
    return [];
  }
}

async function saveAllRides(rides: RecordedRideRecord[]): Promise<void> {
  await AsyncStorage.setItem(RIDES_KEY, JSON.stringify(rides));
}

async function loadPoints(rideId: string): Promise<RecordedRoutePoint[]> {
  const raw = await AsyncStorage.getItem(`${POINTS_PREFIX}${rideId}`);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as RecordedRoutePoint[];
  } catch {
    return [];
  }
}

export const RidePersistenceService = {
  async saveRide(ride: RecordedRideRecord): Promise<void> {
    const all = await loadAllRides();
    const idx = all.findIndex((r) => r.id === ride.id);
    if (idx >= 0) {
      all[idx] = ride;
    } else {
      all.unshift(ride);
    }
    await saveAllRides(all);
  },

  async appendRoutePoint(point: RecordedRoutePoint): Promise<void> {
    const pts = await loadPoints(point.rideId);
    if (pts.some((p) => p.sequenceNumber === point.sequenceNumber || p.id === point.id)) {
      return;
    }
    pts.push(point);
    await AsyncStorage.setItem(`${POINTS_PREFIX}${point.rideId}`, JSON.stringify(pts));
  },

  async getRideWithPoints(
    rideId: string
  ): Promise<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] } | null> {
    const all = await loadAllRides();
    const ride = all.find((r) => r.id === rideId);
    if (!ride) return null;
    const points = await loadPoints(rideId);
    return { ride, points };
  },

  async getRecoverableRide(
    userId: string
  ): Promise<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] } | null> {
    const all = await loadAllRides();
    const found = all.find((r) => r.userId === userId && (r.status === 'RECORDING' || r.status === 'PAUSED'));
    if (!found) return null;
    const points = await loadPoints(found.id);
    return { ride: found, points };
  },

  async listCompletedRides(userId: string): Promise<Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }>> {
    const all = await loadAllRides();
    const mine = all
      .filter((r) => r.userId === userId && (r.status === 'FINISHED' || r.status === 'SAVED'))
      .sort((a, b) => b.startTime.localeCompare(a.startTime));
    const out: Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }> = [];
    for (const r of mine) {
      const points = await loadPoints(r.id);
      out.push({ ride: r, points });
    }
    return out;
  },

  async listPendingSyncRides(userId: string): Promise<Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }>> {
    const all = await loadAllRides();
    const mine = all
      .filter(
        (r) =>
          r.userId === userId &&
          (r.status === 'FINISHED' || r.status === 'SAVED') &&
          r.syncStatus === 'PENDING'
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    const out: Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }> = [];
    for (const r of mine) {
      const points = await loadPoints(r.id);
      out.push({ ride: r, points });
    }
    return out;
  },

  async deleteRide(rideId: string): Promise<void> {
    const all = await loadAllRides();
    await saveAllRides(all.filter((r) => r.id !== rideId));
    await AsyncStorage.removeItem(`${POINTS_PREFIX}${rideId}`);
  },
};
