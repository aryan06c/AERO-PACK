import {
  computeReliableElevationGain,
  computeReliableMaxSpeedKmh,
  type RecordedRoutePoint,
} from '@/services/DistanceCalculationService';
import type { RecordedRideRecord } from '@/services/RidePersistenceService';

export interface ComputedRideSummary {
  id: string;
  title: string;
  totalDistanceKm: number;
  activeDurationSec: number;
  averageSpeedKmh: number;
  maximumSpeedKmh: number | null;
  elevationGainM: number | null;
  startTime: string;
  finishTime: string;
  startCoordLabel: string;
  finishCoordLabel: string;
  pointCount: number;
}

export const RideSummaryService = {
  buildSummary(ride: RecordedRideRecord, points: RecordedRoutePoint[]): ComputedRideSummary {
    const distKm = Math.round((ride.totalDistanceMeters / 1000) * 100) / 100;
    const hours = ride.activeDuration / 3600;
    const avgSpeed = hours > 0.001 ? Math.round((distKm / hours) * 10) / 10 : ride.averageSpeed || 0;
    const maxSpeed = ride.maximumSpeed ?? computeReliableMaxSpeedKmh(points);
    const elevGain = ride.elevationGain ?? computeReliableElevationGain(points);

    const first = points[0];
    const last = points[points.length - 1];

    const startLabel =
      ride.hideEndpoints || !first
        ? 'Protected (Hidden for Privacy)'
        : `${first.latitude.toFixed(4)}, ${first.longitude.toFixed(4)}`;
    const finishLabel =
      ride.hideEndpoints || !last
        ? 'Protected (Hidden for Privacy)'
        : `${last.latitude.toFixed(4)}, ${last.longitude.toFixed(4)}`;

    return {
      id: ride.id,
      title: ride.title,
      totalDistanceKm: distKm,
      activeDurationSec: ride.activeDuration,
      averageSpeedKmh: avgSpeed,
      maximumSpeedKmh: maxSpeed,
      elevationGainM: elevGain,
      startTime: ride.startTime,
      finishTime: ride.finishTime || new Date().toISOString(),
      startCoordLabel: startLabel,
      finishCoordLabel: finishLabel,
      pointCount: points.length,
    };
  },
};
