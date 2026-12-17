-- AeroPack PostgreSQL + PostGIS Schema Migration (001_init_postgis.sql)
-- Production relational + geospatial schema for 20-100+ cyclist group coordination

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. USERS
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('LEADER', 'MEMBER', 'ADMIN')) DEFAULT 'MEMBER',
  avatar_url TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verification_code TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  emergency_contact_relation TEXT,
  blood_group TEXT,
  location_consent_at TIMESTAMPTZ,
  permissions_onboarded BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- 2. RIDES
CREATE TABLE IF NOT EXISTS rides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_code TEXT NOT NULL UNIQUE, -- e.g. AP-7021
  title TEXT NOT NULL,
  description TEXT,
  start_location_name TEXT NOT NULL,
  destination_name TEXT NOT NULL,
  start_point GEOGRAPHY(POINT, 4326),
  destination_point GEOGRAPHY(POINT, 4326),
  distance_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  expected_duration_min INTEGER NOT NULL DEFAULT 0,
  leader_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('PLANNED', 'LOBBY', 'ACTIVE', 'PAUSED', 'ENDED', 'ARCHIVED')) DEFAULT 'LOBBY',
  scheduled_start_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  active_route_id UUID,
  max_participants INTEGER NOT NULL DEFAULT 150,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rides_code ON rides(ride_code);
CREATE INDEX IF NOT EXISTS idx_rides_status ON rides(status);

-- 3. RIDE_MEMBERS
CREATE TABLE IF NOT EXISTS ride_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_in_ride TEXT NOT NULL CHECK (role_in_ride IN ('LEADER', 'SWEEP', 'MEDIC', 'MEMBER')) DEFAULT 'MEMBER',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  readiness_gps BOOLEAN NOT NULL DEFAULT FALSE,
  readiness_background_location BOOLEAN NOT NULL DEFAULT FALSE,
  readiness_offline_route BOOLEAN NOT NULL DEFAULT FALSE,
  readiness_bluetooth BOOLEAN NOT NULL DEFAULT FALSE,
  readiness_voice BOOLEAN NOT NULL DEFAULT FALSE,
  readiness_emergency_contact BOOLEAN NOT NULL DEFAULT FALSE,
  peloton_status TEXT NOT NULL CHECK (peloton_status IN ('READY', 'ACTIVE', 'ON_ROUTE', 'FALLING_BEHIND', 'STOPPED', 'OFFLINE', 'SOS')) DEFAULT 'READY',
  location_sharing_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (ride_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_ride_members_ride ON ride_members(ride_id);
CREATE INDEX IF NOT EXISTS idx_ride_members_user ON ride_members(user_id);

-- 4. ROUTES
CREATE TABLE IF NOT EXISTS routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  source_format TEXT NOT NULL CHECK (source_format IN ('GPX', 'GEOJSON', 'CUSTOM')) DEFAULT 'CUSTOM',
  current_version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  total_distance_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  elevation_gain_m DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. ROUTE_VERSIONS
CREATE TABLE IF NOT EXISTS route_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id UUID NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  polyline_geojson JSONB NOT NULL, -- LineString coordinates [[lng, lat, ele], ...]
  route_geom GEOGRAPHY(LINESTRING, 4326),
  gpx_raw TEXT,
  turn_instructions JSONB NOT NULL DEFAULT '[]'::jsonb,
  offline_package_size_bytes INTEGER NOT NULL DEFAULT 0,
  checksum TEXT NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (route_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_route_versions_geom ON route_versions USING GIST(route_geom);

-- 6. CHECKPOINTS
CREATE TABLE IF NOT EXISTS checkpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  route_version_id UUID REFERENCES route_versions(id) ON DELETE SET NULL,
  sequence_order INTEGER NOT NULL,
  name TEXT NOT NULL,
  checkpoint_type TEXT NOT NULL CHECK (checkpoint_type IN ('START', 'CHECKPOINT', 'WATER_STOP', 'FOOD_STOP', 'REST_AREA', 'FINISH')) DEFAULT 'CHECKPOINT',
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  geom GEOGRAPHY(POINT, 4326),
  geofence_radius_m DOUBLE PRECISION NOT NULL DEFAULT 80,
  distance_from_start_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  dwell_seconds_required INTEGER NOT NULL DEFAULT 5,
  target_eta_minutes INTEGER,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_checkpoints_ride_seq ON checkpoints(ride_id, sequence_order);
CREATE INDEX IF NOT EXISTS idx_checkpoints_geom ON checkpoints USING GIST(geom);

-- 7. ROUTE_MARKERS
CREATE TABLE IF NOT EXISTS route_markers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id),
  category TEXT NOT NULL CHECK (category IN (
    'POTHOLE', 'DANGEROUS_JUNCTION', 'SHARP_TURN', 'ROAD_DAMAGE',
    'WATER_STOP', 'FOOD_STOP', 'REST_AREA', 'NAVIGATION_INSTRUCTION', 'HAZARD_OTHER'
  )),
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'CAUTION', 'CRITICAL')) DEFAULT 'CAUTION',
  title TEXT NOT NULL,
  description TEXT,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  geom GEOGRAPHY(POINT, 4326),
  distance_from_start_km DOUBLE PRECISION,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_route_markers_ride ON route_markers(ride_id) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_route_markers_geom ON route_markers USING GIST(geom);

