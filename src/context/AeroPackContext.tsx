import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  aeroApi,
  getWebSocketUrl,
  type AnnouncementRecord,
  type AuthUser,
  type LeaderboardResponse,
  type OfflineRoutePackage,
  type ParticipantRecord,
  type PelotonSummary,
  type RideMembership,
  type RideRecord,
  type RouteMarkerRecord,
  type SosIncident,
} from '@/services/api';
import {
  clearAuthToken,
  DEFAULT_SETTINGS,
  getActiveRideId,
  getAuthToken,
  loadOfflineRoutePackage,
  loadSettings,
  saveActiveRideId,
  saveAuthToken,
  saveOfflineRoutePackage,
  saveSettings,
  type AeroSettings,
} from '@/services/storage';
import {
  enqueueOfflineEvent,
  getPendingOfflineEvents,
  markOfflineEventsSynced,
} from '@/services/offlineQueue';
import {
  getAdaptiveSchedule,
  readBatteryPercentage,
  requestForegroundGpsFix,
  type AdaptiveScheduleConfig,
} from '@/services/locationService';
import { speakPriorityAlert } from '@/services/voiceService';

export type SosUiStatus = 'PENDING_OFFLINE' | 'SENDING' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface ActiveSosBannerState {
  idempotencyKey: string;
  sosId?: string;
  status: SosUiStatus;
  lat: number;
  lng: number;
  triggeredAt: string;
  responderLabel?: string;
  error?: string;
}

export interface LocalPositionState {
  lat: number;
  lng: number;
  accuracyM: number;
  source: 'GPS' | 'SIMULATED';
  recordedAt: string;
}

interface AeroPackContextValue {
  token: string | null;
  user: AuthUser | null;
  authLoading: boolean;
  authError: string | null;
  rides: RideRecord[];
  activeRide: RideRecord | null;
  myMembership: RideMembership | null;
  participants: ParticipantRecord[];
  peloton: PelotonSummary | null;
  routePackage: OfflineRoutePackage | null;
  markers: RouteMarkerRecord[];
  announcements: AnnouncementRecord[];
  leaderboard: LeaderboardResponse | null;
  sosIncidents: SosIncident[];
  pendingSos: ActiveSosBannerState | null;
  downloadProgress: number | null;
  isOfflineFallback: boolean;
  wsConnected: boolean;
  lastSyncAt: string | null;
  pendingSyncCount: number;
  settings: AeroSettings;
  adaptiveSchedule: AdaptiveScheduleConfig;
  localPosition: LocalPositionState | null;
  gpsFeedback: string | null;

  login: (identifier: string, password: string) => Promise<boolean>;
  register: (payload: {
    fullName: string;
    email?: string;
    phone?: string;
    password: string;
    role: 'LEADER' | 'MEMBER';
    emergencyContactName?: string;
    emergencyContactPhone?: string;
  }) => Promise<boolean>;
  logout: () => Promise<void>;
  selectRide: (rideId: string) => Promise<void>;
  refreshRideData: () => Promise<void>;
  downloadOfflineRoute: () => Promise<boolean>;
  toggleSetting: (key: keyof AeroSettings) => Promise<void>;
  captureDeviceGps: () => Promise<void>;
  stepSimulatedRider: () => Promise<void>;
  flushOfflineQueue: () => Promise<number>;
  triggerSosAction: (coords: { lat: number; lng: number; accuracyM?: number }, reason?: string) => Promise<void>;
  clearPendingSos: () => void;
}

const AeroPackContext = createContext<AeroPackContextValue | null>(null);

