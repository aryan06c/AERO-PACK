-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "avatar_url" TEXT,
    "is_verified" INTEGER NOT NULL DEFAULT 0,
    "verification_code" TEXT,
    "emergency_contact_name" TEXT,
    "emergency_contact_phone" TEXT,
    "emergency_contact_relation" TEXT,
    "blood_group" TEXT,
    "location_consent_at" TEXT,
    "permissions_onboarded" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    "updated_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rides" (
    "id" TEXT NOT NULL,
    "ride_code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "start_location_name" TEXT NOT NULL,
    "destination_name" TEXT NOT NULL,
    "start_lat" DOUBLE PRECISION,
    "start_lng" DOUBLE PRECISION,
    "dest_lat" DOUBLE PRECISION,
    "dest_lng" DOUBLE PRECISION,
    "distance_km" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "expected_duration_min" INTEGER NOT NULL DEFAULT 0,
    "leader_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LOBBY',
    "scheduled_start_at" TEXT,
    "started_at" TEXT,
    "ended_at" TEXT,
    "active_route_id" TEXT,
    "max_participants" INTEGER NOT NULL DEFAULT 150,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    "updated_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "rides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ride_members" (
    "id" TEXT NOT NULL,
    "ride_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role_in_ride" TEXT NOT NULL DEFAULT 'MEMBER',
    "joined_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    "left_at" TEXT,
    "readiness_gps" INTEGER NOT NULL DEFAULT 0,
    "readiness_background_location" INTEGER NOT NULL DEFAULT 0,
    "readiness_offline_route" INTEGER NOT NULL DEFAULT 0,
    "readiness_bluetooth" INTEGER NOT NULL DEFAULT 0,
    "readiness_voice" INTEGER NOT NULL DEFAULT 0,
    "readiness_emergency_contact" INTEGER NOT NULL DEFAULT 0,
    "peloton_status" TEXT NOT NULL DEFAULT 'READY',
    "location_sharing_enabled" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ride_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "routes" (
    "id" TEXT NOT NULL,
    "ride_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source_format" TEXT NOT NULL DEFAULT 'CUSTOM',
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "published_version" INTEGER,
    "total_distance_km" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "elevation_gain_m" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "created_by" TEXT NOT NULL,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    "updated_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "routes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_versions" (
    "id" TEXT NOT NULL,
    "route_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "polyline_geojson" TEXT NOT NULL,
    "gpx_raw" TEXT,
    "turn_instructions" TEXT NOT NULL DEFAULT '[]',
    "offline_package_size_bytes" INTEGER NOT NULL DEFAULT 0,
    "checksum" TEXT NOT NULL,
    "is_published" INTEGER NOT NULL DEFAULT 0,
    "published_at" TEXT,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "route_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkpoints" (
    "id" TEXT NOT NULL,
    "ride_id" TEXT NOT NULL,
    "route_version_id" TEXT,
    "sequence_order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "checkpoint_type" TEXT NOT NULL DEFAULT 'CHECKPOINT',
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "geofence_radius_m" DOUBLE PRECISION NOT NULL DEFAULT 80,
    "distance_from_start_km" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "dwell_seconds_required" INTEGER NOT NULL DEFAULT 5,
    "target_eta_minutes" INTEGER,
    "notes" TEXT,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "checkpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_markers" (
    "id" TEXT NOT NULL,
    "ride_id" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'CAUTION',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "distance_from_start_km" DOUBLE PRECISION,
    "is_active" INTEGER NOT NULL DEFAULT 1,
    "expires_at" TEXT,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "route_markers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rider_locations" (
    "ride_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy_m" DOUBLE PRECISION,
    "speed_mps" DOUBLE PRECISION,
    "heading_deg" DOUBLE PRECISION,
    "altitude_m" DOUBLE PRECISION,
    "route_progress_pct" DOUBLE PRECISION DEFAULT 0,
    "distance_from_leader_m" DOUBLE PRECISION DEFAULT 0,
    "distance_from_route_m" DOUBLE PRECISION DEFAULT 0,
    "tracking_mode" TEXT NOT NULL DEFAULT 'NORMAL',
    "source" TEXT NOT NULL DEFAULT 'GPS',
    "recorded_at" TEXT NOT NULL,
    "received_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "rider_locations_pkey" PRIMARY KEY ("ride_id","user_id")
);

-- CreateTable
CREATE TABLE "location_history" (
    "id" SERIAL NOT NULL,
    "ride_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy_m" DOUBLE PRECISION,
    "speed_mps" DOUBLE PRECISION,
    "heading_deg" DOUBLE PRECISION,
    "source" TEXT NOT NULL DEFAULT 'GPS',
    "idempotency_key" TEXT,
    "recorded_at" TEXT NOT NULL,
    "received_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "location_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ride_events" (
    "id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "ride_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "client_created_at" TEXT NOT NULL,
    "server_received_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "ride_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sos_requests" (
    "id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "ride_id" TEXT NOT NULL,
    "rider_id" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy_m" DOUBLE PRECISION,
    "reason" TEXT DEFAULT 'EMERGENCY_ASSISTANCE',
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "assigned_responder_id" TEXT,
    "triggered_at" TEXT NOT NULL,
    "server_received_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    "acknowledged_at" TEXT,
    "resolved_at" TEXT,

    CONSTRAINT "sos_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sos_responses" (
    "id" TEXT NOT NULL,
    "sos_id" TEXT NOT NULL,
    "responder_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "distance_m" DOUBLE PRECISION,
    "eta_minutes" INTEGER,
    "note" TEXT,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "sos_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkpoint_arrivals" (
    "id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "ride_id" TEXT NOT NULL,
    "checkpoint_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "arrived_at" TEXT NOT NULL,
    "dwell_seconds" INTEGER NOT NULL DEFAULT 0,
    "observation_count" INTEGER NOT NULL DEFAULT 1,
    "rank_position" INTEGER,
    "verified" INTEGER NOT NULL DEFAULT 1,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "checkpoint_arrivals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" TEXT NOT NULL,
    "ride_id" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'TEXT',
    "priority" INTEGER NOT NULL DEFAULT 3,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "voice_enabled" INTEGER NOT NULL DEFAULT 1,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_status" (
    "ride_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "battery_pct" INTEGER,
    "is_charging" INTEGER,
    "connectivity" TEXT NOT NULL DEFAULT 'ONLINE',
    "network_type" TEXT,
    "ble_peers_nearby" INTEGER NOT NULL DEFAULT 0,
    "gps_mode" TEXT NOT NULL DEFAULT 'NORMAL',
    "bytes_sent_session" INTEGER NOT NULL DEFAULT 0,
    "bytes_received_session" INTEGER NOT NULL DEFAULT 0,
    "app_version" TEXT,
    "updated_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "device_status_pkey" PRIMARY KEY ("ride_id","user_id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" SERIAL NOT NULL,
    "actor_user_id" TEXT,
    "ride_id" TEXT,
    "action" TEXT NOT NULL,
    "target_type" TEXT,
    "target_id" TEXT,
    "metadata" TEXT NOT NULL DEFAULT '{}',
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recorded_rides" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "group_ride_id" TEXT,
    "title" TEXT NOT NULL,
    "start_time" TEXT NOT NULL,
    "finish_time" TEXT,
    "active_duration_sec" INTEGER NOT NULL DEFAULT 0,
    "total_distance_meters" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "average_speed_kmh" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "maximum_speed_kmh" DOUBLE PRECISION,
    "elevation_gain_m" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'FINISHED',
    "hide_endpoints" INTEGER NOT NULL DEFAULT 1,
    "hide_rider_name" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    "updated_at" TEXT NOT NULL DEFAULT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),

    CONSTRAINT "recorded_rides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recorded_route_points" (
    "id" TEXT NOT NULL,
    "recorded_ride_id" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "altitude" DOUBLE PRECISION,
    "accuracy" DOUBLE PRECISION,
    "speed" DOUBLE PRECISION,
    "recorded_at" TEXT NOT NULL,
    "sequence_number" INTEGER NOT NULL,

    CONSTRAINT "recorded_route_points_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE INDEX "idx_users_role" ON "users"("role");

-- CreateIndex
CREATE UNIQUE INDEX "rides_ride_code_key" ON "rides"("ride_code");

-- CreateIndex
CREATE INDEX "idx_rides_code" ON "rides"("ride_code");

-- CreateIndex
CREATE INDEX "idx_rides_status" ON "rides"("status");

-- CreateIndex
CREATE INDEX "idx_ride_members_ride" ON "ride_members"("ride_id");

-- CreateIndex
CREATE INDEX "idx_ride_members_user" ON "ride_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "ride_members_ride_id_user_id_key" ON "ride_members"("ride_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "route_versions_route_id_version_number_key" ON "route_versions"("route_id", "version_number");

-- CreateIndex
CREATE INDEX "idx_checkpoints_ride_seq" ON "checkpoints"("ride_id", "sequence_order");

-- CreateIndex
CREATE INDEX "idx_route_markers_ride" ON "route_markers"("ride_id", "is_active");

-- CreateIndex
CREATE INDEX "idx_rider_locations_recorded" ON "rider_locations"("ride_id", "recorded_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "location_history_idempotency_key_key" ON "location_history"("idempotency_key");

-- CreateIndex
CREATE INDEX "idx_location_history_ride_user" ON "location_history"("ride_id", "user_id", "recorded_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ride_events_idempotency_key_key" ON "ride_events"("idempotency_key");

-- CreateIndex
CREATE INDEX "idx_ride_events_ride" ON "ride_events"("ride_id", "server_received_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "sos_requests_idempotency_key_key" ON "sos_requests"("idempotency_key");

-- CreateIndex
CREATE INDEX "idx_sos_requests_ride_status" ON "sos_requests"("ride_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "checkpoint_arrivals_idempotency_key_key" ON "checkpoint_arrivals"("idempotency_key");

-- CreateIndex
CREATE INDEX "idx_checkpoint_arrivals_cp" ON "checkpoint_arrivals"("checkpoint_id", "arrived_at" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "checkpoint_arrivals_checkpoint_id_user_id_key" ON "checkpoint_arrivals"("checkpoint_id", "user_id");

-- CreateIndex
CREATE INDEX "idx_announcements_ride" ON "announcements"("ride_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_audit_logs_created" ON "audit_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_recorded_rides_user" ON "recorded_rides"("user_id", "start_time" DESC);

-- CreateIndex
CREATE INDEX "idx_recorded_points_ride_seq" ON "recorded_route_points"("recorded_ride_id", "sequence_number" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "recorded_route_points_recorded_ride_id_sequence_number_key" ON "recorded_route_points"("recorded_ride_id", "sequence_number");

-- AddForeignKey
ALTER TABLE "rides" ADD CONSTRAINT "rides_leader_id_fkey" FOREIGN KEY ("leader_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ride_members" ADD CONSTRAINT "ride_members_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ride_members" ADD CONSTRAINT "ride_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "routes" ADD CONSTRAINT "routes_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "routes" ADD CONSTRAINT "routes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "route_versions" ADD CONSTRAINT "route_versions_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "checkpoints" ADD CONSTRAINT "checkpoints_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "checkpoints" ADD CONSTRAINT "checkpoints_route_version_id_fkey" FOREIGN KEY ("route_version_id") REFERENCES "route_versions"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "route_markers" ADD CONSTRAINT "route_markers_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "route_markers" ADD CONSTRAINT "route_markers_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "rider_locations" ADD CONSTRAINT "rider_locations_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "rider_locations" ADD CONSTRAINT "rider_locations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "location_history" ADD CONSTRAINT "location_history_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "location_history" ADD CONSTRAINT "location_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ride_events" ADD CONSTRAINT "ride_events_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ride_events" ADD CONSTRAINT "ride_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sos_requests" ADD CONSTRAINT "sos_requests_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sos_requests" ADD CONSTRAINT "sos_requests_rider_id_fkey" FOREIGN KEY ("rider_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sos_requests" ADD CONSTRAINT "sos_requests_assigned_responder_id_fkey" FOREIGN KEY ("assigned_responder_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sos_responses" ADD CONSTRAINT "sos_responses_sos_id_fkey" FOREIGN KEY ("sos_id") REFERENCES "sos_requests"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "sos_responses" ADD CONSTRAINT "sos_responses_responder_id_fkey" FOREIGN KEY ("responder_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "checkpoint_arrivals" ADD CONSTRAINT "checkpoint_arrivals_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "checkpoint_arrivals" ADD CONSTRAINT "checkpoint_arrivals_checkpoint_id_fkey" FOREIGN KEY ("checkpoint_id") REFERENCES "checkpoints"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "checkpoint_arrivals" ADD CONSTRAINT "checkpoint_arrivals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "device_status" ADD CONSTRAINT "device_status_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "device_status" ADD CONSTRAINT "device_status_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_ride_id_fkey" FOREIGN KEY ("ride_id") REFERENCES "rides"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recorded_rides" ADD CONSTRAINT "recorded_rides_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recorded_rides" ADD CONSTRAINT "recorded_rides_group_ride_id_fkey" FOREIGN KEY ("group_ride_id") REFERENCES "rides"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "recorded_route_points" ADD CONSTRAINT "recorded_route_points_recorded_ride_id_fkey" FOREIGN KEY ("recorded_ride_id") REFERENCES "recorded_rides"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK (role IN ('LEADER', 'MEMBER', 'ADMIN'));
ALTER TABLE "rides" ADD CONSTRAINT "rides_status_check" CHECK (status IN ('PLANNED', 'LOBBY', 'ACTIVE', 'PAUSED', 'ENDED', 'ARCHIVED'));
ALTER TABLE "ride_members" ADD CONSTRAINT "ride_members_role_in_ride_check" CHECK (role_in_ride IN ('LEADER', 'SWEEP', 'MEDIC', 'MEMBER'));
ALTER TABLE "ride_members" ADD CONSTRAINT "ride_members_peloton_status_check" CHECK (peloton_status IN ('READY', 'ACTIVE', 'ON_ROUTE', 'FALLING_BEHIND', 'STOPPED', 'OFFLINE', 'SOS'));
ALTER TABLE "routes" ADD CONSTRAINT "routes_source_format_check" CHECK (source_format IN ('GPX', 'GEOJSON', 'CUSTOM'));
ALTER TABLE "checkpoints" ADD CONSTRAINT "checkpoints_checkpoint_type_check" CHECK (checkpoint_type IN ('START', 'CHECKPOINT', 'WATER_STOP', 'FOOD_STOP', 'REST_AREA', 'FINISH'));
ALTER TABLE "route_markers" ADD CONSTRAINT "route_markers_category_check" CHECK (category IN ( 'POTHOLE', 'DANGEROUS_JUNCTION', 'SHARP_TURN', 'ROAD_DAMAGE', 'WATER_STOP', 'FOOD_STOP', 'REST_AREA', 'NAVIGATION_INSTRUCTION', 'HAZARD_OTHER' ));
ALTER TABLE "route_markers" ADD CONSTRAINT "route_markers_severity_check" CHECK (severity IN ('INFO', 'CAUTION', 'CRITICAL'));
ALTER TABLE "sos_requests" ADD CONSTRAINT "sos_requests_status_check" CHECK (status IN ( 'CREATED', 'PENDING_DELIVERY', 'SENT', 'ACKNOWLEDGED', 'RESPONDER_ASSIGNED', 'RESPONDER_EN_ROUTE', 'RESOLVED' ));
ALTER TABLE "sos_responses" ADD CONSTRAINT "sos_responses_action_check" CHECK (action IN ('ASSIGNED', 'ACKNOWLEDGED', 'EN_ROUTE', 'DECLINED', 'RESOLVED'));
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_category_check" CHECK (category IN ('TEXT', 'VOICE', 'HAZARD', 'REGROUP', 'ROUTE_CHANGE', 'EMERGENCY'));
ALTER TABLE "recorded_rides" ADD CONSTRAINT "recorded_rides_status_check" CHECK (status IN ('RECORDING', 'PAUSED', 'FINISHED', 'SAVED'));

CREATE UNIQUE INDEX "users_email_lower_key" ON "users" (LOWER("email"));
