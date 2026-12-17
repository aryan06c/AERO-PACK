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
  lastFinishedRideId: string | null;
  recoverableRide: { ride: RecordedRideRecord; points: RecordedRoutePoint[] } | null;
  elapsedSeconds: number;
  currentSpeedKmh: number;
  averageSpeedKmh: number;
  totalDistanceKm: number;
  gpsAccuracyM: number | null;
  gpsStatusLabel: string;
  gpsWarning: string | null;
  backgroundSupported: boolean;
  lastFixAt: string | null;

  startRecording: () => Promise<boolean>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<boolean>;
  finishRecording: () => Promise<string | null>;
  discardRecording: () => Promise<void>;
  recoverPendingRide: () => Promise<void>;
  dismissRecoveryPrompt: () => Promise<void>;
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
  const [backgroundSupported, setBackgroundSupported] = useState(true);
  const [lastFixAt, setLastFixAt] = useState<string | null>(null);

  const stateRef = useRef<RecordingState>('READY');
  const recordingRef = useRef<RecordedRideRecord | null>(null);
  const pointsRef = useRef<RecordedRoutePoint[]>([]);
  const transitionLockRef = useRef(false);
  const lastGroupForwardMsRef = useRef(0);

  stateRef.current = state;
  recordingRef.current = activeRecording;
  pointsRef.current = points;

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

  // Active elapsed time ticker (only counts while state === 'RECORDING')
  useEffect(() => {
    if (state !== 'RECORDING' || !activeRecording) return;
    const tick = () => {
      const baseMs = activeRecording.accumulatedActiveMs || 0;
      const resumedMs = activeRecording.lastResumedAt
        ? Math.max(0, Date.now() - new Date(activeRecording.lastResumedAt).getTime())
        : 0;
      setElapsedSeconds(Math.floor((baseMs + resumedMs) / 1000));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [state, activeRecording]);

  // Shared GPS listener: feeds personal RideRecording AND forwards throttled points to active Group Ride if enabled
  useEffect(() => {
    const onFix = async (fix: RawGpsFix) => {
      setLastFixAt(fix.timestamp);
      setGpsAccuracyM(fix.accuracy !== null ? Math.round(fix.accuracy) : null);

      if (fix.accuracy !== null && fix.accuracy > 45) {
        setGpsStatusLabel(`POOR GPS (±${Math.round(fix.accuracy)}m)`);
        setGpsWarning(`GPS accuracy is low (±${Math.round(fix.accuracy)}m). Waiting for clearer signal before adding distance.`);
      } else {
        setGpsStatusLabel(fix.accuracy !== null ? `GPS LOCK (±${Math.round(fix.accuracy)}m)` : 'GPS LOCK');
        setGpsWarning(null);
      }

      // Forward to active group ride (shared location pipeline, independent of personal pause/finish)
      if (
        token &&
        activeRide &&
        activeRide.status === 'ACTIVE' &&
        settings.locationSharing &&
        Date.now() - lastGroupForwardMsRef.current >= (settings.batterySaver ? 60_000 : 30_000)
      ) {
        lastGroupForwardMsRef.current = Date.now();
        aeroApi
          .submitLocationBatch(token, activeRide.id, {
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
            deviceStatus: { connectivity: 'ONLINE', gpsMode: settings.batterySaver ? 'BATTERY_SAVER' : 'NORMAL' },
          })
          .catch(() => {});
      }

      // Only add points and distance when strictly in RECORDING state (never while PAUSED!)
      if (stateRef.current !== 'RECORDING' || !recordingRef.current) return;

      const prevPoint = pointsRef.current.length > 0 ? pointsRef.current[pointsRef.current.length - 1] : null;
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
        }
        return;
      }

      const nextPoint: RecordedRoutePoint = {
        id: makeUuid(),
        rideId: recordingRef.current.id,
        latitude: fix.latitude,
        longitude: fix.longitude,
        altitude: fix.altitude,
        accuracy: fix.accuracy,
        speed: validation.derivedSpeedMps,
        timestamp: fix.timestamp,
        sequenceNumber: pointsRef.current.length,
      };

      const updatedPoints = [...pointsRef.current, nextPoint];
      const newDistM = recordingRef.current.totalDistanceMeters + validation.segmentDistanceM;
      const activeMs =
        recordingRef.current.accumulatedActiveMs +
        (recordingRef.current.lastResumedAt
          ? Math.max(0, Date.now() - new Date(recordingRef.current.lastResumedAt).getTime())
          : 0);
      const activeSec = Math.max(1, Math.floor(activeMs / 1000));
      const avgKmh = Math.round(((newDistM / 1000) / (activeSec / 3600)) * 10) / 10;

      const updatedRide: RecordedRideRecord = {
        ...recordingRef.current,
        totalDistanceMeters: newDistM,
        activeDuration: activeSec,
        averageSpeed: Number.isFinite(avgKmh) ? avgKmh : 0,
      };

      setCurrentSpeedKmh(Math.round(validation.derivedSpeedMps * 3.6 * 10) / 10);
      setPoints(updatedPoints);
      setActiveRecording(updatedRide);

      await RidePersistenceService.appendRoutePoint(nextPoint);
      await RidePersistenceService.saveRide(updatedRide);
    };

    const onError = (code: LocationErrorCode, message: string) => {
      setGpsWarning(message);
      setGpsStatusLabel(code === 'GPS_DISABLED' ? 'GPS OFF' : code === 'PERMISSION_DENIED' ? 'NO PERMISSION' : 'GPS WEAK');
    };

    return LocationTrackingService.subscribe(onFix, onError);
  }, [token, activeRide, settings.locationSharing, settings.batterySaver]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (transitionLockRef.current || stateRef.current === 'RECORDING') return false;
    if (!user?.id) return false;
    transitionLockRef.current = true;
    try {
      const perms = await LocationTrackingService.startSharedTracking({ batterySaver: settings.batterySaver });
      setBackgroundSupported(perms.backgroundGranted);
      if (perms.platformWarning) {
        setGpsWarning(perms.platformWarning);
      }
      if (!perms.servicesEnabled || !perms.foregroundGranted) {
        return false;
      }

      const now = new Date().toISOString();
      const ride: RecordedRideRecord = {
        id: makeUuid(),
        userId: user.id,
        groupRideId: activeRide?.id ?? null,
        title: activeRide ? `${activeRide.title} (Personal)` : `AeroPack Ride ${new Date().toLocaleDateString()}`,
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
      setRecoverableRide(null);
      setPoints([]);
      setElapsedSeconds(0);
      setCurrentSpeedKmh(0);
      setLastFinishedRideId(null);
      setActiveRecording(ride);
      setState('RECORDING');
      setGpsStatusLabel('SEARCHING GPS...');
      return true;
    } finally {
      transitionLockRef.current = false;
    }
  }, [user?.id, activeRide, settings.batterySaver]);

  const pauseRecording = useCallback(async (): Promise<void> => {
    if (transitionLockRef.current || stateRef.current !== 'RECORDING' || !recordingRef.current) return;
    transitionLockRef.current = true;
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
      setActiveRecording(updated);
      setElapsedSeconds(nextSec);
      setCurrentSpeedKmh(0);
      setState('PAUSED');
      setGpsStatusLabel('PAUSED');
    } finally {
      transitionLockRef.current = false;
    }
  }, []);

  const resumeRecording = useCallback(async (): Promise<boolean> => {
    if (transitionLockRef.current || stateRef.current !== 'PAUSED' || !recordingRef.current) return false;
    transitionLockRef.current = true;
    try {
      const perms = await LocationTrackingService.startSharedTracking({ batterySaver: settings.batterySaver });
      setBackgroundSupported(perms.backgroundGranted);
      if (!perms.servicesEnabled || !perms.foregroundGranted) return false;

      const now = new Date().toISOString();
      const updated: RecordedRideRecord = {
        ...recordingRef.current,
        lastResumedAt: now,
        status: 'RECORDING',
      };
      await RidePersistenceService.saveRide(updated);
      setActiveRecording(updated);
      setState('RECORDING');
      setGpsStatusLabel('GPS ACTIVE');
      return true;
    } finally {
      transitionLockRef.current = false;
    }
  }, [settings.batterySaver]);

  const finishRecording = useCallback(async (): Promise<string | null> => {
    if (transitionLockRef.current || !recordingRef.current) return null;
    if (stateRef.current !== 'RECORDING' && stateRef.current !== 'PAUSED') return null;
    transitionLockRef.current = true;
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

      const finalRide: RecordedRideRecord = {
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
        await RideHistoryService.syncRideToBackend(token, finalRide, pointsRef.current);
      }

      setActiveRecording(finalRide);
      setLastFinishedRideId(finalRide.id);
      setState('FINISHED');
      setCurrentSpeedKmh(0);
      setGpsStatusLabel('FINISHED');
      return finalRide.id;
    } finally {
      transitionLockRef.current = false;
    }
  }, [token]);

  const discardRecording = useCallback(async (): Promise<void> => {
    await LocationTrackingService.stopSharedTracking();
    if (recordingRef.current) {
      await RidePersistenceService.deleteRide(recordingRef.current.id);
    }
    setActiveRecording(null);
    setPoints([]);
    setElapsedSeconds(0);
    setCurrentSpeedKmh(0);
    setState('READY');
    setGpsStatusLabel('GPS STANDBY');
  }, []);

  const recoverPendingRide = useCallback(async (): Promise<void> => {
    if (!recoverableRide) return;
    setActiveRecording(recoverableRide.ride);
    setPoints(recoverableRide.points);
    setElapsedSeconds(recoverableRide.ride.activeDuration);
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

  const resetToReady = useCallback(() => {
    setActiveRecording(null);
    setPoints([]);
    setElapsedSeconds(0);
    setCurrentSpeedKmh(0);
    setState('READY');
    setGpsStatusLabel('GPS STANDBY');
  }, []);

  const totalDistanceKm = activeRecording ? activeRecording.totalDistanceMeters / 1000 : 0;
  const averageSpeedKmh =
    elapsedSeconds > 2 ? Math.round((totalDistanceKm / (elapsedSeconds / 3600)) * 10) / 10 : 0;

  return (
    <RideRecordingContext.Provider
      value={{
        state,
        activeRecording,
        points,
        lastFinishedRideId,
        recoverableRide,
        elapsedSeconds,
        currentSpeedKmh,
        averageSpeedKmh,
        totalDistanceKm,
        gpsAccuracyM,
        gpsStatusLabel,
        gpsWarning,
        backgroundSupported,
        lastFixAt,
        startRecording,
        pauseRecording,
        resumeRecording,
        finishRecording,
        discardRecording,
        recoverPendingRide,
        dismissRecoveryPrompt,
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
