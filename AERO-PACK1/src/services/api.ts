import { Platform } from 'react-native';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000');

export const WS_BASE_URL = API_BASE_URL.replace(/^http/i, 'ws') + '/ws';

export type UserRole = 'LEADER' | 'MEMBER' | 'ADMIN';
export type LocationFreshness = 'LIVE' | 'LAST_SEEN' | 'OFFLINE' | 'LOCATION_UNAVAILABLE';
export type PelotonStatus = 'READY' | 'ACTIVE' | 'ON_ROUTE' | 'FALLING_BEHIND' | 'STOPPED' | 'OFFLINE' | 'SOS';

export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: UserRole;
  isVerified?: boolean;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelation?: string | null;
  bloodGroup?: string | null;
  permissionsOnboarded?: boolean;
}

export interface RideRecord {
  id: string;
  ride_code: string;
  title: string;
  description: string | null;
  start_location_name: string;
  destination_name: string;
  start_lat: number | null;
  start_lng: number | null;
  dest_lat: number | null;
  dest_lng: number | null;
  distance_km: number;
  expected_duration_min: number;
  leader_id: string;
  leader_name?: string;
  leader_phone?: string;
  participant_count?: number;
  is_member?: number | boolean;
  status: 'PLANNED' | 'LOBBY' | 'ACTIVE' | 'PAUSED' | 'ENDED' | 'ARCHIVED';
  started_at: string | null;
  ended_at: string | null;
  max_participants: number;
}

export interface RideMembership {
  id: string;
  ride_id: string;
  user_id: string;
  role_in_ride: string;
  readiness_gps: number | boolean;
  readiness_background_location: number | boolean;
  readiness_offline_route: number | boolean;
  readiness_bluetooth: number | boolean;
  readiness_voice: number | boolean;
  readiness_emergency_contact: number | boolean;
  peloton_status: PelotonStatus;
}

export interface ParticipantRecord extends RideMembership {
  full_name: string;
  email: string | null;
  phone: string | null;
  account_role: string;
  emergency_contact_phone: string | null;
}

export interface TurnInstruction {
  index: number;
  lat: number;
  lng: number;
  distanceFromStartKm: number;
  instruction: string;
  maneuver: string;
}

export interface CheckpointRecord {
  id: string;
  ride_id: string;
  sequence_order: number;
  name: string;
  checkpoint_type: string;
  lat: number;
  lng: number;
  geofence_radius_m: number;
  distance_from_start_km: number;
  dwell_seconds_required: number;
  target_eta_minutes: number | null;
  notes: string | null;
}

export interface RouteMarkerRecord {
  id: string;
  ride_id: string;
  created_by: string;
  created_by_name?: string;
  category: string;
  severity: 'INFO' | 'CAUTION' | 'CRITICAL';
  title: string;
  description: string | null;
  lat: number;
  lng: number;
  distance_from_start_km: number | null;
  created_at: string;
}

export interface OfflineRoutePackage {
  downloadedAt: string;
  ride: RideRecord;
  route: {
    id: string;
    name: string;
    versionNumber: number;
    totalDistanceKm: number;
    elevationGainM: number;
    checksum: string;
    packageSizeBytes: number;
    publishedAt: string | null;
    geometry: { type: string; coordinates: number[][] } | null;
    turnInstructions: TurnInstruction[];
  } | null;
  checkpoints: CheckpointRecord[];
  markers: RouteMarkerRecord[];
}

export interface PelotonRiderSnapshot {
  userId: string;
  fullName: string;
  roleInRide: string;
  pelotonStatus: PelotonStatus;
  freshness: LocationFreshness;
  locationAgeSeconds: number | null;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  speedKmh: number;
  headingDeg: number | null;
  routeProgressPct: number;
  distanceFromLeaderM: number;
  distanceFromRouteM: number;
  source: string | null;
  batteryPct: number | null;
  connectivity: string;
  gpsMode: string;
  blePeersNearby: number;
  recordedAt: string | null;
}

