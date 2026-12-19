export interface RecordedRoutePoint {
  id: string;
  rideId: string;
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number | null;
  speed: number | null; // m/s
  timestamp: string;
  sequenceNumber: number;
}

export interface GpsValidationResult {
  accepted: boolean;
  reason?: 'INVALID_COORDS' | 'POOR_ACCURACY' | 'DUPLICATE_POINT' | 'IMPOSSIBLE_JUMP';
  segmentDistanceM: number;
  derivedSpeedMps: number;
}

const EARTH_RADIUS_M = 6371000;
export const MAX_ACCEPTABLE_ACCURACY_M = 45;
export const MIN_MOVEMENT_METERS = 3;
export const MAX_REALISTIC_CYCLING_MPS = 28; // ~100.8 km/h

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function validateAndFilterGpsPoint(
  candidate: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    speed: number | null;
    timestamp: string;
  },
  previous: RecordedRoutePoint | null
): GpsValidationResult {
  if (
    !Number.isFinite(candidate.latitude) ||
    !Number.isFinite(candidate.longitude) ||
    Math.abs(candidate.latitude) > 90 ||
    Math.abs(candidate.longitude) > 180
  ) {
    return { accepted: false, reason: 'INVALID_COORDS', segmentDistanceM: 0, derivedSpeedMps: 0 };
  }

  if (candidate.accuracy !== null && candidate.accuracy > MAX_ACCEPTABLE_ACCURACY_M) {
    return { accepted: false, reason: 'POOR_ACCURACY', segmentDistanceM: 0, derivedSpeedMps: 0 };
  }

  if (!previous) {
    const safeSpeed =
      candidate.speed !== null && candidate.speed >= 0 && candidate.speed <= MAX_REALISTIC_CYCLING_MPS
        ? candidate.speed
        : 0;
    return { accepted: true, segmentDistanceM: 0, derivedSpeedMps: safeSpeed };
  }

  const prevMs = new Date(previous.timestamp).getTime();
  const currMs = new Date(candidate.timestamp).getTime();
  const dtSec = (currMs - prevMs) / 1000;

  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return { accepted: false, reason: 'DUPLICATE_POINT', segmentDistanceM: 0, derivedSpeedMps: 0 };
  }

  const distM = haversineMeters(
    previous.latitude,
    previous.longitude,
    candidate.latitude,
    candidate.longitude
  );

  // Ignore GPS drift / stationary duplicates
  if (distM < MIN_MOVEMENT_METERS) {
    return { accepted: false, reason: 'DUPLICATE_POINT', segmentDistanceM: 0, derivedSpeedMps: 0 };
  }

  const computedSpeed = distM / dtSec;
  if (computedSpeed > MAX_REALISTIC_CYCLING_MPS || (distM > 500 && dtSec < 3)) {
    return { accepted: false, reason: 'IMPOSSIBLE_JUMP', segmentDistanceM: 0, derivedSpeedMps: 0 };
  }

  const reportedSpeed =
    candidate.speed !== null && candidate.speed >= 0 && candidate.speed <= MAX_REALISTIC_CYCLING_MPS
      ? candidate.speed
      : computedSpeed;

  return {
    accepted: true,
    segmentDistanceM: distM,
    derivedSpeedMps: reportedSpeed,
  };
}

export function computeReliableElevationGain(points: RecordedRoutePoint[]): number | null {
  const validElevations = points.filter(
    (p) => p.altitude !== null && (p.accuracy === null || p.accuracy <= 25)
  );
  if (validElevations.length < 3) return null;

  let gain = 0;
  let baseline = validElevations[0].altitude!;
  for (let i = 1; i < validElevations.length; i++) {
    const alt = validElevations[i].altitude!;
    const delta = alt - baseline;
    // Filter out +-2.5m barometric/GPS altitude jitter
    if (delta >= 2.5) {
      gain += delta;
      baseline = alt;
    } else if (delta <= -2.5) {
      baseline = alt;
    }
  }
  return Math.round(gain);
}

export function computeReliableMaxSpeedKmh(points: RecordedRoutePoint[]): number | null {
  let maxMps = 0;
  let reliableCount = 0;
  for (const p of points) {
    if (p.speed !== null && p.speed > 0 && p.speed <= MAX_REALISTIC_CYCLING_MPS && (p.accuracy === null || p.accuracy <= 25)) {
      reliableCount++;
      if (p.speed > maxMps) maxMps = p.speed;
    }
  }
  if (reliableCount < 2 || maxMps <= 0) return null;
  return Math.round(maxMps * 3.6 * 10) / 10;
}

export function formatDurationHms(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = String(Math.floor(s / 3600)).padStart(2, '0');
  const mins = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const secs = String(s % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
}
