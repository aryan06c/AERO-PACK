import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DbClient } from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('LEADER', 'MEMBER', 'ADMIN')) DEFAULT 'MEMBER',
  avatar_url TEXT,
  is_verified INTEGER NOT NULL DEFAULT 0,
  verification_code TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  emergency_contact_relation TEXT,
  blood_group TEXT,
  location_consent_at TEXT,
  permissions_onboarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS rides (
  id TEXT PRIMARY KEY,
  ride_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT,
  start_location_name TEXT NOT NULL,
  destination_name TEXT NOT NULL,
  start_lat REAL,
  start_lng REAL,
  dest_lat REAL,
  dest_lng REAL,
  distance_km REAL NOT NULL DEFAULT 0,
  expected_duration_min INTEGER NOT NULL DEFAULT 0,
  leader_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('PLANNED', 'LOBBY', 'ACTIVE', 'PAUSED', 'ENDED', 'ARCHIVED')) DEFAULT 'LOBBY',
  scheduled_start_at TEXT,
  started_at TEXT,
  ended_at TEXT,
  active_route_id TEXT,
  max_participants INTEGER NOT NULL DEFAULT 150,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_rides_code ON rides(ride_code);
CREATE INDEX IF NOT EXISTS idx_rides_status ON rides(status);

CREATE TABLE IF NOT EXISTS ride_members (
  id TEXT PRIMARY KEY,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_in_ride TEXT NOT NULL CHECK (role_in_ride IN ('LEADER', 'SWEEP', 'MEDIC', 'MEMBER')) DEFAULT 'MEMBER',
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  left_at TEXT,
  readiness_gps INTEGER NOT NULL DEFAULT 0,
  readiness_background_location INTEGER NOT NULL DEFAULT 0,
  readiness_offline_route INTEGER NOT NULL DEFAULT 0,
  readiness_bluetooth INTEGER NOT NULL DEFAULT 0,
  readiness_voice INTEGER NOT NULL DEFAULT 0,
  readiness_emergency_contact INTEGER NOT NULL DEFAULT 0,
  peloton_status TEXT NOT NULL CHECK (peloton_status IN ('READY', 'ACTIVE', 'ON_ROUTE', 'FALLING_BEHIND', 'STOPPED', 'OFFLINE', 'SOS')) DEFAULT 'READY',
  location_sharing_enabled INTEGER NOT NULL DEFAULT 1,
  UNIQUE (ride_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_ride_members_ride ON ride_members(ride_id);
CREATE INDEX IF NOT EXISTS idx_ride_members_user ON ride_members(user_id);

CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  source_format TEXT NOT NULL CHECK (source_format IN ('GPX', 'GEOJSON', 'CUSTOM')) DEFAULT 'CUSTOM',
  current_version INTEGER NOT NULL DEFAULT 1,
  published_version INTEGER,
  total_distance_km REAL NOT NULL DEFAULT 0,
  elevation_gain_m REAL NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS route_versions (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  polyline_geojson TEXT NOT NULL,
  gpx_raw TEXT,
  turn_instructions TEXT NOT NULL DEFAULT '[]',
  offline_package_size_bytes INTEGER NOT NULL DEFAULT 0,
  checksum TEXT NOT NULL,
  is_published INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (route_id, version_number)
);

CREATE TABLE IF NOT EXISTS checkpoints (
  id TEXT PRIMARY KEY,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  route_version_id TEXT REFERENCES route_versions(id) ON DELETE SET NULL,
  sequence_order INTEGER NOT NULL,
  name TEXT NOT NULL,
  checkpoint_type TEXT NOT NULL CHECK (checkpoint_type IN ('START', 'CHECKPOINT', 'WATER_STOP', 'FOOD_STOP', 'REST_AREA', 'FINISH')) DEFAULT 'CHECKPOINT',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  geofence_radius_m REAL NOT NULL DEFAULT 80,
  distance_from_start_km REAL NOT NULL DEFAULT 0,
  dwell_seconds_required INTEGER NOT NULL DEFAULT 5,
  target_eta_minutes INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_checkpoints_ride_seq ON checkpoints(ride_id, sequence_order);

CREATE TABLE IF NOT EXISTS route_markers (
  id TEXT PRIMARY KEY,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id),
  category TEXT NOT NULL CHECK (category IN (
    'POTHOLE', 'DANGEROUS_JUNCTION', 'SHARP_TURN', 'ROAD_DAMAGE',
    'WATER_STOP', 'FOOD_STOP', 'REST_AREA', 'NAVIGATION_INSTRUCTION', 'HAZARD_OTHER'
  )),
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'CAUTION', 'CRITICAL')) DEFAULT 'CAUTION',
  title TEXT NOT NULL,
  description TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  distance_from_start_km REAL,
  is_active INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_route_markers_ride ON route_markers(ride_id, is_active);

CREATE TABLE IF NOT EXISTS rider_locations (
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accuracy_m REAL,
  speed_mps REAL,
  heading_deg REAL,
  altitude_m REAL,
  route_progress_pct REAL DEFAULT 0,
  distance_from_leader_m REAL DEFAULT 0,
  distance_from_route_m REAL DEFAULT 0,
  tracking_mode TEXT NOT NULL DEFAULT 'NORMAL',
  source TEXT NOT NULL DEFAULT 'GPS',
  recorded_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (ride_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_rider_locations_recorded ON rider_locations(ride_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS location_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accuracy_m REAL,
  speed_mps REAL,
  heading_deg REAL,
  source TEXT NOT NULL DEFAULT 'GPS',
  idempotency_key TEXT UNIQUE,
  recorded_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_location_history_ride_user ON location_history(ride_id, user_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS ride_events (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  client_created_at TEXT NOT NULL,
  server_received_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ride_events_ride ON ride_events(ride_id, server_received_at DESC);

CREATE TABLE IF NOT EXISTS sos_requests (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  rider_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accuracy_m REAL,
  reason TEXT DEFAULT 'EMERGENCY_ASSISTANCE',
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN (
    'CREATED', 'PENDING_DELIVERY', 'SENT', 'ACKNOWLEDGED',
    'RESPONDER_ASSIGNED', 'RESPONDER_EN_ROUTE', 'RESOLVED'
  )) DEFAULT 'SENT',
  assigned_responder_id TEXT REFERENCES users(id),
  triggered_at TEXT NOT NULL,
  server_received_at TEXT NOT NULL DEFAULT (datetime('now')),
  acknowledged_at TEXT,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sos_requests_ride_status ON sos_requests(ride_id, status);

CREATE TABLE IF NOT EXISTS sos_responses (
  id TEXT PRIMARY KEY,
  sos_id TEXT NOT NULL REFERENCES sos_requests(id) ON DELETE CASCADE,
  responder_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('ASSIGNED', 'ACKNOWLEDGED', 'EN_ROUTE', 'DECLINED', 'RESOLVED')),
  distance_m REAL,
  eta_minutes INTEGER,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS checkpoint_arrivals (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  checkpoint_id TEXT NOT NULL REFERENCES checkpoints(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  arrived_at TEXT NOT NULL,
  dwell_seconds INTEGER NOT NULL DEFAULT 0,
  observation_count INTEGER NOT NULL DEFAULT 1,
  rank_position INTEGER,
  verified INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (checkpoint_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_checkpoint_arrivals_cp ON checkpoint_arrivals(checkpoint_id, arrived_at ASC);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('TEXT', 'VOICE', 'HAZARD', 'REGROUP', 'ROUTE_CHANGE', 'EMERGENCY')) DEFAULT 'TEXT',
  priority INTEGER NOT NULL DEFAULT 3,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  voice_enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_announcements_ride ON announcements(ride_id, created_at DESC);

CREATE TABLE IF NOT EXISTS device_status (
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  battery_pct INTEGER,
  is_charging INTEGER,
  connectivity TEXT NOT NULL DEFAULT 'ONLINE',
  network_type TEXT,
  ble_peers_nearby INTEGER NOT NULL DEFAULT 0,
  gps_mode TEXT NOT NULL DEFAULT 'NORMAL',
  bytes_sent_session INTEGER NOT NULL DEFAULT 0,
  bytes_received_session INTEGER NOT NULL DEFAULT 0,
  app_version TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (ride_id, user_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id TEXT REFERENCES users(id),
  ride_id TEXT REFERENCES rides(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS recorded_rides (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_ride_id TEXT REFERENCES rides(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  start_time TEXT NOT NULL,
  finish_time TEXT,
  active_duration_sec INTEGER NOT NULL DEFAULT 0,
  total_distance_meters REAL NOT NULL DEFAULT 0,
  average_speed_kmh REAL NOT NULL DEFAULT 0,
  maximum_speed_kmh REAL,
  elevation_gain_m REAL,
  status TEXT NOT NULL CHECK (status IN ('RECORDING', 'PAUSED', 'FINISHED', 'SAVED')) DEFAULT 'FINISHED',
  hide_endpoints INTEGER NOT NULL DEFAULT 1,
  hide_rider_name INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_recorded_rides_user ON recorded_rides(user_id, start_time DESC);

CREATE TABLE IF NOT EXISTS recorded_route_points (
  id TEXT PRIMARY KEY,
  recorded_ride_id TEXT NOT NULL REFERENCES recorded_rides(id) ON DELETE CASCADE,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  altitude REAL,
  accuracy REAL,
  speed REAL,
  recorded_at TEXT NOT NULL,
  sequence_number INTEGER NOT NULL,
  UNIQUE (recorded_ride_id, sequence_number)
);
CREATE INDEX IF NOT EXISTS idx_recorded_points_ride_seq ON recorded_route_points(recorded_ride_id, sequence_number ASC);
`;

export async function runMigrations(db: DbClient): Promise<void> {
  if (db.driver === 'postgres') {
    const migrationPath = path.resolve(__dirname, '../../migrations/001_init_postgis.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');
    await db.exec(sql);
    return;
  }
  await db.exec(SQLITE_SCHEMA);
}