export interface PelotonSummary {
  rideId: string;
  totalRiders: number;
  activeRiders: number;
  onRouteRiders: number;
  fallingBehindRiders: number;
  stoppedRiders: number;
  offlineRiders: number;
  activeSosCount: number;
  leaderLocation: {
    userId: string;
    fullName: string;
    lat: number;
    lng: number;
    freshness: LocationFreshness;
    ageSeconds: number | null;
    recordedAt: string | null;
  } | null;
  fragmentationSpreadM: number;
  riders: PelotonRiderSnapshot[];
}

export interface AnnouncementRecord {
  id: string;
  ride_id: string;
  sender_id: string;
  sender_name?: string;
  category: string;
  priority: number;
  title: string;
  message: string;
  voice_enabled: number | boolean;
  created_at: string;
}

export interface LeaderboardResponse {
  rideId: string;
  totalDistanceKm: number;
  overallRankings: Array<{
    rank: number;
    userId: string;
    fullName: string;
    roleInRide: string;
    completedCheckpoints: number;
    totalCheckpoints: number;
    completionPct: number;
    nextCheckpoint: { id: string; name: string; distanceKm: number } | null;
    remainingDistanceKm: number;
    latestArrivalAt: string | null;
  }>;
  checkpoints: Array<{
    checkpoint: CheckpointRecord;
    arrivals: Array<{
      id: string;
      userId: string;
      fullName: string;
      roleInRide: string;
      arrivedAt: string;
      dwellSeconds: number;
      rank: number;
      verified: boolean;
    }>;
  }>;
}

export interface SosIncident {
  id: string;
  idempotency_key: string;
  ride_id: string;
  rider_id: string;
  rider_name?: string;
  rider_phone?: string;
  lat: number;
  lng: number;
  reason: string;
  status: string;
  assigned_responder_id: string | null;
  responder_name?: string | null;
  triggered_at: string;
  server_received_at?: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, opts: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, { ...opts, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { error: text || 'Invalid server response' };
  }
  if (!res.ok) {
    throw new ApiError(res.status, String(data.error || `Request failed (${res.status})`));
  }
  return data as T;
}

