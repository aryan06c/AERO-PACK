import { getDb } from '../db/index.js';
import { haversineMeters } from '../utils/geo.js';
export function classifyLocationFreshness(recordedAtIso, connectivity) {
    if (!recordedAtIso) {
        return { freshness: 'LOCATION_UNAVAILABLE', ageSeconds: null };
    }
    const ageMs = Date.now() - new Date(recordedAtIso).getTime();
    const ageSeconds = Math.max(0, Math.round(ageMs / 1000));
    if (connectivity === 'OFFLINE' && ageSeconds > 120) {
        return { freshness: 'OFFLINE', ageSeconds };
    }
    if (ageSeconds <= 60) {
        return { freshness: 'LIVE', ageSeconds };
    }
    if (ageSeconds <= 300) {
        return { freshness: 'LAST_SEEN', ageSeconds };
    }
    return { freshness: 'OFFLINE', ageSeconds };
}
/**
 * Computes peloton snapshot and fragmentation metrics.
 * Rule: Never classify offline riders as physically FALLING_BEHIND solely because their connection is unavailable.
 */
export async function computePelotonSummary(rideId) {
    const db = getDb();
    const rideRes = await db.query('SELECT leader_id, status FROM rides WHERE id = $1', [rideId]);
    const ride = rideRes.rows[0];
    if (!ride) {
        throw new Error('Ride not found');
    }
    const rowsRes = await db.query(`SELECT
      rm.user_id,
      u.full_name,
      rm.role_in_ride,
      rm.peloton_status,
      rm.location_sharing_enabled,
      rl.lat,
      rl.lng,
      rl.accuracy_m,
      rl.speed_mps,
      rl.heading_deg,
      rl.route_progress_pct,
      rl.distance_from_route_m,
      rl.source,
      rl.recorded_at,
      ds.battery_pct,
      ds.connectivity,
      ds.gps_mode,
      ds.ble_peers_nearby
     FROM ride_members rm
     JOIN users u ON u.id = rm.user_id
     LEFT JOIN rider_locations rl ON rl.ride_id = rm.ride_id AND rl.user_id = rm.user_id
     LEFT JOIN device_status ds ON ds.ride_id = rm.ride_id AND ds.user_id = rm.user_id
     WHERE rm.ride_id = $1 AND rm.left_at IS NULL`, [rideId]);
    const sosRes = await db.query(`SELECT rider_id FROM sos_requests WHERE ride_id = $1 AND status != 'RESOLVED'`, [rideId]);
    const sosSet = new Set(sosRes.rows.map((r) => r.rider_id));
    const leaderRow = rowsRes.rows.find((r) => r.user_id === ride.leader_id || r.role_in_ride === 'LEADER');
    const leaderCoords = leaderRow && leaderRow.lat !== null && leaderRow.lng !== null
        ? { lat: Number(leaderRow.lat), lng: Number(leaderRow.lng) }
        : null;
    let maxSpreadM = 0;
    let activeCount = 0;
    let onRouteCount = 0;
    let behindCount = 0;
    let stoppedCount = 0;
    let offlineCount = 0;
    const riders = rowsRes.rows.map((r) => {
        const sharing = Boolean(r.location_sharing_enabled) && ride.status !== 'ENDED';
        const hasCoords = sharing && r.lat !== null && r.lng !== null;
        const { freshness, ageSeconds } = hasCoords
            ? classifyLocationFreshness(r.recorded_at, r.connectivity)
            : { freshness: 'LOCATION_UNAVAILABLE', ageSeconds: null };
        const distLeaderM = hasCoords && leaderCoords
            ? Math.round(haversineMeters({ lat: Number(r.lat), lng: Number(r.lng) }, leaderCoords))
            : 0;
        const distRouteM = Number(r.distance_from_route_m ?? 0);
        const speedKmh = r.speed_mps ? Math.round(Number(r.speed_mps) * 3.6 * 10) / 10 : 0;
        let status = 'READY';
        if (sosSet.has(r.user_id)) {
            status = 'SOS';
        }
        else if (ride.status !== 'ACTIVE') {
            status = 'READY';
        }
        else if (freshness === 'OFFLINE' || freshness === 'LOCATION_UNAVAILABLE') {
            // Never classify offline riders as physically behind solely because connectivity is unavailable
            status = 'OFFLINE';
            offlineCount++;
        }
        else {
            activeCount++;
            if (distLeaderM > maxSpreadM)
                maxSpreadM = distLeaderM;
            if (distLeaderM > 2500 || distRouteM > 350) {
                status = 'FALLING_BEHIND';
                behindCount++;
            }
            else if (speedKmh < 2.0) {
                status = 'STOPPED';
                stoppedCount++;
            }
            else {
                status = 'ON_ROUTE';
                onRouteCount++;
            }
        }
        return {
            userId: r.user_id,
            fullName: r.full_name,
            roleInRide: r.role_in_ride,
            pelotonStatus: status,
            freshness,
            locationAgeSeconds: ageSeconds,
            lat: hasCoords ? Number(r.lat) : null,
            lng: hasCoords ? Number(r.lng) : null,
            accuracyM: r.accuracy_m !== null ? Number(r.accuracy_m) : null,
            speedKmh,
            headingDeg: r.heading_deg !== null ? Number(r.heading_deg) : null,
            routeProgressPct: Number(r.route_progress_pct ?? 0),
            distanceFromLeaderM: distLeaderM,
            distanceFromRouteM: distRouteM,
            source: r.source,
            batteryPct: r.battery_pct !== null ? Number(r.battery_pct) : null,
            connectivity: r.connectivity ?? (freshness === 'OFFLINE' ? 'OFFLINE' : 'ONLINE'),
            gpsMode: r.gps_mode ?? 'NORMAL',
            blePeersNearby: Number(r.ble_peers_nearby ?? 0),
            recordedAt: r.recorded_at,
        };
    });
    const leaderSnapshot = riders.find((r) => r.userId === ride.leader_id || r.roleInRide === 'LEADER');
    return {
        rideId,
        totalRiders: riders.length,
        activeRiders: activeCount,
        onRouteRiders: onRouteCount,
        fallingBehindRiders: behindCount,
        stoppedRiders: stoppedCount,
        offlineRiders: offlineCount,
        activeSosCount: sosSet.size,
        leaderLocation: leaderSnapshot && leaderSnapshot.lat !== null && leaderSnapshot.lng !== null
            ? {
                userId: leaderSnapshot.userId,
                fullName: leaderSnapshot.fullName,
                lat: leaderSnapshot.lat,
                lng: leaderSnapshot.lng,
                freshness: leaderSnapshot.freshness,
                ageSeconds: leaderSnapshot.locationAgeSeconds,
                recordedAt: leaderSnapshot.recordedAt,
            }
            : null,
        fragmentationSpreadM: maxSpreadM,
        riders,
    };
}
/**
 * Finds the closest eligible responder with fresh location data (<= 120s old),
 * preferring MEDIC / SWEEP / LEADER roles when distances are comparable.
 */
