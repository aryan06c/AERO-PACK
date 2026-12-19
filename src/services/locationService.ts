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
  if (!navigator.geolocation) return 'UNAVAILABLE';
  try {
    const permission = await navigator.permissions.query({ name: 'geolocation' });
    return permission.state === 'granted' ? 'GRANTED' : 'DENIED';
  } catch {
    return 'UNAVAILABLE';
  }
}

export async function requestForegroundGpsFix() {
  const position = await new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Browser geolocation is unavailable.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, (error) => reject(new Error(error.message)), {
      timeout: 12000,
    });
  });

  return {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
    accuracyM: Math.round(position.coords.accuracy),
    speedMps: position.coords.speed ?? 0,
    headingDeg: position.coords.heading ?? 0,
    recordedAt: new Date(position.timestamp).toISOString(),
  };
}

export async function readBatteryPercentage(): Promise<number | null> {
  return null;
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