export const aeroApi = {
  health: () => request<{ status: string; dbDriver: string }>('/health'),

  login: (identifier: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),

  register: (payload: {
    fullName: string;
    email?: string;
    phone?: string;
    password: string;
    role: 'LEADER' | 'MEMBER';
    emergencyContactName?: string;
    emergencyContactPhone?: string;
  }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: (token: string) => request<AuthUser>('/api/auth/me', {}, token),

  updateProfile: (
    token: string,
    payload: {
      emergencyContactName?: string;
      emergencyContactPhone?: string;
      bloodGroup?: string;
      permissionsOnboarded?: boolean;
    }
  ) =>
    request<{ updated: boolean }>('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(payload) }, token),

  listRides: (token: string) => request<{ rides: RideRecord[] }>('/api/rides', {}, token),

  createRide: (
    token: string,
    payload: {
      title: string;
      description?: string;
      startLocationName: string;
      destinationName: string;
      distanceKm: number;
      expectedDurationMin: number;
      maxParticipants?: number;
    }
  ) => request<{ ride: RideRecord }>('/api/rides', { method: 'POST', body: JSON.stringify(payload) }, token),

  joinRide: (token: string, rideCode: string) =>
    request<{ joined: boolean; ride: RideRecord }>(
      '/api/rides/join',
      { method: 'POST', body: JSON.stringify({ rideCode }) },
      token
    ),

  getRideDetails: (token: string, rideId: string) =>
    request<{
      ride: RideRecord;
      myMembership: RideMembership | null;
      activeRoute: {
        id: string;
        name: string;
        current_version: number;
        published_version: number | null;
        total_distance_km: number;
        elevation_gain_m: number;
        offline_package_size_bytes: number;
        checksum: string;
      } | null;
    }>(`/api/rides/${rideId}`, {}, token),

  getParticipants: (token: string, rideId: string) =>
    request<{ participants: ParticipantRecord[] }>(`/api/rides/${rideId}/participants`, {}, token),

  updateReadiness: (
    token: string,
    rideId: string,
    payload: {
      gps?: boolean;
      backgroundLocation?: boolean;
      offlineRoute?: boolean;
      bluetooth?: boolean;
      voice?: boolean;
      emergencyContact?: boolean;
    }
  ) =>
    request<{ membership: RideMembership }>(
      `/api/rides/${rideId}/readiness`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    ),

  updateRideStatus: (token: string, rideId: string, status: 'LOBBY' | 'ACTIVE' | 'PAUSED' | 'ENDED') =>
    request<{ ride: RideRecord }>(
      `/api/rides/${rideId}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      token
    ),

  updateRide: (
    token: string,
    rideId: string,
    payload: {
      title?: string;
      description?: string;
      startLocationName?: string;
      destinationName?: string;
      distanceKm?: number;
      expectedDurationMin?: number;
    }
  ) => request<{ ride: RideRecord }>(`/api/rides/${rideId}`, { method: 'PATCH', body: JSON.stringify(payload) }, token),

  getPeloton: (token: string, rideId: string) =>
    request<PelotonSummary>(`/api/rides/${rideId}/peloton`, {}, token),

  downloadRoutePackage: (token: string, rideId: string) =>
    request<OfflineRoutePackage>(`/api/rides/${rideId}/route/package`, {}, token),

  uploadRoute: (
    token: string,
    rideId: string,
    payload: { name?: string; gpxXml?: string; points?: Array<{ lat: number; lng: number; ele?: number }> }
  ) =>
    request<{ routeId: string; versionNumber: number; totalDistanceKm: number }>(
      `/api/rides/${rideId}/route`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  createCheckpoint: (
    token: string,
    rideId: string,
    payload: {
      name: string;
      checkpointType: string;
      lat: number;
      lng: number;
      distanceFromStartKm: number;
      notes?: string;
    }
  ) =>
    request<{ checkpoint: CheckpointRecord }>(
      `/api/rides/${rideId}/checkpoints`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  updateCheckpoint: (
    token: string,
    rideId: string,
    checkpointId: string,
    payload: {
      name?: string;
      checkpointType?: string;
      distanceFromStartKm?: number;
      notes?: string;
    }
  ) =>
    request<{ checkpoint: CheckpointRecord }>(
      `/api/rides/${rideId}/checkpoints/${checkpointId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    ),

  deleteCheckpoint: (token: string, rideId: string, checkpointId: string) =>
    request<{ removed: boolean }>(`/api/rides/${rideId}/checkpoints/${checkpointId}`, { method: 'DELETE' }, token),

  syncQueue: (
    token: string,
    rideId: string,
    events: Array<{
      idempotencyKey: string;
      eventType: 'CHECKPOINT_ARRIVAL' | 'HAZARD_REPORT' | 'LOCATION_POINT';
      clientCreatedAt: string;
      payload: Record<string, unknown>;
    }>
  ) =>
    request<{ results: Array<{ idempotencyKey: string; status: 'SYNCED' | 'DUPLICATE' | 'REJECTED'; detail?: string }> }>(
      `/api/rides/${rideId}/sync`,
      { method: 'POST', body: JSON.stringify({ events }) },
      token
    ),

  createMarker: (
    token: string,
    rideId: string,
    payload: {
      category: string;
      severity: 'INFO' | 'CAUTION' | 'CRITICAL';
      title: string;
      description?: string;
      lat: number;
      lng: number;
      distanceFromStartKm?: number;
    }
  ) =>
    request<{ marker: RouteMarkerRecord }>(
      `/api/rides/${rideId}/markers`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getMarkers: (token: string, rideId: string) =>
    request<{ markers: RouteMarkerRecord[] }>(`/api/rides/${rideId}/markers`, {}, token),

  submitLocationBatch: (
    token: string,
    rideId: string,
    payload: {
      samples: Array<{
        idempotencyKey?: string;
        lat: number;
        lng: number;
        accuracyM?: number;
        speedMps?: number;
        headingDeg?: number;
        trackingMode?: string;
        source: 'GPS' | 'SIMULATED';
        recordedAt: string;
      }>;
      deviceStatus?: {
        batteryPct?: number;
        connectivity: 'ONLINE' | 'POOR' | 'OFFLINE';
        gpsMode?: string;
      };
    }
  ) =>
    request<{ accepted: number; routeProgressPct: number; distanceFromRouteM: number }>(
      `/api/rides/${rideId}/locations/batch`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  arriveCheckpoint: (
    token: string,
    rideId: string,
    checkpointId: string,
    payload: { idempotencyKey: string; lat: number; lng: number; arrivedAt: string; dwellSeconds: number; observationCount: number }
  ) =>
    request<{ status: 'RECORDED' | 'DUPLICATE'; arrival?: Record<string, unknown> }>(
      `/api/rides/${rideId}/checkpoints/${checkpointId}/arrive`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getLeaderboard: (token: string, rideId: string) =>
    request<LeaderboardResponse>(`/api/rides/${rideId}/leaderboard`, {}, token),

  getAnnouncements: (token: string, rideId: string) =>
    request<{ announcements: AnnouncementRecord[] }>(`/api/rides/${rideId}/announcements`, {}, token),

  createAnnouncement: (
    token: string,
    rideId: string,
    payload: { category: string; priority: number; title: string; message: string; voiceEnabled: boolean }
  ) =>
    request<{ announcement: AnnouncementRecord }>(
      `/api/rides/${rideId}/announcements`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getSosIncidents: (token: string, rideId: string) =>
    request<{ incidents: SosIncident[] }>(`/api/rides/${rideId}/sos`, {}, token),

  triggerSos: (
    token: string,
    rideId: string,
    payload: { idempotencyKey: string; lat: number; lng: number; accuracyM?: number; reason: string; notes?: string; triggeredAt: string }
  ) =>
    request<{ sos: SosIncident; assignedResponder: { fullName: string; distanceM: number; etaMinutes: number } | null; serverAcknowledgedAt: string }>(
      `/api/rides/${rideId}/sos`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  respondSos: (
    token: string,
    rideId: string,
    sosId: string,
    payload: { action: 'ACKNOWLEDGED' | 'EN_ROUTE' | 'RESOLVED'; note?: string }
  ) =>
    request<{ sos: SosIncident }>(
      `/api/rides/${rideId}/sos/${sosId}/respond`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  upsertRecording: (
    token: string,
    payload: {
      id: string;
      groupRideId?: string | null;
      title: string;
      startTime: string;
      finishTime?: string | null;
      activeDurationSec: number;
      totalDistanceMeters: number;
      averageSpeedKmh: number;
      maximumSpeedKmh?: number | null;
      elevationGainM?: number | null;
      status: 'RECORDING' | 'PAUSED' | 'FINISHED' | 'SAVED';
      hideEndpoints?: boolean;
      hideRiderName?: boolean;
      points: Array<{
        id?: string;
        latitude: number;
        longitude: number;
        altitude?: number | null;
        accuracy?: number | null;
        speed?: number | null;
        timestamp: string;
        sequenceNumber: number;
      }>;
    }
  ) =>
    request<{ recording: Record<string, unknown>; syncedPoints: number }>(
      '/api/recordings',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  listRecordings: (token: string) =>
    request<{ recordings: Array<Record<string, unknown>> }>('/api/recordings', {}, token),

  getRecording: (token: string, recordingId: string) =>
    request<{ recording: Record<string, unknown>; points: Array<Record<string, unknown>> }>(
      `/api/recordings/${recordingId}`,
      {},
      token
    ),

  deleteRecording: (token: string, recordingId: string) =>
    request<{ deleted: boolean }>(`/api/recordings/${recordingId}`, { method: 'DELETE' }, token),
};