-- 8. RIDER_LOCATIONS (Latest known state per rider per ride)
CREATE TABLE IF NOT EXISTS rider_locations (
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  geom GEOGRAPHY(POINT, 4326),
  accuracy_m DOUBLE PRECISION,
  speed_mps DOUBLE PRECISION,
  heading_deg DOUBLE PRECISION,
  altitude_m DOUBLE PRECISION,
  route_progress_pct DOUBLE PRECISION DEFAULT 0,
  distance_from_leader_m DOUBLE PRECISION DEFAULT 0,
  distance_from_route_m DOUBLE PRECISION DEFAULT 0,
  tracking_mode TEXT NOT NULL DEFAULT 'NORMAL',
  source TEXT NOT NULL DEFAULT 'GPS', -- GPS | SIMULATED
  recorded_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ride_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_rider_locations_geom ON rider_locations USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_rider_locations_recorded ON rider_locations(ride_id, recorded_at DESC);

-- 9. LOCATION_HISTORY (Batched historical points, subject to retention policy)
CREATE TABLE IF NOT EXISTS location_history (
  id BIGSERIAL PRIMARY KEY,
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  accuracy_m DOUBLE PRECISION,
  speed_mps DOUBLE PRECISION,
  heading_deg DOUBLE PRECISION,
  source TEXT NOT NULL DEFAULT 'GPS',
  idempotency_key TEXT,
  recorded_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_location_history_ride_user_time ON location_history(ride_id, user_id, recorded_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_location_history_idempotency ON location_history(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- 10. RIDE_EVENTS (Offline-first synchronized event log with idempotency)
CREATE TABLE IF NOT EXISTS ride_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  client_created_at TIMESTAMPTZ NOT NULL,
  server_received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ride_events_ride ON ride_events(ride_id, server_received_at DESC);

-- 11. SOS_REQUESTS
CREATE TABLE IF NOT EXISTS sos_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  rider_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  geom GEOGRAPHY(POINT, 4326),
  accuracy_m DOUBLE PRECISION,
  reason TEXT DEFAULT 'EMERGENCY_ASSISTANCE',
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN (
    'CREATED', 'PENDING_DELIVERY', 'SENT', 'ACKNOWLEDGED',
    'RESPONDER_ASSIGNED', 'RESPONDER_EN_ROUTE', 'RESOLVED'
  )) DEFAULT 'SENT',
  assigned_responder_id UUID REFERENCES users(id),
  triggered_at TIMESTAMPTZ NOT NULL,
  server_received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sos_requests_ride_status ON sos_requests(ride_id, status);

-- 12. SOS_RESPONSES
CREATE TABLE IF NOT EXISTS sos_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sos_id UUID NOT NULL REFERENCES sos_requests(id) ON DELETE CASCADE,
  responder_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('ASSIGNED', 'ACKNOWLEDGED', 'EN_ROUTE', 'DECLINED', 'RESOLVED')),
  distance_m DOUBLE PRECISION,
  eta_minutes INTEGER,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sos_responses_sos ON sos_responses(sos_id, created_at DESC);

-- 13. CHECKPOINT_ARRIVALS (Server-authoritative ranking + duplicate protection)
CREATE TABLE IF NOT EXISTS checkpoint_arrivals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  checkpoint_id UUID NOT NULL REFERENCES checkpoints(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  arrived_at TIMESTAMPTZ NOT NULL,
  dwell_seconds INTEGER NOT NULL DEFAULT 0,
  observation_count INTEGER NOT NULL DEFAULT 1,
  rank_position INTEGER,
  verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (checkpoint_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_checkpoint_arrivals_cp_rank ON checkpoint_arrivals(checkpoint_id, arrived_at ASC);

-- 14. ANNOUNCEMENTS
CREATE TABLE IF NOT EXISTS announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('TEXT', 'VOICE', 'HAZARD', 'REGROUP', 'ROUTE_CHANGE', 'EMERGENCY')) DEFAULT 'TEXT',
  priority INTEGER NOT NULL DEFAULT 3, -- 1=EMERGENCY, 2=HAZARD, 3=NAV/LEADER, 4=CHECKPOINT, 5=ROUTINE
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  voice_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_announcements_ride ON announcements(ride_id, created_at DESC);

-- 15. DEVICE_STATUS
CREATE TABLE IF NOT EXISTS device_status (
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  battery_pct INTEGER,
  is_charging BOOLEAN,
  connectivity TEXT NOT NULL DEFAULT 'ONLINE', -- ONLINE | POOR | OFFLINE
  network_type TEXT,
  ble_peers_nearby INTEGER NOT NULL DEFAULT 0,
  gps_mode TEXT NOT NULL DEFAULT 'NORMAL',
  bytes_sent_session BIGINT NOT NULL DEFAULT 0,
  bytes_received_session BIGINT NOT NULL DEFAULT 0,
  app_version TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ride_id, user_id)
);

-- 16. AUDIT_LOGS (Emergency, auth, & admin operations)
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id UUID REFERENCES users(id),
  ride_id UUID REFERENCES rides(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

-- 17. RECORDED_RIDES (Personal Strava-style activity recording)
CREATE TABLE IF NOT EXISTS recorded_rides (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_ride_id UUID REFERENCES rides(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  start_time TIMESTAMPTZ NOT NULL,
  finish_time TIMESTAMPTZ,
  active_duration_sec INTEGER NOT NULL DEFAULT 0,
  total_distance_meters DOUBLE PRECISION NOT NULL DEFAULT 0,
  average_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
  maximum_speed_kmh DOUBLE PRECISION,
  elevation_gain_m DOUBLE PRECISION,
  status TEXT NOT NULL CHECK (status IN ('RECORDING', 'PAUSED', 'FINISHED', 'SAVED')) DEFAULT 'FINISHED',
  hide_endpoints BOOLEAN NOT NULL DEFAULT TRUE,
  hide_rider_name BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recorded_rides_user ON recorded_rides(user_id, start_time DESC);

-- 18. RECORDED_ROUTE_POINTS
CREATE TABLE IF NOT EXISTS recorded_route_points (
  id UUID PRIMARY KEY,
  recorded_ride_id UUID NOT NULL REFERENCES recorded_rides(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  altitude DOUBLE PRECISION,
  accuracy DOUBLE PRECISION,
  speed DOUBLE PRECISION,
  recorded_at TIMESTAMPTZ NOT NULL,
  sequence_number INTEGER NOT NULL,
  UNIQUE (recorded_ride_id, sequence_number)
);

CREATE INDEX IF NOT EXISTS idx_recorded_points_ride_seq ON recorded_route_points(recorded_ride_id, sequence_number ASC);

