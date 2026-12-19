'use client';

import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native-web';
import { useAeroRouter } from '@/navigation';
import { SafeAreaView } from '@/components/SafeAreaView';
import {
  AlertTriangle,
  History,
  Pause,
  Play,
  RotateCcw,
  Satellite,
  Square,
  Trash2,
} from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { useRideRecording } from '@/context/RideRecordingContext';
import { formatDurationHms } from '@/services/DistanceCalculationService';
import { RecordedRouteMap } from '@/components/aeropack/RecordedRouteMap';
import { AppHeader, OrangeButton, SecondaryButton, StatusBadge } from '@/components/aeropack/UiKit';

export default function RecordRideScreen() {
  const router = useAeroRouter();
  const { activeRide, routePackage } = useAeroPack();
  const {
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
    isTransitioning,
    startRecording,
    pauseRecording,
    resumeRecording,
    finishRecording,
    discardRecording,
    recoverPendingRide,
    dismissRecoveryPrompt,
    resetToReady,
  } = useRideRecording();

  const [followMode, setFollowMode] = useState<'FOLLOW' | 'OVERVIEW'>('FOLLOW');
  const [discardModalOpen, setDiscardModalOpen] = useState(false);

  const plannedCoords = useMemo(
    () => (activeRide?.status === 'ACTIVE' ? routePackage?.route?.geometry?.coordinates : undefined),
    [activeRide?.status, routePackage]
  );

  const statusTone =
    state === 'RECORDING'
      ? 'orange'
      : state === 'PAUSED'
      ? 'amber'
      : state === 'FINISHED'
      ? 'green'
      : 'neutral';

  const gpsColor =
    gpsErrorCode === 'GPS_DISABLED' || gpsErrorCode === 'PERMISSION_DENIED'
      ? AeroColors.danger
      : gpsErrorCode === 'SIGNAL_LOST' || (gpsAccuracyM !== null && gpsAccuracyM > 45)
      ? AeroColors.warning
      : gpsAccuracyM !== null
      ? AeroColors.success
      : AeroColors.textSecondary;

  const handleFinish = async () => {
    if (isTransitioning) return;
    const finishedId = await finishRecording();
    if (finishedId) {
      router.replace({ pathname: '/ride-summary', params: { rideId: finishedId } });
    }
  };

  const handleDiscardConfirm = async () => {
    setDiscardModalOpen(false);
    await discardRecording();
  };

  const subtitle = activeRide && activeRide.status === 'ACTIVE'
    ? `GROUP #${activeRide.ride_code} · PERSONAL TRACK`
    : 'SOLO ACTIVITY RECORDING';

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <AppHeader
          title="RECORD RIDE"
          subtitle={subtitle}
          onBack={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/');
            }
          }}
          rightAction={
            <View style={styles.headerRightRow}>
              <StatusBadge label={state} tone={statusTone} />
              <Pressable
                onPress={() => router.push('/ride-history')}
                style={styles.iconBtn}
                accessibilityLabel="Open Ride History"
              >
                <History size={17} color={AeroColors.orangeBright} />
              </Pressable>
            </View>
          }
        />

        {/* Crash / Restart Recovery Prompt */}
        {recoverableRide && state === 'READY' ? (
          <View style={styles.recoveryBanner}>
            <View style={styles.recoveryTextCol}>
              <View style={styles.bannerTitleRow}>
                <RotateCcw size={14} color={AeroColors.warning} />
                <Text style={styles.recoveryTitle}>Unfinished Ride Found</Text>
              </View>
              <Text style={styles.recoverySub} numberOfLines={1}>
                {(recoverableRide.ride.totalDistanceMeters / 1000).toFixed(2)} km ·{' '}
                {formatDurationHms(recoverableRide.ride.activeDuration)} · {recoverableRide.points.length} GPS pts
              </Text>
            </View>
            <Pressable onPress={recoverPendingRide} style={styles.recoveryBtn}>
              <Text style={styles.recoveryBtnText}>Resume</Text>
            </Pressable>
            <Pressable onPress={dismissRecoveryPrompt} style={styles.recoveryDismissBtn}>
              <Trash2 size={15} color={AeroColors.danger} />
            </Pressable>
          </View>
        ) : null}

        {/* GPS / Permission / Signal Warning */}
        {gpsWarning ? (
          <View
            style={[
              styles.warningBanner,
              (gpsErrorCode === 'GPS_DISABLED' || gpsErrorCode === 'PERMISSION_DENIED') &&
                styles.errorBanner,
            ]}
          >
            <AlertTriangle
              size={14}
              color={
                gpsErrorCode === 'GPS_DISABLED' || gpsErrorCode === 'PERMISSION_DENIED'
                  ? AeroColors.danger
                  : AeroColors.warning
              }
            />
            <Text style={styles.warningText} numberOfLines={2}>
              {gpsWarning}
            </Text>
          </View>
        ) : platformWarning ? (
          <View style={styles.infoBanner}>
            <AlertTriangle size={13} color={AeroColors.textSecondary} />
            <Text style={styles.infoBannerText} numberOfLines={2}>
              {platformWarning}
            </Text>
          </View>
        ) : null}

        {/* Hero Distance & Metrics Card */}
        <View style={styles.metricsCard}>
          <View style={styles.distanceHeaderRow}>
            <Text style={styles.heroLabel}>TOTAL DISTANCE</Text>
            <View style={styles.gpsStatusPill}>
              <Satellite size={12} color={gpsColor} />
              <Text style={[styles.gpsStatusText, { color: gpsColor }]} numberOfLines={1}>
                {gpsStatusLabel}
              </Text>
            </View>
          </View>

          <View style={styles.heroValueRow}>
            <Text style={styles.heroDistance}>{totalDistanceKm.toFixed(2)}</Text>
            <Text style={styles.heroUnit}>km</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.subStatsRow}>
            <View style={styles.subStatCell}>
              <Text style={styles.subStatLabel}>DURATION</Text>
              <Text style={styles.subStatVal}>{formatDurationHms(elapsedSeconds)}</Text>
            </View>
            <View style={styles.vertDivider} />
            <View style={styles.subStatCell}>
              <Text style={styles.subStatLabel}>AVG SPEED</Text>
              <Text style={styles.subStatVal}>{averageSpeedKmh.toFixed(1)} km/h</Text>
            </View>
            <View style={styles.vertDivider} />
            <View style={styles.subStatCell}>
              <Text style={styles.subStatLabel}>CURRENT</Text>
              <Text style={[styles.subStatVal, state === 'RECORDING' && { color: AeroColors.orangeBright }]}>
                {currentSpeedKmh.toFixed(1)} km/h
              </Text>
            </View>
          </View>
        </View>

        {/* Live Recorded Route Map */}
        <View style={styles.mapSection}>
          <RecordedRouteMap
            points={points}
            currentPosition={currentPosition}
            plannedCoordinates={plannedCoords}
            followMode={followMode}
            onToggleFollowMode={setFollowMode}
            isFinished={state === 'FINISHED'}
            statusBadgeLabel={
              state === 'RECORDING'
                ? `LIVE · ${points.length} PTS${backgroundSupported ? ' · BG ON' : ''}`
                : state === 'PAUSED'
                ? `PAUSED · ${points.length} PTS`
                : activeRecording
                ? `${points.length} PTS`
                : 'GPS READY'
            }
          />
        </View>

        {/* Group Ride Independence Hint */}
        {activeRide && activeRide.status === 'ACTIVE' ? (
          <Text style={styles.groupNote}>
            Group ride #{activeRide.ride_code} stays active independently when you pause or finish.
          </Text>
        ) : null}

        {/* State-Driven Recording Controls */}
        <View style={styles.controlsArea}>
          {state === 'READY' ? (
            <OrangeButton
              title={isTransitioning ? 'Checking GPS…' : 'Start Ride'}
              disabled={isTransitioning}
              icon={<Play size={18} color="#080A0B" fill="#080A0B" />}
              onPress={startRecording}
            />
          ) : null}

          {state === 'RECORDING' ? (
            <View style={styles.dualBtnRow}>
              <View style={{ flex: 1 }}>
                <SecondaryButton
                  title="Pause"
                  disabled={isTransitioning}
                  icon={<Pause size={17} color={AeroColors.warning} />}
                  onPress={pauseRecording}
                />
              </View>
              <View style={{ flex: 1 }}>
                <OrangeButton
                  title={isTransitioning ? 'Saving…' : 'Finish'}
                  disabled={isTransitioning}
                  icon={<Square size={15} color="#080A0B" fill="#080A0B" />}
                  onPress={handleFinish}
                />
              </View>
            </View>
          ) : null}

          {state === 'PAUSED' ? (
            <View style={{ gap: 8 }}>
              <View style={styles.dualBtnRow}>
                <View style={{ flex: 1 }}>
                  <OrangeButton
                    title={isTransitioning ? 'Resuming…' : 'Resume'}
                    disabled={isTransitioning}
                    icon={<Play size={17} color="#080A0B" fill="#080A0B" />}
                    onPress={resumeRecording}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <SecondaryButton
                    title="Finish"
                    disabled={isTransitioning}
                    icon={<Square size={15} color={AeroColors.textPrimary} fill={AeroColors.textPrimary} />}
                    onPress={handleFinish}
                  />
                </View>
              </View>
              <Pressable
                onPress={() => setDiscardModalOpen(true)}
                disabled={isTransitioning}
                style={styles.discardLink}
              >
                <Trash2 size={14} color={AeroColors.danger} />
                <Text style={styles.discardLinkText}>Discard Unfinished Ride</Text>
              </Pressable>
            </View>
          ) : null}

          {state === 'FINISHED' ? (
            <View style={styles.dualBtnRow}>
              {lastFinishedRideId ? (
                <View style={{ flex: 1 }}>
                  <OrangeButton
                    title="View Summary"
                    onPress={() =>
                      router.push({ pathname: '/ride-summary', params: { rideId: lastFinishedRideId } })
                    }
                  />
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <SecondaryButton title="New Ride" onPress={resetToReady} />
              </View>
            </View>
          ) : null}
        </View>
      </View>

      {/* Discard Confirmation Modal */}
      <Modal
        visible={discardModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDiscardModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconWrap}>
              <Trash2 size={24} color={AeroColors.danger} />
            </View>
            <Text style={styles.modalTitle}>Discard This Ride?</Text>
            <Text style={styles.modalBody}>
              Your recorded distance ({totalDistanceKm.toFixed(2)} km) and {points.length} GPS points will be permanently deleted. Your active group ride will not be affected.
            </Text>
            <View style={styles.dualBtnRow}>
              <View style={{ flex: 1 }}>
                <SecondaryButton title="Keep Ride" onPress={() => setDiscardModalOpen(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <SecondaryButton title="Discard" danger onPress={handleDiscardConfirm} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 12,
    gap: 8,
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recoveryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: AeroColors.warningMuted,
    borderWidth: 1,
    borderColor: 'rgba(255, 194, 71, 0.45)',
    borderRadius: AeroRadius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  recoveryTextCol: { flex: 1, gap: 2 },
  bannerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  recoveryTitle: { color: AeroColors.warning, fontSize: 12, fontWeight: '900' },
  recoverySub: { color: AeroColors.textPrimary, fontSize: 11, fontWeight: '600' },
  recoveryBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.warning,
  },
  recoveryBtnText: { color: '#080A0B', fontSize: 11.5, fontWeight: '900' },
  recoveryDismissBtn: {
    width: 34,
    height: 34,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.dangerMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: AeroColors.warningMuted,
    borderWidth: 1,
    borderColor: 'rgba(255, 194, 71, 0.4)',
    borderRadius: AeroRadius.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  errorBanner: {
    backgroundColor: AeroColors.dangerMuted,
    borderColor: 'rgba(255, 69, 69, 0.45)',
  },
  warningText: {
    flex: 1,
    color: AeroColors.textPrimary,
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 15,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    borderRadius: AeroRadius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  infoBannerText: {
    flex: 1,
    color: AeroColors.textSecondary,
    fontSize: 10.5,
    fontWeight: '600',
    lineHeight: 14,
  },
  metricsCard: {
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.lg,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  distanceHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  heroLabel: {
    color: AeroColors.textMuted,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1,
  },
  gpsStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    borderRadius: AeroRadius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: '62%',
  },
  gpsStatusText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  heroValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  heroDistance: {
    color: AeroColors.orange,
    fontSize: 46,
    fontWeight: '900',
    lineHeight: 50,
    fontVariant: ['tabular-nums'],
  },
  heroUnit: {
    color: AeroColors.textSecondary,
    fontSize: 18,
    fontWeight: '800',
  },
  divider: {
    height: 1,
    backgroundColor: AeroColors.divider,
    marginVertical: 2,
  },
  subStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  subStatCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  vertDivider: {
    width: 1,
    height: 28,
    backgroundColor: AeroColors.divider,
  },
  subStatLabel: {
    color: AeroColors.textMuted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  subStatVal: {
    color: AeroColors.textPrimary,
    fontSize: 13.5,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  mapSection: {
    flex: 1,
    minHeight: 180,
  },
  groupNote: {
    color: AeroColors.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  controlsArea: {
    gap: 6,
  },
  dualBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  discardLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  discardLinkText: {
    color: AeroColors.danger,
    fontSize: 12,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.xl,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    padding: 20,
    gap: 12,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
  },
  modalIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: AeroColors.dangerMuted,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  modalTitle: {
    color: AeroColors.textPrimary,
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  modalBody: {
    color: AeroColors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
});
