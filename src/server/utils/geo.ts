export interface LatLng {
  lat: number;
  lng: number;
  ele?: number;
}

export interface TurnInstruction {
  index: number;
  lat: number;
  lng: number;
  distanceFromStartKm: number;
  instruction: string;
  maneuver: 'STRAIGHT' | 'SLIGHT_LEFT' | 'LEFT' | 'SHARP_LEFT' | 'SLIGHT_RIGHT' | 'RIGHT' | 'SHARP_RIGHT' | 'ARRIVE';
}

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDegrees(a: LatLng, b: LatLng): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function computePolylineDistanceKm(points: LatLng[]): number {
  if (points.length < 2) return 0;
  let totalM = 0;
  for (let i = 1; i < points.length; i++) {
    totalM += haversineMeters(points[i - 1], points[i]);
  }
  return Math.round((totalM / 1000) * 100) / 100;
}

export function computeElevationGainM(points: LatLng[]): number {
  let gain = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1].ele;
    const curr = points[i].ele;
    if (typeof prev === 'number' && typeof curr === 'number' && curr > prev) {
      gain += curr - prev;
    }
  }
  return Math.round(gain);
}

/**
 * Projects a point onto a polyline and returns distance off-route (meters)
 * and cumulative progress along the route (0-100%).
 */
export function projectOntoRoute(
  point: LatLng,
  routePoints: LatLng[]
): { distanceFromRouteM: number; progressPct: number; distanceAlongKm: number } {
  if (routePoints.length === 0) {
    return { distanceFromRouteM: 0, progressPct: 0, distanceAlongKm: 0 };
  }
  if (routePoints.length === 1) {
    return {
      distanceFromRouteM: haversineMeters(point, routePoints[0]),
      progressPct: 0,
      distanceAlongKm: 0,
    };
  }

  let totalLengthM = 0;
  const segLengths: number[] = [];
  const cumLengths: number[] = [0];
  for (let i = 1; i < routePoints.length; i++) {
    const len = haversineMeters(routePoints[i - 1], routePoints[i]);
    segLengths.push(len);
    totalLengthM += len;
    cumLengths.push(totalLengthM);
  }

  let minDistM = Infinity;
  let bestAlongM = 0;

  // Equirectangular local projection for segment clamping
  const cosLat = Math.cos(toRad(point.lat));
  const mPerDegLat = 111132;
  const mPerDegLng = 111320 * cosLat;

  for (let i = 0; i < routePoints.length - 1; i++) {
    const a = routePoints[i];
    const b = routePoints[i + 1];
    const ax = (a.lng - point.lng) * mPerDegLng;
    const ay = (a.lat - point.lat) * mPerDegLat;
    const bx = (b.lng - point.lng) * mPerDegLng;
    const by = (b.lat - point.lat) * mPerDegLat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0.0001) {
      t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    }
    const px = ax + t * dx;
    const py = ay + t * dy;
    const dist = Math.sqrt(px * px + py * py);
    if (dist < minDistM) {
      minDistM = dist;
      bestAlongM = cumLengths[i] + t * segLengths[i];
    }
  }

  const progressPct = totalLengthM > 0 ? Math.min(100, Math.max(0, (bestAlongM / totalLengthM) * 100)) : 0;
  return {
    distanceFromRouteM: Math.round(minDistM),
    progressPct: Math.round(progressPct * 10) / 10,
    distanceAlongKm: Math.round((bestAlongM / 1000) * 100) / 100,
  };
}

/**
 * Parses a standard GPX XML string into track/route points without heavy XML deps.
 */
export function parseGpxString(gpxXml: string): { name: string; points: LatLng[] } {
  const nameMatch = gpxXml.match(/<name[^>]*>([\s\S]*?)<\/name>/i);
  const name = nameMatch ? nameMatch[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : 'Imported GPX Route';

  const points: LatLng[] = [];
  const ptRegex = /<(?:trkpt|rtept|wpt)\b([^>]*)>([\s\S]*?)<\/(?:trkpt|rtept|wpt)>|<(?:trkpt|rtept|wpt)\b([^>]*)\/>/gi;
  let match: RegExpExecArray | null;

  while ((match = ptRegex.exec(gpxXml)) !== null) {
    const attrs = match[1] || match[3] || '';
    const inner = match[2] || '';
    const latM = attrs.match(/\blat=["']([^"']+)["']/i);
    const lngM = attrs.match(/\blon=["']([^"']+)["']/i);
    if (!latM || !lngM) continue;
    const lat = Number.parseFloat(latM[1]);
    const lng = Number.parseFloat(lngM[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const eleM = inner.match(/<ele[^>]*>([^<]+)<\/ele>/i);
    const ele = eleM ? Number.parseFloat(eleM[1]) : undefined;
    points.push({ lat, lng, ele: Number.isFinite(ele) ? ele : undefined });
  }

  return { name, points };
}

export function generateTurnInstructions(points: LatLng[]): TurnInstruction[] {
  if (points.length < 2) return [];
  const turns: TurnInstruction[] = [];
  let cumM = 0;

  for (let i = 1; i < points.length - 1; i++) {
    cumM += haversineMeters(points[i - 1], points[i]);
    const b1 = bearingDegrees(points[i - 1], points[i]);
    const b2 = bearingDegrees(points[i], points[i + 1]);
    let delta = b2 - b1;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;

    if (Math.abs(delta) >= 22) {
      let maneuver: TurnInstruction['maneuver'] = 'STRAIGHT';
      let verb = 'Continue';
      if (delta >= 22 && delta < 55) {
        maneuver = 'SLIGHT_RIGHT';
        verb = 'Keep right';
      } else if (delta >= 55 && delta < 115) {
        maneuver = 'RIGHT';
        verb = 'Turn right';
      } else if (delta >= 115) {
        maneuver = 'SHARP_RIGHT';
        verb = 'Sharp right turn';
      } else if (delta <= -22 && delta > -55) {
        maneuver = 'SLIGHT_LEFT';
        verb = 'Keep left';
      } else if (delta <= -55 && delta > -115) {
        maneuver = 'LEFT';
        verb = 'Turn left';
      } else {
        maneuver = 'SHARP_LEFT';
        verb = 'Sharp left turn';
      }

      turns.push({
        index: i,
        lat: points[i].lat,
        lng: points[i].lng,
        distanceFromStartKm: Math.round((cumM / 1000) * 10) / 10,
        instruction: `${verb} at km ${(cumM / 1000).toFixed(1)}`,
        maneuver,
      });
    }
  }

  cumM += haversineMeters(points[points.length - 2], points[points.length - 1]);
  turns.push({
    index: points.length - 1,
    lat: points[points.length - 1].lat,
    lng: points[points.length - 1].lng,
    distanceFromStartKm: Math.round((cumM / 1000) * 10) / 10,
    instruction: 'Arrive at destination',
    maneuver: 'ARRIVE',
  });

  return turns;
}
