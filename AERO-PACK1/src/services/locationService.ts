import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export type AdaptiveTrackingMode =
  | 'NORMAL'
  | 'APPROACHING_CHECKPOINT'
  | 'APPROACHING_TURN'
  | 'FRAGMENTED'
  | 'STOPPED'
  | 'BATTERY_SAVER'
  | 'SOS';

export interface AdaptiveScheduleConfig {
  mode: AdaptiveTrackingMode;
  intervalSeconds: number;
  distanceFilterMeters: number;
}

export function getAdaptiveSchedule(params: {
  batterySaver: boolean;
  isStopped?: boolean;
  approachingCheckpoint?: boolean;
  sosActive?: boolean;
}): AdaptiveScheduleConfig {
  if (params.sosActive) {
    return { mode: 'SOS', intervalSeconds: 5, distanceFilterMeters: 5 };
  }
  if (params.batterySaver) {
    return { mode: 'BATTERY_SAVER', intervalSeconds: 90, distanceFilterMeters: 60 };
  }
  if (params.approachingCheckpoint) {
    return { mode: 'APPROACHING_CHECKPOINT', intervalSeconds: 15, distanceFilterMeters: 15 };
  }
  if (params.isStopped) {
    return { mode: 'STOPPED', intervalSeconds: 120, distanceFilterMeters: 50 };
  }
  return { mode: 'NORMAL', intervalSeconds: 45, distanceFilterMeters: 30 };
}

export async function checkGpsPermissionStatus(): Promise<'GRANTED' | 'DENIED' | 'UNAVAILABLE'> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    return fg.status === 'granted' ? 'GRANTED' : 'DENIED';
  } catch {
    return 'UNAVAILABLE';
  }
}

export async function requestForegroundGpsFix(): Promise<{
  lat: number;
  lng: number;
  accuracyM: number;
  speedMps: number;
  headingDeg: number;
  recordedAt: string;
}> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') {
    throw new Error('GPS permission denied by user');
  }
  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracyM: Math.round(pos.coords.accuracy ?? 12),
    speedMps: pos.coords.speed ?? 0,
    headingDeg: pos.coords.heading ?? 0,
    recordedAt: new Date(pos.timestamp || Date.now()).toISOString(),
  };
}

export async function readBatteryPercentage(): Promise<number | null> {
  if (Platform.OS === 'web') return null;
  try {
    const level = await Battery.getBatteryLevelAsync();
    if (level < 0) return null;
    return Math.round(level * 100);
  } catch {
    return null;
  }
}

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const q = s1 * s1 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * s2 * s2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(q)));
}
