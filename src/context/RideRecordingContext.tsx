import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAeroPack } from '@/context/AeroPackContext';
import { aeroApi } from '@/services/api';
import {
  computeReliableElevationGain,
  computeReliableMaxSpeedKmh,
  validateAndFilterGpsPoint,
  type RecordedRoutePoint,
} from '@/services/DistanceCalculationService';
import {
  LocationTrackingService,
  type LocationErrorCode,
  type RawGpsFix,
} from '@/services/LocationTrackingService';
import { RideHistoryService } from '@/services/RideHistoryService';
import {
  RidePersistenceService,
  type RecordedRideRecord,
} from '@/services/RidePersistenceService';

export type RecordingState = 'READY' | 'RECORDING' | 'PAUSED' | 'FINISHED';

interface RideRecordingContextValue {
  state: RecordingState;
  activeRecording: RecordedRideRecord | null;
  points: RecordedRoutePoint[];
  currentPosition: RawGpsFix | null;
  lastFinishedRideId: string | null;
  recoverableRide: { ride: RecordedRideRecord; points: RecordedRoutePoint[] } | null;
  elapsedSeconds: number;
  currentSpeedKmh: number;
  averageSpeedKmh: number;
  totalDistanceKm: number;
  gpsAccuracyM: number | null;
  gpsStatusLabel: string;
  gpsWarning: string | null;
  platformWarning: string | null;
  gpsErrorCode: LocationErrorCode | null;
  backgroundSupported: boolean;
  lastFixAt: string | null;
  isTransitioning: boolean;
  hasActiveSession: boolean;

  startRecording: () => Promise<boolean>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<boolean>;
  finishRecording: () => Promise<string | null>;
  discardRecording: () => Promise<void>;
  recoverPendingRide: () => Promise<void>;
  dismissRecoveryPrompt: () => Promise<void>;
  saveRideLocallyAndSync: (rideId: string) => Promise<{ ok: boolean; synced: boolean; message: string }>;
  resetToReady: () => void;
}

const RideRecordingContext = createContext<RideRecordingContextValue | null>(null);

function makeUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function RideRecordingProvider({ children }: { children: React.ReactNode }) {
  const { token, user, activeRide, settings } = useAeroPack();

  const [state, setState] = useState<RecordingState>('READY');
  const [activeRecording, setActiveRecording] = useState<RecordedRideRecord | null>(null);
  const [points, setPoints] = useState<RecordedRoutePoint[]>([]);
  const [currentPosition, setCurrentPosition] = useState<RawGpsFix | null>(null);
  const [lastFinishedRideId, setLastFinishedRideId] = useState<string | null>(null);
  const [recoverableRide, setRecoverableRide] = useState<{
    ride: RecordedRideRecord;
    points: RecordedRoutePoint[];
  } | null>(null);

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState(0);
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [gpsStatusLabel, setGpsStatusLabel] = useState('GPS STANDBY');
  const [gpsWarning, setGpsWarning] = useState<string | null>(null);
  const [platformWarning, setPlatformWarning] = useState<string | null>(null);
  const [gpsErrorCode, setGpsErrorCode] = useState<LocationErrorCode | null>(null);
  const [backgroundSupported, setBackgroundSupported] = useState(true);
  const [lastFixAt, setLastFixAt] = useState<string | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);

  const stateRef = useRef<RecordingState>('READY');
  const recordingRef = useRef<RecordedRideRecord | null>(null);
  const pointsRef = useRef<RecordedRoutePoint[]>([]);
  const transitionLockRef = useRef(false);
  const lastGroupForwardMsRef = useRef(0);
  const lastFixReceivedMsRef = useRef<number>(0);
  const lastMovingFixMsRef = useRef<number>(0);
  const activeRideRef = useRef(activeRide);
  const settingsRef = useRef(settings);

  stateRef.current = state;
  recordingRef.current = activeRecording;
  pointsRef.current = points;
  activeRideRef.current = activeRide;
  settingsRef.current = settings;

  // Check for unfinished recording on startup (crash / app restart recovery)
  useEffect(() => {
    if (!user?.id) return;
    RidePersistenceService.getRecoverableRide(user.id)
      .then((found) => {
        if (found) {
          setRecoverableRide(found);
        }
      })
      .catch(() => {});
  }, [user?.id]);

  // Background sync for any completed rides recorded while offline
  useEffect(() => {
    if (!token || !user?.id) return;
    RideHistoryService.syncPendingRides(token, user.id).catch(() => {});
  }, [token, user?.id]);

  const recordingId = activeRecording?.id;
  // Active elapsed time ticker (only counts while state === 'RECORDING') + GPS signal-loss watchdog
  useEffect(() => {
    if (state !== 'RECORDING' || !recordingId) return;
    const tick = () => {
      const baseMs = recordingRef.current?.accumulatedActiveMs || 0;
      const resumedAt = recordingRef.current?.lastResumedAt;
      const resumedMs = resumedAt ? Math.max(0, Date.now() - new Date(resumedAt).getTime()) : 0;
      setElapsedSeconds(Math.floor((baseMs + resumedMs) / 1000));

      const now = Date.now();
      if (lastMovingFixMsRef.current > 0 && now - lastMovingFixMsRef.current > 6_000) {
        setCurrentSpeedKmh(0);
      }
      if (lastFixReceivedMsRef.current > 0 && now - lastFixReceivedMsRef.current > 18_000) {
        setGpsStatusLabel('GPS SIGNAL LOST');
        setGpsWarning('No GPS fix received recently. Recording will continue automatically when signal returns.');
        setGpsErrorCode('SIGNAL_LOST');
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [state, recordingId]);

  // Shared GPS listener: feeds personal RideRecording AND forwards throttled points to active Group Ride if enabled
  useEffect(() => {
    const onFix = async (fix: RawGpsFix) => {
      lastFixReceivedMsRef.current = Date.now();
      setLastFixAt(fix.timestamp);
      setCurrentPosition(fix);
      setGpsAccuracyM(fix.accuracy !== null ? Math.round(fix.accuracy) : null);

      if (fix.accuracy !== null && fix.accuracy > 45) {
        setGpsStatusLabel(`POOR GPS (±${Math.round(fix.accuracy)}m)`);
        setGpsWarning(`GPS accuracy is low (±${Math.round(fix.accuracy)}m). Waiting for clearer signal before adding distance.`);
      } else {
        setGpsErrorCode(null);
        setGpsStatusLabel(fix.accuracy !== null ? `GPS LOCK (±${Math.round(fix.accuracy)}m)` : 'GPS LOCK');
        setGpsWarning(null);
      }

      // Forward to active group ride (shared location pipeline, independent of personal pause/finish)
      const currentGroupRide = activeRideRef.current;
      const currentSettings = settingsRef.current;
      if (
        token &&
        currentGroupRide &&
        currentGroupRide.status === 'ACTIVE' &&
        currentSettings.locationSharing &&
        Date.now() - lastGroupForwardMsRef.current >= (currentSettings.batterySaver ? 60_000 : 30_000)
      ) {
        lastGroupForwardMsRef.current = Date.now();
        aeroApi
          .submitLocationBatch(token, currentGroupRide.id, {
            samples: [
              {
                lat: fix.latitude,
                lng: fix.longitude,
                accuracyM: fix.accuracy ?? undefined,
                speedMps: fix.speed ?? undefined,
                headingDeg: fix.heading ?? undefined,
                source: 'GPS',
                recordedAt: fix.timestamp,
              },
            ],
            deviceStatus: {
              connectivity: 'ONLINE',
              gpsMode: currentSettings.batterySaver ? 'BATTERY_SAVER' : 'NORMAL',
            },
          })
          .catch(() => {});
      }

      // Only add points and distance when strictly in RECORDING state (never while PAUSED!)
      if (stateRef.current !== 'RECORDING' || !recordingRef.current) return;

      const prevPoint =
        pointsRef.current.length > 0 ? pointsRef.current[pointsRef.current.length - 1] : null;
      const validation = validateAndFilterGpsPoint(
        {
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracy: fix.accuracy,
          speed: fix.speed,
          timestamp: fix.timestamp,
        },
        prevPoint
      );

      if (!validation.accepted) {
        if (validation.reason === 'IMPOSSIBLE_JUMP') {
          setGpsWarning('Filtered sudden GPS jump to keep ride distance accurate.');
        } else if (validation.reason === 'DUPLICATE_POINT' && fix.speed !== null && fix.speed < 0.4) {
          setCurrentSpeedKmh(0);
        }
        return;
      }

      const currentRec = recordingRef.current;
      const nextPoint: RecordedRoutePoint = {
        id: makeUuid(),
        rideId: currentRec.id,
        latitude: fix.latitude,
        longitude: fix.longitude,
        altitude: fix.altitude,
        accuracy: fix.accuracy,
        speed: validation.derivedSpeedMps,
        timestamp: fix.timestamp,
        sequenceNumber: pointsRef.current.length,
      };

      const updatedPoints = [...pointsRef.current, nextPoint];
      const newDistM = currentRec.totalDistanceMeters + validation.segmentDistanceM;
      const activeMs =
        currentRec.accumulatedActiveMs +
        (currentRec.lastResumedAt
          ? Math.max(0, Date.now() - new Date(currentRec.lastResumedAt).getTime())
          : 0);
      const activeSec = Math.max(1, Math.floor(activeMs / 1000));
      const avgKmh = Math.round(((newDistM / 1000) / (activeSec / 3600)) * 10) / 10;

      const updatedRide: RecordedRideRecord = {
        ...currentRec,
        totalDistanceMeters: newDistM,
        activeDuration: activeSec,
        averageSpeed: Number.isFinite(avgKmh) ? avgKmh : 0,
      };

      // Update refs synchronously BEFORE awaiting storage so rapid duplicate fixes from FG+BG tasks never double-count
      pointsRef.current = updatedPoints;
      recordingRef.current = updatedRide;
      lastMovingFixMsRef.current = Date.now();

      setCurrentSpeedKmh(
        validation.derivedSpeedMps >= 0.4 ? Math.round(validation.derivedSpeedMps * 3.6 * 10) / 10 : 0
      );
      setPoints(updatedPoints);
      setActiveRecording(updatedRide);

      try {
        await RidePersistenceService.appendRoutePoint(nextPoint);
        await RidePersistenceService.saveRide(updatedRide);
      } catch {
        setGpsWarning('Storage error while saving GPS point. Check available device storage.');
      }
    };

    const onError = (code: LocationErrorCode, message: string) => {
      setGpsErrorCode(code);
      if (code === 'BACKGROUND_DENIED' || code === 'BROWSER_BACKGROUND_UNSUPPORTED') {
        setPlatformWarning(message);
        return;
      }
      setGpsWarning(message);
      setGpsStatusLabel(
        code === 'GPS_DISABLED'
          ? 'GPS OFF'
          : code === 'PERMISSION_DENIED'
          ? 'NO PERMISSION'
          : 'GPS WEAK'
      );
    };

    return LocationTrackingService.subscribe(onFix, onError);
  }, [token]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (transitionLockRef.current || stateRef.current === 'RECORDING') return false;
    if (!user?.id) return false;
    transitionLockRef.current = true;
    setIsTransitioning(true);
    try {
      const perms = await LocationTrackingService.startSharedTracking({
        batterySaver: settingsRef.current.batterySaver,
      });
      setBackgroundSupported(perms.backgroundGranted);
      setPlatformWarning(perms.platformWarning ?? null);

      if (!perms.servicesEnabled) {
        setGpsErrorCode('GPS_DISABLED');
        setGpsStatusLabel('GPS OFF');
        setGpsWarning('Device GPS / Location Services are turned off. Enable Location in device settings.');
        return false;
      }
      if (!perms.foregroundGranted) {
        setGpsErrorCode('PERMISSION_DENIED');
        setGpsStatusLabel('NO PERMISSION');
        setGpsWarning('Location permission is required to record your ride distance and route.');
        return false;
      }

      const lastKnown = await LocationTrackingService.getLastKnownPosition();
      if (lastKnown) {
        setCurrentPosition(lastKnown);
      }

      const now = new Date().toISOString();
      const groupRide = activeRideRef.current;
      const ride: RecordedRideRecord = {
        id: makeUuid(),
        userId: user.id,
        groupRideId: groupRide?.id ?? null,
        title: groupRide
          ? `${groupRide.title} (Personal)`
          : `AeroPack Ride ${new Date().toLocaleDateString()}`,
        startTime: now,
        finishTime: null,
        activeDuration: 0,
        accumulatedActiveMs: 0,
        lastResumedAt: now,
        totalDistanceMeters: 0,
        averageSpeed: 0,
        maximumSpeed: null,
        elevationGain: null,
        status: 'RECORDING',
        syncStatus: 'PENDING',
        hideEndpoints: true,
        hideRiderName: false,
        createdAt: now,
      };

      await RidePersistenceService.saveRide(ride);
      pointsRef.current = [];
      recordingRef.current = ride;
      stateRef.current = 'RECORDING';
      lastFixReceivedMsRef.current = Date.now();
      lastMovingFixMsRef.current = 0;

      setRecoverableRide(null);
      setPoints([]);
      setElapsedSeconds(0);
      setCurrentSpeedKmh(0);
      setLastFinishedRideId(null);
      setActiveRecording(ride);
      setState('RECORDING');
      setGpsErrorCode(null);
      setGpsWarning(null);
      setGpsStatusLabel('SEARCHING GPS...');
      return true;
    } catch (err) {
      setGpsWarning((err as Error).message || 'Could not start ride recording.');
      return false;
    } finally {
      transitionLockRef.current = false;
      setIsTransitioning(false);
    }
  }, [user?.id]);

  const pauseRecording = useCallback(async (): Promise<void> => {
    if (transitionLockRef.current || stateRef.current !== 'RECORDING' || !recordingRef.current) return;
    transitionLockRef.current = true;
    setIsTransitioning(true);
    try {
      const rec = recordingRef.current;
      const segmentMs = rec.lastResumedAt
        ? Math.max(0, Date.now() - new Date(rec.lastResumedAt).getTime())
        : 0;
      const nextAccumulated = rec.accumulatedActiveMs + segmentMs;
      const nextSec = Math.floor(nextAccumulated / 1000);

      const updated: RecordedRideRecord = {
        ...rec,
        accumulatedActiveMs: nextAccumulated,
        activeDuration: nextSec,
        lastResumedAt: null,
        status: 'PAUSED',
      };
      await RidePersistenceService.saveRide(updated);
      recordingRef.current = updated;
      stateRef.current = 'PAUSED';

      // For solo rides, stop high-frequency GPS while paused to save battery.
      // When a group ride is active with sharing on, keep shared tracking running independently!
      const keepForGroupRide =
        activeRideRef.current?.status === 'ACTIVE' && settingsRef.current.locationSharing;
      if (!keepForGroupRide) {
        await LocationTrackingService.stopSharedTracking();
      }

      setActiveRecording(updated);
      setElapsedSeconds(nextSec);
      setCurrentSpeedKmh(0);
      setState('PAUSED');
      setGpsStatusLabel('PAUSED');
    } finally {
      transitionLockRef.current = false;
      setIsTransitioning(false);
    }
  }, []);

  const resumeRecording = useCallback(async (): Promise<boolean> => {
    if (transitionLockRef.current || stateRef.current !== 'PAUSED' || !recordingRef.current) return false;
    transitionLockRef.current = true;
    setIsTransitioning(true);
    try {
      const perms = await LocationTrackingService.startSharedTracking({
        batterySaver: settingsRef.current.batterySaver,
      });
      setBackgroundSupported(perms.backgroundGranted);
      setPlatformWarning(perms.platformWarning ?? null);

      if (!perms.servicesEnabled) {
        setGpsErrorCode('GPS_DISABLED');
        setGpsStatusLabel('GPS OFF');
        setGpsWarning('Device GPS is turned off. Enable Location Services to resume recording.');
        return false;
      }
      if (!perms.foregroundGranted) {
        setGpsErrorCode('PERMISSION_DENIED');
        setGpsStatusLabel('NO PERMISSION');
        setGpsWarning('Location permission is required to resume recording.');
        return false;
      }

      const now = new Date().toISOString();
      const updated: RecordedRideRecord = {
        ...recordingRef.current,
        lastResumedAt: now,
        status: 'RECORDING',
      };
      await RidePersistenceService.saveRide(updated);
      recordingRef.current = updated;
      stateRef.current = 'RECORDING';
      lastFixReceivedMsRef.current = Date.now();

      setActiveRecording(updated);
      setState('RECORDING');
      setGpsErrorCode(null);
      setGpsWarning(null);
      setGpsStatusLabel('GPS ACTIVE');
      return true;
    } catch (err) {
      setGpsWarning((err as Error).message || 'Could not resume ride recording.');
      return false;
    } finally {
      transitionLockRef.current = false;
      setIsTransitioning(false);
    }
  }, []);

  const finishRecording = useCallback(async (): Promise<string | null> => {
    if (transitionLockRef.current || !recordingRef.current) return null;
    if (stateRef.current !== 'RECORDING' && stateRef.current !== 'PAUSED') return null;
    transitionLockRef.current = true;
    setIsTransitioning(true);
    try {
      await LocationTrackingService.stopSharedTracking();

      const rec = recordingRef.current;
      const extraMs =
        stateRef.current === 'RECORDING' && rec.lastResumedAt
          ? Math.max(0, Date.now() - new Date(rec.lastResumedAt).getTime())
          : 0;
      const totalMs = rec.accumulatedActiveMs + extraMs;
      const finalDurationSec = Math.max(0, Math.floor(totalMs / 1000));
      const distKm = rec.totalDistanceMeters / 1000;
      const avgKmh =
        finalDurationSec > 0 ? Math.round((distKm / (finalDurationSec / 3600)) * 10) / 10 : 0;

      let finalRide: RecordedRideRecord = {
        ...rec,
        finishTime: new Date().toISOString(),
        accumulatedActiveMs: totalMs,
        activeDuration: finalDurationSec,
        lastResumedAt: null,
        averageSpeed: Number.isFinite(avgKmh) ? avgKmh : 0,
        maximumSpeed: computeReliableMaxSpeedKmh(pointsRef.current),
        elevationGain: computeReliableElevationGain(pointsRef.current),
        status: 'FINISHED',
      };

      await RidePersistenceService.saveRide(finalRide);
      if (token) {
        const synced = await RideHistoryService.syncRideToBackend(token, finalRide, pointsRef.current);
        if (synced) {
          finalRide = { ...finalRide, status: 'SAVED', syncStatus: 'SYNCED' };
        }
      }

      recordingRef.current = finalRide;
      stateRef.current = 'FINISHED';

      setActiveRecording(finalRide);
      setLastFinishedRideId(finalRide.id);
      setState('FINISHED');
      setCurrentSpeedKmh(0);
      setGpsStatusLabel('FINISHED');
      return finalRide.id;
    } finally {
      transitionLockRef.current = false;
      setIsTransitioning(false);
    }
  }, [token]);

  const discardRecording = useCallback(async (): Promise<void> => {
    if (transitionLockRef.current) return;
    transitionLockRef.current = true;
    setIsTransitioning(true);
    try {
      await LocationTrackingService.stopSharedTracking();
      if (recordingRef.current) {
        await RidePersistenceService.deleteRide(recordingRef.current.id);
      }
      pointsRef.current = [];
      recordingRef.current = null;
      stateRef.current = 'READY';

      setActiveRecording(null);
      setPoints([]);
      setElapsedSeconds(0);
      setCurrentSpeedKmh(0);
      setState('READY');
      setGpsWarning(null);
      setGpsErrorCode(null);
      setGpsStatusLabel('GPS STANDBY');
    } finally {
      transitionLockRef.current = false;
      setIsTransitioning(false);
    }
  }, []);

  const recoverPendingRide = useCallback(async (): Promise<void> => {
    if (!recoverableRide) return;
    const pausedCopy: RecordedRideRecord = {
      ...recoverableRide.ride,
      lastResumedAt: null,
      status: 'PAUSED',
    };
    await RidePersistenceService.saveRide(pausedCopy);
    recordingRef.current = pausedCopy;
    pointsRef.current = recoverableRide.points;
    stateRef.current = 'PAUSED';

    setActiveRecording(pausedCopy);
    setPoints(recoverableRide.points);
    setElapsedSeconds(pausedCopy.activeDuration);
    setState('PAUSED');
    setGpsStatusLabel('RECOVERED (PAUSED)');
    setRecoverableRide(null);
  }, [recoverableRide]);

  const dismissRecoveryPrompt = useCallback(async (): Promise<void> => {
    if (recoverableRide) {
      await RidePersistenceService.deleteRide(recoverableRide.ride.id);
      setRecoverableRide(null);
    }
  }, [recoverableRide]);

  const saveRideLocallyAndSync = useCallback(
    async (rideId: string): Promise<{ ok: boolean; synced: boolean; message: string }> => {
      try {
        const found = await RidePersistenceService.getRideWithPoints(rideId);
        if (!found) {
          return { ok: false, synced: false, message: 'Ride record not found on this device.' };
        }
        const saved = await RideHistoryService.markSavedLocally(found.ride);
        if (token) {
          const synced = await RideHistoryService.syncRideToBackend(token, saved, found.points);
          if (synced) {
            if (recordingRef.current?.id === rideId) {
              const next = { ...saved, syncStatus: 'SYNCED' as const };
              recordingRef.current = next;
              setActiveRecording(next);
            }
            return { ok: true, synced: true, message: 'Ride saved locally and synced to AeroPack.' };
          }
          return {
            ok: true,
            synced: false,
            message: 'Ride saved on device. Will sync automatically when back online.',
          };
        }
        return { ok: true, synced: false, message: 'Ride saved locally in Ride History.' };
      } catch (err) {
        return { ok: false, synced: false, message: (err as Error).message || 'Could not save ride.' };
      }
    },
    [token]
  );

  const resetToReady = useCallback(() => {
    pointsRef.current = [];
    recordingRef.current = null;
    stateRef.current = 'READY';

    setActiveRecording(null);
    setPoints([]);
    setElapsedSeconds(0);
    setCurrentSpeedKmh(0);
    setState('READY');
    setGpsWarning(null);
    setGpsErrorCode(null);
    setGpsStatusLabel('GPS STANDBY');
  }, []);

  const totalDistanceKm = activeRecording ? activeRecording.totalDistanceMeters / 1000 : 0;
  const averageSpeedKmh =
    elapsedSeconds > 2 ? Math.round((totalDistanceKm / (elapsedSeconds / 3600)) * 10) / 10 : 0;
  const hasActiveSession = state === 'RECORDING' || state === 'PAUSED';

  return (
    <RideRecordingContext.Provider
      value={{
        state,
        activeRecording,
        points,
        currentPosition,
        lastFinishedRideId,
        recoverableRide,
        elapsedSeconds,
        currentSpeedKmh,
        averageSpeedKmh,
        totalDistanceKm,
        gpsAccuracyM,
        gpsStatusLabel,
        gpsWarning,
        platformWarning,
        gpsErrorCode,
        backgroundSupported,
        lastFixAt,
        isTransitioning,
        hasActiveSession,
        startRecording,
        pauseRecording,
        resumeRecording,
        finishRecording,
        discardRecording,
        recoverPendingRide,
        dismissRecoveryPrompt,
        saveRideLocallyAndSync,
        resetToReady,
      }}
    >
      {children}
    </RideRecordingContext.Provider>
  );
}

export function useRideRecording() {
  const ctx = useContext(RideRecordingContext);
  if (!ctx) throw new Error('useRideRecording must be used within RideRecordingProvider');
  return ctx;
}
