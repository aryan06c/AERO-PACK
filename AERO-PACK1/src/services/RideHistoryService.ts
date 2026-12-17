import { aeroApi } from '@/services/api';
import type { RecordedRoutePoint } from '@/services/DistanceCalculationService';
import { RidePersistenceService, type RecordedRideRecord } from '@/services/RidePersistenceService';

export const RideHistoryService = {
  async getLocalHistory(userId: string): Promise<Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }>> {
    return RidePersistenceService.listCompletedRides(userId);
  },

  async getRideDetail(rideId: string): Promise<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] } | null> {
    return RidePersistenceService.getRideWithPoints(rideId);
  },

  async syncRideToBackend(
    token: string,
    ride: RecordedRideRecord,
    points: RecordedRoutePoint[]
  ): Promise<boolean> {
    try {
      await aeroApi.upsertRecording(token, {
        id: ride.id,
        groupRideId: ride.groupRideId,
        title: ride.title,
        startTime: ride.startTime,
        finishTime: ride.finishTime,
        activeDurationSec: ride.activeDuration,
        totalDistanceMeters: ride.totalDistanceMeters,
        averageSpeedKmh: ride.averageSpeed,
        maximumSpeedKmh: ride.maximumSpeed,
        elevationGainM: ride.elevationGain,
        status: 'SAVED',
        hideEndpoints: ride.hideEndpoints,
        hideRiderName: ride.hideRiderName,
        points: points.map((p) => ({
          id: p.id,
          latitude: p.latitude,
          longitude: p.longitude,
          altitude: p.altitude,
          accuracy: p.accuracy,
          speed: p.speed,
          timestamp: p.timestamp,
          sequenceNumber: p.sequenceNumber,
        })),
      });
      await RidePersistenceService.saveRide({ ...ride, status: 'SAVED', syncStatus: 'SYNCED' });
      return true;
    } catch {
      return false;
    }
  },

  async deleteRecordedRide(rideId: string, token?: string | null): Promise<void> {
    await RidePersistenceService.deleteRide(rideId);
    if (token) {
      await aeroApi.deleteRecording(token, rideId).catch(() => {});
    }
  },
};
