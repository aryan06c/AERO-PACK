'use client';

import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native-web';
import { useAeroRouter } from '@/navigation';
import { SafeAreaView } from '@/components/SafeAreaView';
import {
  BatteryCharging,
  Compass,
  Crosshair,
  Navigation,
  PhoneCall,
  Radio,
  Shield,
  ShieldAlert,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { haversineKm } from '@/services/locationService';
import { RouteMapCanvas } from '@/components/aeropack/RouteMapCanvas';
import { AppHeader, CompactBottomSheet, SosConfirmModal, StatCard, StatusBadge } from '@/components/aeropack/UiKit';

function formatElapsedTime(startedAt: string | null): string {
  if (!startedAt) return '00:00';
  const mins = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 60000));
  const h = String(Math.floor(mins / 60)).padStart(2, '0');
  const m = String(mins % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export default function ActiveRideMapScreen() {
  const router = useAeroRouter();
  const {
    user,
    activeRide,
    peloton,
    routePackage,
    markers,
    wsConnected,
    isOfflineFallback,
    pendingSyncCount,
    settings,
    localPosition,
    gpsFeedback,
    pendingSos,
    toggleSetting,
    captureDeviceGps,
    stepSimulatedRider,
    triggerSosAction,
    clearPendingSos,
  } = useAeroPack();

  const [focusMode, setFocusMode] = useState<'OVERVIEW' | 'RIDER' | 'LEADER'>('OVERVIEW');
  const [sosConfirmOpen, setSosConfirmOpen] = useState(false);
  const [gpsSheetOpen, setGpsSheetOpen] = useState(false);

  const coordinates = useMemo(() => routePackage?.route?.geometry?.coordinates ?? [], [routePackage]);
  const checkpoints = useMemo(() => routePackage?.checkpoints ?? [], [routePackage]);
  const myServerRider = peloton?.riders.find((r) => r.userId === user?.id);

  const activeCoords = useMemo(() => {
    if (localPosition) {
      return { lat: localPosition.lat, lng: localPosition.lng, accuracyM: localPosition.accuracyM };
    }
    if (myServerRider?.lat !== null && myServerRider?.lat !== undefined && myServerRider?.lng !== null && myServerRider?.lng !== undefined) {
      return { lat: myServerRider.lat, lng: myServerRider.lng, accuracyM: myServerRider.accuracyM ?? 15 };
    }
    if (coordinates.length > 0) {
      return { lat: coordinates[4]?.[1] ?? coordinates[0][1], lng: coordinates[4]?.[0] ?? coordinates[0][0], accuracyM: 25 };
    }
    return null;
  }, [localPosition, myServerRider, coordinates]);

  const totalDistKm = activeRide?.distance_km ?? 160;
  const progressPct = myServerRider?.routeProgressPct ?? 54;
  const coveredKm = ((totalDistKm * progressPct) / 100).toFixed(1);
  const rideTimeStr = formatElapsedTime(activeRide?.started_at ?? null);

  const leaderLoc = peloton?.leaderLocation;
  const distToLeaderLabel = useMemo(() => {
    if (!activeCoords || !leaderLoc) return '--';
    const km = haversineKm(activeCoords.lat, activeCoords.lng, leaderLoc.lat, leaderLoc.lng);
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
  }, [activeCoords, leaderLoc]);

  const nextCpInfo = useMemo(() => {
    if (!activeCoords || checkpoints.length === 0) return { name: 'Next CP', distKm: '--', etaMin: '--' };
    const sorted = checkpoints
      .filter((c) => c.checkpoint_type !== 'START')
      .map((cp) => ({ cp, km: haversineKm(activeCoords.lat, activeCoords.lng, cp.lat, cp.lng) }))
      .sort((a, b) => a.km - b.km);
    const best = sorted[0];
    if (!best) return { name: 'Finish', distKm: '--', etaMin: '--' };
    const etaMin = Math.max(2, Math.round((best.km / 24) * 60));
    return { name: best.cp.name.split(' ')[0], distKm: `${best.km.toFixed(1)} km`, etaMin: `${etaMin}m` };
  }, [activeCoords, checkpoints]);

  const gpsAgeLabel = useMemo(() => {
    if (localPosition) {
      const sec = Math.max(0, Math.round((Date.now() - new Date(localPosition.recordedAt).getTime()) / 1000));
      return localPosition.source === 'SIMULATED' ? `DEMO SIM ${sec}s` : `GPS ${sec}s`;
    }
    if (myServerRider?.locationAgeSeconds !== null && myServerRider?.locationAgeSeconds !== undefined) {
      const s = myServerRider.locationAgeSeconds;
      if (s > 120) return `STALE ${Math.round(s / 60)}m`;
      return `${myServerRider.freshness} ${s}s`;
    }
    return 'UNAVAILABLE';
  }, [localPosition, myServerRider]);

  const sosStatusText =
    pendingSos?.status === 'PENDING_OFFLINE'
      ? 'Pending offline'
      : pendingSos?.status === 'SENDING'
      ? 'Sending'
      : pendingSos?.status === 'ACKNOWLEDGED'
      ? 'Acknowledged'
      : pendingSos?.status === 'RESOLVED'
      ? 'Resolved'
      : null;

  const isLeader = user?.role === 'LEADER' || user?.role === 'ADMIN';

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.container}>
        {/* Header */}
        <AppHeader
          title="AEROPACK"
          subtitle={
            activeRide
              ? `${activeRide.start_location_name.split(' ')[0].toUpperCase()} → ${activeRide.destination_name.split(' ')[0].toUpperCase()} · #${activeRide.ride_code}`
              : 'NO ACTIVE RIDE'
          }
          connected={!isOfflineFallback && wsConnected}
          roleLabel={isLeader ? 'LEADER' : 'RIDER'}
          rightAction={
            <View style={styles.headerIcons}>
              <Pressable
                onPress={() => router.push(isLeader ? '/leader' : '/lobby')}
                style={styles.iconBtn}
                accessibilityLabel={isLeader ? 'Open Leader Control Panel' : 'Open Pre-Ride Lobby'}
              >
                {isLeader ? (
                  <Shield size={18} color={AeroColors.orange} />
                ) : (
                  <Radio size={18} color={AeroColors.orangeBright} />
                )}
              </Pressable>
            </View>
          }
        />

        {/* Two Prominent Ride Stat Cards */}
        <View style={styles.statsRow}>
          <StatCard label="Distance Covered" value={coveredKm} unit="km" accent={AeroColors.orange} />
          <StatCard label="Ride Time" value={rideTimeStr} unit="hrs" accent={AeroColors.textPrimary} />
        </View>

        {/* Dominant Central Map Area */}
        <View style={styles.mapWrap}>
          <RouteMapCanvas
            coordinates={coordinates}
            checkpoints={checkpoints}
            markers={markers}
            riders={peloton?.riders ?? []}
            currentUserId={user?.id ?? ''}
            currentCoords={activeCoords}
            focusMode={focusMode}
          />

          {/* Compact Floating Map Controls */}
          <View style={styles.mapFloatingBar}>
            <Pressable
              onPress={() => setFocusMode('OVERVIEW')}
              style={[styles.mapChip, focusMode === 'OVERVIEW' && styles.mapChipActive]}
            >
              <Compass size={13} color={focusMode === 'OVERVIEW' ? '#080A0B' : AeroColors.textPrimary} />
              <Text style={[styles.mapChipText, focusMode === 'OVERVIEW' && styles.mapChipTextActive]}>Route</Text>
            </Pressable>
            <Pressable
              onPress={() => setFocusMode('RIDER')}
              style={[styles.mapChip, focusMode === 'RIDER' && styles.mapChipActive]}
            >
              <Crosshair size={13} color={focusMode === 'RIDER' ? '#080A0B' : AeroColors.textPrimary} />
              <Text style={[styles.mapChipText, focusMode === 'RIDER' && styles.mapChipTextActive]}>Me</Text>
            </Pressable>
            <Pressable
              onPress={() => setFocusMode('LEADER')}
              style={[styles.mapChip, focusMode === 'LEADER' && styles.mapChipActive]}
            >
              <Users size={13} color={focusMode === 'LEADER' ? '#080A0B' : AeroColors.textPrimary} />
              <Text style={[styles.mapChipText, focusMode === 'LEADER' && styles.mapChipTextActive]}>Leader</Text>
            </Pressable>
            <Pressable onPress={() => setGpsSheetOpen(true)} style={styles.mapChip}>
              <Navigation size={13} color={AeroColors.orangeBright} />
              <Text style={[styles.mapChipText, { color: AeroColors.orangeBright }]}>GPS</Text>
            </Pressable>
          </View>
        </View>

        {/* Map Info Strip (Distance to Leader, Next CP + ETA, Last GPS Update) */}
        <View style={styles.infoStrip}>
          <View style={styles.infoCell}>
            <Text style={styles.infoLabel}>TO LEADER</Text>
            <Text style={styles.infoVal} numberOfLines={1}>{distToLeaderLabel}</Text>
          </View>
          <View style={styles.infoDivider} />
          <View style={styles.infoCell}>
            <Text style={styles.infoLabel}>NEXT: {nextCpInfo.name.toUpperCase()}</Text>
            <Text style={[styles.infoVal, { color: AeroColors.orangeBright }]} numberOfLines={1}>
              {nextCpInfo.distKm} · {nextCpInfo.etaMin}
            </Text>
          </View>
          <View style={styles.infoDivider} />
          <View style={styles.infoCell}>
            <Text style={styles.infoLabel}>GPS FIX{pendingSyncCount > 0 ? ` · ${pendingSyncCount}Q` : ''}</Text>
            <Text
              style={[
                styles.infoVal,
                { color: gpsAgeLabel.includes('STALE') || gpsAgeLabel === 'UNAVAILABLE' ? AeroColors.warning : AeroColors.success },
              ]}
              numberOfLines={1}
            >
              {gpsAgeLabel}
            </Text>
          </View>
        </View>

        {/* Active SOS Banner OR Quick Toggles + SOS Action */}
        {pendingSos ? (
          <View style={styles.sosActiveStrip}>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.sosStatusRow}>
                <ShieldAlert size={15} color={AeroColors.danger} />
                <Text style={styles.sosBannerTitle}>SOS · {sosStatusText?.toUpperCase()}</Text>
              </View>
              <Text style={styles.sosBannerSub} numberOfLines={1}>
                {pendingSos.responderLabel || pendingSos.error || 'Transmitting coordinates to Ride Leader...'}
              </Text>
            </View>
            {user?.emergencyContactPhone ? (
              <Pressable onPress={() => Linking.openURL(`tel:${user.emergencyContactPhone}`)} style={styles.callIconBtn}>
                <PhoneCall size={16} color={AeroColors.textPrimary} />
              </Pressable>
            ) : null}
            <Pressable onPress={clearPendingSos} style={styles.dismissBtn}>
              <Text style={styles.dismissText}>Hide</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.controlsRow}>
            <Pressable
              onPress={() => toggleSetting('voiceGuidance')}
              style={[styles.toggleBtn, settings.voiceGuidance && styles.toggleBtnOn]}
            >
              {settings.voiceGuidance ? (
                <Volume2 size={17} color={AeroColors.orangeBright} />
              ) : (
                <VolumeX size={17} color={AeroColors.textMuted} />
              )}
              <Text style={[styles.toggleText, settings.voiceGuidance && { color: AeroColors.textPrimary }]}>
                Voice {settings.voiceGuidance ? 'ON' : 'OFF'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => toggleSetting('batterySaver')}
              style={[styles.toggleBtn, settings.batterySaver && styles.toggleBtnOn]}
            >
              <BatteryCharging size={17} color={settings.batterySaver ? AeroColors.orangeBright : AeroColors.textMuted} />
              <Text style={[styles.toggleText, settings.batterySaver && { color: AeroColors.textPrimary }]}>
                Saver {settings.batterySaver ? 'ON' : 'OFF'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setSosConfirmOpen(true)}
              style={({ pressed }) => [styles.sosBtn, pressed && { opacity: 0.85 }]}
              accessibilityLabel="Emergency SOS"
            >
              <ShieldAlert size={18} color="#FFFFFF" />
              <Text style={styles.sosBtnText}>SOS</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* SOS Confirmation Modal (prevents accidental triggers) */}
      <SosConfirmModal
        visible={sosConfirmOpen}
        onCancel={() => setSosConfirmOpen(false)}
        onConfirm={() => {
          setSosConfirmOpen(false);
          const fallback = {
            lat: activeCoords?.lat ?? activeRide?.start_lat ?? 18.7546,
            lng: activeCoords?.lng ?? activeRide?.start_lng ?? 73.4062,
            accuracyM: activeCoords?.accuracyM ?? 20,
          };
          triggerSosAction(fallback, 'EMERGENCY_ASSISTANCE');
        }}
      />

      {/* Compact GPS & Simulation Bottom Sheet */}
      <CompactBottomSheet visible={gpsSheetOpen} title="GPS & Position Source" onClose={() => setGpsSheetOpen(false)}>
        <View style={{ gap: 10 }}>
          <View style={styles.sheetRowBetween}>
            <Text style={styles.sheetSub}>Current Source</Text>
            <StatusBadge
              label={localPosition?.source === 'SIMULATED' ? 'DEMO SIMULATED' : localPosition?.source === 'GPS' ? 'DEVICE GPS' : 'SERVER SNAPSHOT'}
              tone={localPosition?.source === 'SIMULATED' ? 'amber' : 'orange'}
            />
          </View>
          {gpsFeedback ? <Text style={styles.sheetFeedback}>{gpsFeedback}</Text> : null}
          <Pressable
            onPress={() => {
              captureDeviceGps();
              setGpsSheetOpen(false);
            }}
            style={styles.sheetPrimaryBtn}
          >
            <Text style={styles.sheetPrimaryText}>Capture Real Device GPS Fix</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              stepSimulatedRider();
              setGpsSheetOpen(false);
            }}
            style={styles.sheetSecondaryBtn}
          >
            <Text style={styles.sheetSecondaryText}>Demo Mode: Step Rider Along Route</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setGpsSheetOpen(false);
              router.push('/lobby');
            }}
            style={styles.sheetSecondaryBtn}
          >
            <Text style={styles.sheetSecondaryText}>Open Pre-Ride Lobby</Text>
          </Pressable>
        </View>
      </CompactBottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: AeroColors.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  headerIcons: {
    flexDirection: 'row',
    gap: 6,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  mapWrap: {
    flex: 1,
    minHeight: 190,
    position: 'relative',
  },
  mapFloatingBar: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    gap: 6,
  },
  mapChip: {
    flex: 1,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: AeroRadius.pill,
    backgroundColor: 'rgba(17, 21, 24, 0.9)',
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  mapChipActive: {
    backgroundColor: AeroColors.orange,
    borderColor: AeroColors.orange,
  },
  mapChipText: {
    color: AeroColors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
  },
  mapChipTextActive: {
    color: '#080A0B',
  },
  infoStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  infoCell: {
    flex: 1,
    gap: 2,
    alignItems: 'center',
  },
  infoDivider: {
    width: 1,
    height: 24,
    backgroundColor: AeroColors.divider,
  },
  infoLabel: {
    color: AeroColors.textMuted,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  infoVal: {
    color: AeroColors.textPrimary,
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  toggleBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: AeroRadius.md,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  toggleBtnOn: {
    borderColor: AeroColors.orangeBorder,
    backgroundColor: AeroColors.orangeMuted,
  },
  toggleText: {
    color: AeroColors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  sosBtn: {
    minWidth: 104,
    minHeight: 48,
    borderRadius: AeroRadius.md,
    backgroundColor: AeroColors.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  sosBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  sosActiveStrip: {
    minHeight: 54,
    backgroundColor: '#210C0E',
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.danger,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sosStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sosBannerTitle: {
    color: AeroColors.danger,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  sosBannerSub: {
    color: AeroColors.textPrimary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  callIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: AeroColors.elevatedCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissBtn: {
    paddingHorizontal: 10,
    height: 36,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.elevatedCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    color: AeroColors.textPrimary,
    fontSize: 11.5,
    fontWeight: '800',
  },
  sheetRowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sheetSub: { color: AeroColors.textSecondary, fontSize: 13, fontWeight: '700' },
  sheetFeedback: { color: AeroColors.orangeLight, fontSize: 12, fontWeight: '600' },
  sheetPrimaryBtn: {
    minHeight: 46,
    borderRadius: AeroRadius.md,
    backgroundColor: AeroColors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetPrimaryText: { color: '#080A0B', fontSize: 14, fontWeight: '900' },
  sheetSecondaryBtn: {
    minHeight: 44,
    borderRadius: AeroRadius.md,
    backgroundColor: AeroColors.elevatedCard,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetSecondaryText: { color: AeroColors.textPrimary, fontSize: 13, fontWeight: '800' },
});