export async function findClosestEligibleResponder(rideId, sosRiderId, sosPoint) {
    const summary = await computePelotonSummary(rideId);
    const candidates = summary.riders
        .filter((r) => r.userId !== sosRiderId)
        .filter((r) => r.lat !== null && r.lng !== null)
        .filter((r) => r.freshness === 'LIVE' || (r.locationAgeSeconds !== null && r.locationAgeSeconds <= 180))
        .filter((r) => r.pelotonStatus !== 'SOS')
        .map((r) => {
        const distanceM = Math.round(haversineMeters(sosPoint, { lat: r.lat, lng: r.lng }));
        const rolePriorityBonus = r.roleInRide === 'MEDIC' ? -300 : r.roleInRide === 'SWEEP' ? -200 : r.roleInRide === 'LEADER' ? -100 : 0;
        return {
            userId: r.userId,
            fullName: r.fullName,
            roleInRide: r.roleInRide,
            distanceM,
            score: distanceM + rolePriorityBonus,
            etaMinutes: Math.max(1, Math.round(distanceM / 350)), // ~21 km/h cycling response pace
        };
    })
        .sort((a, b) => a.score - b.score);
    if (candidates.length === 0)
        return null;
    const best = candidates[0];
    return {
        userId: best.userId,
        fullName: best.fullName,
        roleInRide: best.roleInRide,
        distanceM: best.distanceM,
        etaMinutes: best.etaMinutes,
    };
}
