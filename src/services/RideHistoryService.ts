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

  async markSavedLocally(ride: RecordedRideRecord): Promise<RecordedRideRecord> {
    const updated: RecordedRideRecord = { ...ride, status: 'SAVED' };
    await RidePersistenceService.saveRide(updated);
    return updated;
  },

  async updatePrivacy(
    ride: RecordedRideRecord,
    patch: { hideEndpoints?: boolean; hideRiderName?: boolean; title?: string },
    token?: string | null,
    points?: RecordedRoutePoint[]
  ): Promise<RecordedRideRecord> {
    const updated: RecordedRideRecord = {
      ...ride,
      hideEndpoints: patch.hideEndpoints ?? ride.hideEndpoints,
      hideRiderName: patch.hideRiderName ?? ride.hideRiderName,
      title: patch.title ?? ride.title,
      syncStatus: 'PENDING',
    };
    await RidePersistenceService.saveRide(updated);
    if (token && (updated.status === 'FINISHED' || updated.status === 'SAVED')) {
      const pts = points ?? (await RidePersistenceService.getRideWithPoints(ride.id))?.points ?? [];
      const synced = await this.syncRideToBackend(token, updated, pts);
      if (synced) {
        return { ...updated, status: 'SAVED', syncStatus: 'SYNCED' };
      }
    }
    return updated;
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

  async syncPendingRides(token: string, userId: string): Promise<number> {
    const pending = await RidePersistenceService.listPendingSyncRides(userId);
    let syncedCount = 0;
    for (const item of pending) {
      const ok = await this.syncRideToBackend(token, item.ride, item.points);
      if (ok) syncedCount++;
    }
    return syncedCount;
  },

  async deleteRecordedRide(rideId: string, token?: string | null): Promise<void> {
    await RidePersistenceService.deleteRide(rideId);
    if (token) {
      await aeroApi.deleteRecording(token, rideId).catch(() => {});
    }
  },
};