export function AeroPackProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [rides, setRides] = useState<RideRecord[]>([]);
  const [activeRideId, setActiveRideId] = useState<string | null>(null);
  const [activeRide, setActiveRide] = useState<RideRecord | null>(null);
  const [myMembership, setMyMembership] = useState<RideMembership | null>(null);
  const [participants, setParticipants] = useState<ParticipantRecord[]>([]);
  const [peloton, setPeloton] = useState<PelotonSummary | null>(null);
  const [routePackage, setRoutePackage] = useState<OfflineRoutePackage | null>(null);
  const [markers, setMarkers] = useState<RouteMarkerRecord[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [sosIncidents, setSosIncidents] = useState<SosIncident[]>([]);
  const [pendingSos, setPendingSos] = useState<ActiveSosBannerState | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [isOfflineFallback, setIsOfflineFallback] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [settings, setSettings] = useState<AeroSettings>(DEFAULT_SETTINGS);
  const [localPosition, setLocalPosition] = useState<LocalPositionState | null>(null);
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);
  const [simStepIdx, setSimStepIdx] = useState(4);

  const wsRef = useRef<WebSocket | null>(null);
  const lastAnnouncementIdRef = useRef<string | null>(null);

  const adaptiveSchedule = getAdaptiveSchedule({
    batterySaver: settings.batterySaver,
    sosActive: Boolean(pendingSos && pendingSos.status !== 'RESOLVED'),
  });

  const refreshQueueCount = useCallback(async (rideId?: string) => {
    const pending = await getPendingOfflineEvents(rideId);
    setPendingSyncCount(pending.length);
  }, []);

  const hydrateSession = useCallback(async (authToken: string) => {
    const me = await aeroApi.me(authToken);
    setUser(me);
    const { rides: list } = await aeroApi.listRides(authToken);
    setRides(list);

    const savedId = await getActiveRideId();
    const preferred =
      list.find((r) => r.id === savedId) ||
      list.find((r) => r.ride_code === 'AP-7021') ||
      list[0] ||
      null;

    if (preferred) {
      setActiveRideId(preferred.id);
      await saveActiveRideId(preferred.id);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const loadedSettings = await loadSettings();
        setSettings(loadedSettings);
        const stored = await getAuthToken();
        if (stored) {
          setToken(stored);
          await hydrateSession(stored);
        }
      } catch {
        await clearAuthToken();
        setToken(null);
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    })();
  }, [hydrateSession]);

  const flushOfflineQueue = useCallback(async (): Promise<number> => {
    if (!token || !activeRideId) return 0;
    const pending = await getPendingOfflineEvents(activeRideId);
    if (pending.length === 0) {
      setPendingSyncCount(0);
      return 0;
    }

    const syncedKeys: string[] = [];

    // 1) Sync SOS events individually so server acknowledgement is verified per SOS
    const sosEvents = pending.filter((e) => e.eventType === 'SOS_EVENT');
    for (const ev of sosEvents) {
      try {
        const res = await aeroApi.triggerSos(token, activeRideId, {
          idempotencyKey: ev.idempotencyKey,
          lat: Number(ev.payload.lat),
          lng: Number(ev.payload.lng),
          accuracyM: ev.payload.accuracyM ? Number(ev.payload.accuracyM) : undefined,
          reason: String(ev.payload.reason || 'EMERGENCY_ASSISTANCE'),
          triggeredAt: ev.clientCreatedAt,
        });
        syncedKeys.push(ev.idempotencyKey);
        setPendingSos((prev) =>
          prev && prev.idempotencyKey === ev.idempotencyKey
            ? {
                ...prev,
                sosId: res.sos.id,
                status: 'ACKNOWLEDGED',
                responderLabel: res.assignedResponder
                  ? `${res.assignedResponder.fullName} · ${res.assignedResponder.distanceM}m (${res.assignedResponder.etaMinutes}m ETA)`
                  : 'Server Acknowledged · Leader Notified',
                error: undefined,
              }
            : prev
        );
      } catch {
        // Keep SOS pending — never silently drop unacknowledged SOS events
      }
    }

    // 2) Sync standard ride events via batch /sync
    const normalEvents = pending.filter(
      (e): e is typeof e & { eventType: 'CHECKPOINT_ARRIVAL' | 'HAZARD_REPORT' | 'LOCATION_POINT' } =>
        e.eventType !== 'SOS_EVENT'
    );
    if (normalEvents.length > 0) {
      try {
        const res = await aeroApi.syncQueue(
          token,
          activeRideId,
          normalEvents.map((e) => ({
            idempotencyKey: e.idempotencyKey,
            eventType: e.eventType,
            clientCreatedAt: e.clientCreatedAt,
            payload: e.payload,
          }))
        );
        for (const r of res.results) {
          if (r.status === 'SYNCED' || r.status === 'DUPLICATE') {
            syncedKeys.push(r.idempotencyKey);
          }
        }
      } catch {
        // Offline still active
      }
    }

    if (syncedKeys.length > 0) {
      await markOfflineEventsSynced(syncedKeys);
    }
    await refreshQueueCount(activeRideId);
    return syncedKeys.length;
  }, [token, activeRideId, refreshQueueCount]);

  const refreshRideData = useCallback(async () => {
    if (!token || !activeRideId) return;
    await refreshQueueCount(activeRideId);
    try {
      const details = await aeroApi.getRideDetails(token, activeRideId);
      setActiveRide(details.ride);
      setMyMembership(details.myMembership);
      setIsOfflineFallback(false);

      // Auto-flush queued events when connectivity is back
      await flushOfflineQueue();

      const results = await Promise.allSettled([
        aeroApi.getParticipants(token, activeRideId),
        aeroApi.getPeloton(token, activeRideId),
        aeroApi.getMarkers(token, activeRideId),
        aeroApi.getAnnouncements(token, activeRideId),
        aeroApi.getLeaderboard(token, activeRideId),
        aeroApi.getSosIncidents(token, activeRideId),
        aeroApi.listRides(token),
      ]);

      if (results[0].status === 'fulfilled') setParticipants(results[0].value.participants);
      if (results[1].status === 'fulfilled') setPeloton(results[1].value);
      if (results[2].status === 'fulfilled') setMarkers(results[2].value.markers);
      if (results[3].status === 'fulfilled') {
        const list = results[3].value.announcements;
        setAnnouncements(list);
        const latest = list[0];
        if (latest && lastAnnouncementIdRef.current && latest.id !== lastAnnouncementIdRef.current) {
          speakPriorityAlert({
            id: latest.id,
            text: `${latest.title}. ${latest.message}`,
            enabled: settings.voiceGuidance && settings.leaderBroadcastVoice,
            priority: latest.category === 'EMERGENCY' ? 'EMERGENCY' : latest.category === 'HAZARD' ? 'HAZARD' : 'NAVIGATION',
          });
        }
        if (latest) lastAnnouncementIdRef.current = latest.id;
      }
      if (results[4].status === 'fulfilled') setLeaderboard(results[4].value);
      if (results[5].status === 'fulfilled') setSosIncidents(results[5].value.incidents);
      if (results[6].status === 'fulfilled') setRides(results[6].value.rides);

      const cached = await loadOfflineRoutePackage<OfflineRoutePackage>(activeRideId);
      if (cached) {
        setRoutePackage(cached);
      } else {
        try {
          const pkg = await aeroApi.downloadRoutePackage(token, activeRideId);
          setRoutePackage(pkg);
          await saveOfflineRoutePackage(activeRideId, pkg);
        } catch {
          // May require joining ride first
        }
      }
      setLastSyncAt(new Date().toISOString());
    } catch {
      setIsOfflineFallback(true);
      const cached = await loadOfflineRoutePackage<OfflineRoutePackage>(activeRideId);
      if (cached) {
        setRoutePackage(cached);
        setActiveRide(cached.ride);
        setMarkers(cached.markers);
      }
    }
  }, [token, activeRideId, flushOfflineQueue, refreshQueueCount, settings.leaderBroadcastVoice, settings.voiceGuidance]);

  useEffect(() => {
    refreshRideData();
  }, [refreshRideData]);

  useEffect(() => {
    if (!token || !activeRideId) return;
    let closedByCleanup = false;
    const ws = new WebSocket(`${getWebSocketUrl()}?token=${encodeURIComponent(token)}`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      ws.send(
        JSON.stringify({
          type: 'SUBSCRIBE',
          topics: [
            `rides/${activeRideId}/locations`,
            `rides/${activeRideId}/alerts`,
            `rides/${activeRideId}/sos`,
            `rides/${activeRideId}/peloton`,
            `rides/${activeRideId}/checkpoints`,
          ],
        })
      );
    };

    ws.onmessage = () => {
      refreshRideData();
    };

    ws.onclose = () => {
      if (!closedByCleanup) setWsConnected(false);
    };
    ws.onerror = () => {
      setWsConnected(false);
    };

    return () => {
      closedByCleanup = true;
      ws.close();
      wsRef.current = null;
      setWsConnected(false);
    };
  }, [token, activeRideId, refreshRideData]);

  const toggleSetting = useCallback(
    async (key: keyof AeroSettings) => {
      const next = { ...settings, [key]: !settings[key] };
      setSettings(next);
      await saveSettings(next);
      if (token && activeRideId && (key === 'voiceGuidance' || key === 'locationSharing')) {
        aeroApi
          .updateReadiness(token, activeRideId, {
            voice: next.voiceGuidance,
            gps: next.locationSharing,
          })
          .catch(() => {});
      }
    },
    [settings, token, activeRideId]
  );

  const captureDeviceGps = useCallback(async () => {
    if (!settings.locationSharing) {
      setGpsFeedback('Location sharing is paused in More → Privacy.');
      return;
    }
    setGpsFeedback(null);
    try {
      const fix = await requestForegroundGpsFix();
      const batteryPct = await readBatteryPercentage();
      const pos: LocalPositionState = { ...fix, source: 'GPS' };
      setLocalPosition(pos);

      if (token && activeRideId) {
        try {
          await aeroApi.submitLocationBatch(token, activeRideId, {
            samples: [{ ...fix, source: 'GPS', trackingMode: adaptiveSchedule.mode }],
            deviceStatus: {
              batteryPct: batteryPct ?? undefined,
              connectivity: 'ONLINE',
              gpsMode: adaptiveSchedule.mode,
            },
          });
          await refreshRideData();
          setGpsFeedback('Device GPS fix synced.');
        } catch {
          await enqueueOfflineEvent({
            idempotencyKey: `loc-${Date.now()}`,
            rideId: activeRideId,
            eventType: 'LOCATION_POINT',
            clientCreatedAt: fix.recordedAt,
            payload: { ...fix, source: 'GPS' },
          });
          await refreshQueueCount(activeRideId);
          setGpsFeedback('Offline — GPS fix queued locally.');
        }
      }
    } catch (err) {
      setGpsFeedback((err as Error).message || 'Device GPS unavailable.');
    }
  }, [settings.locationSharing, token, activeRideId, adaptiveSchedule.mode, refreshRideData, refreshQueueCount]);

  const stepSimulatedRider = useCallback(async () => {
    const coords = routePackage?.route?.geometry?.coordinates ?? [];
    if (coords.length === 0 || !token || !activeRideId) return;
    const nextIdx = (simStepIdx + 1) % coords.length;
    setSimStepIdx(nextIdx);
    const pt = coords[nextIdx];
    const now = new Date().toISOString();
    const pos: LocalPositionState = {
      lat: pt[1],
      lng: pt[0],
      accuracyM: 10,
      source: 'SIMULATED',
      recordedAt: now,
    };
    setLocalPosition(pos);
    try {
      await aeroApi.submitLocationBatch(token, activeRideId, {
        samples: [
          {
            lat: pt[1],
            lng: pt[0],
            accuracyM: 10,
            speedMps: 8.8,
            headingDeg: 295,
            trackingMode: adaptiveSchedule.mode,
            source: 'SIMULATED',
            recordedAt: now,
          },
        ],
        deviceStatus: { connectivity: 'ONLINE', gpsMode: adaptiveSchedule.mode },
      });
      await refreshRideData();
      setGpsFeedback(`DEMO SIMULATED waypoint ${nextIdx + 1}/${coords.length}`);
    } catch {
      await enqueueOfflineEvent({
        idempotencyKey: `sim-${Date.now()}`,
        rideId: activeRideId,
        eventType: 'LOCATION_POINT',
        clientCreatedAt: now,
        payload: { lat: pt[1], lng: pt[0], source: 'SIMULATED' },
      });
      await refreshQueueCount(activeRideId);
      setGpsFeedback('Offline — Simulated point queued locally.');
    }
  }, [routePackage, token, activeRideId, simStepIdx, adaptiveSchedule.mode, refreshRideData, refreshQueueCount]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      setAuthError(null);
      try {
        const res = await aeroApi.login(identifier, password);
        await saveAuthToken(res.token);
        setToken(res.token);
        await hydrateSession(res.token);
        return true;
      } catch (err) {
        setAuthError((err as Error).message || 'Sign in failed');
        return false;
      }
    },
    [hydrateSession]
  );

  const register = useCallback(
    async (payload: {
      fullName: string;
      email?: string;
      phone?: string;
      password: string;
      role: 'LEADER' | 'MEMBER';
      emergencyContactName?: string;
      emergencyContactPhone?: string;
    }) => {
      setAuthError(null);
      try {
        const res = await aeroApi.register(payload);
        await saveAuthToken(res.token);
        setToken(res.token);
        await hydrateSession(res.token);
        return true;
      } catch (err) {
        setAuthError((err as Error).message || 'Registration failed');
        return false;
      }
    },
    [hydrateSession]
  );

  const logout = useCallback(async () => {
    await clearAuthToken();
    setToken(null);
    setUser(null);
    setActiveRide(null);
    setPeloton(null);
    setRoutePackage(null);
  }, []);

  const selectRide = useCallback(async (rideId: string) => {
    setActiveRideId(rideId);
    await saveActiveRideId(rideId);
  }, []);

  const downloadOfflineRoute = useCallback(async () => {
    if (!token || !activeRideId) return false;
    setDownloadProgress(20);
    try {
      setDownloadProgress(55);
      const pkg = await aeroApi.downloadRoutePackage(token, activeRideId);
      setDownloadProgress(85);
      await saveOfflineRoutePackage(activeRideId, pkg);
      setRoutePackage(pkg);
      await aeroApi.updateReadiness(token, activeRideId, { offlineRoute: true });
      setDownloadProgress(100);
      await refreshRideData();
      setTimeout(() => setDownloadProgress(null), 800);
      return true;
    } catch {
      setDownloadProgress(null);
      return false;
    }
  }, [token, activeRideId, refreshRideData]);

  const triggerSosAction = useCallback(
    async (coords: { lat: number; lng: number; accuracyM?: number }, reason = 'EMERGENCY_ASSISTANCE') => {
      if (!token || !activeRideId) return;
      const idempotencyKey = `sos-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const triggeredAt = new Date().toISOString();

      // State: SENDING — never display ACKNOWLEDGED before server confirms
      setPendingSos({
        idempotencyKey,
        status: 'SENDING',
        lat: coords.lat,
        lng: coords.lng,
        triggeredAt,
      });

      try {
        const res = await aeroApi.triggerSos(token, activeRideId, {
          idempotencyKey,
          lat: coords.lat,
          lng: coords.lng,
          accuracyM: coords.accuracyM,
          reason,
          triggeredAt,
        });

        setPendingSos({
          idempotencyKey,
          sosId: res.sos.id,
          status: 'ACKNOWLEDGED',
          lat: coords.lat,
          lng: coords.lng,
          triggeredAt,
          responderLabel: res.assignedResponder
            ? `${res.assignedResponder.fullName} · ${res.assignedResponder.distanceM}m (${res.assignedResponder.etaMinutes}m ETA)`
            : 'Server Acknowledged · Leader Notified',
        });

        speakPriorityAlert({
          id: idempotencyKey,
          text: 'Emergency SOS acknowledged by AeroPack dispatch.',
          enabled: settings.voiceGuidance,
          priority: 'EMERGENCY',
        });
        await refreshRideData();
      } catch (err) {
        // Persist locally so SOS is never lost offline
        await enqueueOfflineEvent({
          idempotencyKey,
          rideId: activeRideId,
          eventType: 'SOS_EVENT',
          clientCreatedAt: triggeredAt,
          payload: { lat: coords.lat, lng: coords.lng, accuracyM: coords.accuracyM, reason },
        });
        await refreshQueueCount(activeRideId);

        setPendingSos({
          idempotencyKey,
          status: 'PENDING_OFFLINE',
          lat: coords.lat,
          lng: coords.lng,
          triggeredAt,
          error: (err as Error).message || 'Offline — SOS queued locally (Pending Offline)',
        });
      }
    },
    [token, activeRideId, refreshRideData, refreshQueueCount, settings.voiceGuidance]
  );

  const clearPendingSos = useCallback(() => setPendingSos(null), []);

  return (
    <AeroPackContext.Provider
      value={{
        token,
        user,
        authLoading,
        authError,
        rides,
        activeRide,
        myMembership,
        participants,
        peloton,
        routePackage,
        markers,
        announcements,
        leaderboard,
        sosIncidents,
        pendingSos,
        downloadProgress,
        isOfflineFallback,
        wsConnected,
        lastSyncAt,
        pendingSyncCount,
        settings,
        adaptiveSchedule,
        localPosition,
        gpsFeedback,
        login,
        register,
        logout,
        selectRide,
        refreshRideData,
        downloadOfflineRoute,
        toggleSetting,
        captureDeviceGps,
        stepSimulatedRider,
        flushOfflineQueue,
        triggerSosAction,
        clearPendingSos,
      }}
    >
      {children}
    </AeroPackContext.Provider>
  );
}

export function useAeroPack() {
  const ctx = useContext(AeroPackContext);
  if (!ctx) {
    throw new Error('useAeroPack must be used inside AeroPackProvider');
  }
  return ctx;
}
