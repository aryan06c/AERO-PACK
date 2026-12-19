'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native-web';
import { useAeroRouter, useQueryParams } from '@/navigation';
import { SafeAreaView } from '@/components/SafeAreaView';
import {
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Map as MapIcon,
  Mountain,
  Share2,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { useRideRecording } from '@/context/RideRecordingContext';
import { formatDurationHms, type RecordedRoutePoint } from '@/services/DistanceCalculationService';
import { RideHistoryService } from '@/services/RideHistoryService';
import type { RecordedRideRecord } from '@/services/RidePersistenceService';
import { RideSummaryService } from '@/services/RideSummaryService';
import { RecordedRouteMap } from '@/components/aeropack/RecordedRouteMap';
import {
  AeroCard,
  AppHeader,
  OrangeButton,
  SecondaryButton,
  StatusBadge,
} from '@/components/aeropack/UiKit';

export default function RideSummaryScreen() {
  const router = useAeroRouter();
  const params = useQueryParams<{ rideId?: string }>();
  const { token } = useAeroPack();
  const { lastFinishedRideId, saveRideLocallyAndSync, resetToReady } = useRideRecording();

  const rideId = params.rideId || lastFinishedRideId || '';

  const [loading, setLoading] = useState(true);
  const [ride, setRide] = useState<RecordedRideRecord | null>(null);
  const [points, setPoints] = useState<RecordedRoutePoint[]>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const loadRide = useCallback(async () => {
    if (!rideId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await RideHistoryService.getRideDetail(rideId);
      if (data) {
        setRide(data.ride);
        setPoints(data.points);
      } else {
        setRide(null);
        setPoints([]);
      }
    } finally {
      setLoading(false);
    }
  }, [rideId]);

  useEffect(() => {
    loadRide();
  }, [loadRide]);

  const summary = useMemo(
    () => (ride ? RideSummaryService.buildSummary(ride, points) : null),
    [ride, points]
  );

  const handleSaveRide = async () => {
    if (!ride || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await saveRideLocallyAndSync(ride.id);
      setFeedback({ ok: res.ok, text: res.message });
      await loadRide();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!ride) return;
    setDeleteModalOpen(false);
    await RideHistoryService.deleteRecordedRide(ride.id, token);
    if (lastFinishedRideId === ride.id) {
      resetToReady();
    }
    router.replace('/ride-history');
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.centerWrap}>
          <ActivityIndicator color={AeroColors.orange} size="large" />
          <Text style={styles.muted}>Loading ride summary…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!ride || !summary) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.container}>
          <AppHeader title="RIDE SUMMARY" onBack={() => router.back()} />
          <AeroCard style={{ alignItems: 'center', gap: 12, paddingVertical: 24 }}>
            <Text style={styles.emptyTitle}>Ride Not Found</Text>
            <Text style={styles.muted}>
              This recorded ride may have been deleted or does not exist on this device.
            </Text>
            <OrangeButton title="View Ride History" onPress={() => router.replace('/ride-history')} />
          </AeroCard>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <AppHeader
          title="RIDE SUMMARY"
          subtitle={summary.title}
          onBack={() => router.back()}
          rightAction={
            <StatusBadge
              label={ride.syncStatus === 'SYNCED' ? 'SYNCED' : 'LOCAL'}
              tone={ride.syncStatus === 'SYNCED' ? 'green' : 'amber'}
            />
          }
        />

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Completion Hero Card */}
          <View style={styles.heroCard}>
            <View style={styles.completedRow}>
              <CheckCircle2 size={16} color={AeroColors.success} />
              <Text style={styles.completedText}>YOUR RIDE COMPLETED!</Text>
            </View>
            <Text style={styles.heroDistance}>{summary.totalDistanceKm.toFixed(2)} KM</Text>
            <Text style={styles.heroDate}>
              {new Date(summary.startTime).toLocaleDateString(undefined, {
                weekday: 'short',
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
            </Text>
          </View>

          {/* Route Map Card */}
          <Pressable onPress={() => setRouteModalOpen(true)} style={styles.mapCard}>
            <RecordedRouteMap
              points={points}
              hideEndpoints={ride.hideEndpoints}
              isFinished
              height={190}
              statusBadgeLabel={`${summary.pointCount} GPS POINTS`}
            />
            <View style={styles.mapFooter}>
              <View style={styles.rowGap}>
                <Shield size={13} color={AeroColors.textSecondary} />
                <Text style={styles.mapFooterText}>
                  {ride.hideEndpoints
                    ? 'Start & finish locations hidden for privacy'
                    : 'Start & finish locations visible'}
                </Text>
              </View>
              <Text style={styles.viewRouteLink}>Expand</Text>
            </View>
          </Pressable>

          {/* Stats Grid */}
          <View style={styles.statsGrid}>
            <MetricBox label="DURATION" value={formatDurationHms(summary.activeDurationSec)} />
            <MetricBox label="AVG SPEED" value={`${summary.averageSpeedKmh.toFixed(1)} km/h`} accent={AeroColors.orangeBright} />
            <MetricBox
              label="MAX SPEED"
              value={summary.maximumSpeedKmh !== null ? `${summary.maximumSpeedKmh.toFixed(1)} km/h` : 'Unavailable'}
            />
            <MetricBox
              label="ELEVATION GAIN"
              value={summary.elevationGainM !== null ? `${summary.elevationGainM} m` : 'Unavailable'}
              icon={<Mountain size={12} color={AeroColors.textMuted} />}
            />
          </View>

          {/* Times & Endpoints */}
          <AeroCard>
            <View style={styles.infoRow}>
              <View style={styles.rowGap}>
                <Clock size={14} color={AeroColors.textMuted} />
                <Text style={styles.infoLabel}>Start Time</Text>
              </View>
              <Text style={styles.infoValue}>{new Date(summary.startTime).toLocaleTimeString()}</Text>
            </View>
            <View style={styles.rowDivider} />
            <View style={styles.infoRow}>
              <View style={styles.rowGap}>
                <Clock size={14} color={AeroColors.textMuted} />
                <Text style={styles.infoLabel}>Finish Time</Text>
              </View>
              <Text style={styles.infoValue}>{new Date(summary.finishTime).toLocaleTimeString()}</Text>
            </View>
            <View style={styles.rowDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Start Location</Text>
              <Text style={styles.infoValueMuted} numberOfLines={1}>
                {summary.startCoordLabel}
              </Text>
            </View>
            <View style={styles.rowDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Finish Location</Text>
              <Text style={styles.infoValueMuted} numberOfLines={1}>
                {summary.finishCoordLabel}
              </Text>
            </View>
          </AeroCard>

          {ride.groupRideId ? (
            <Text style={styles.groupNote}>
              Recorded during a group ride. Group ride tracking remained independent and was not ended.
            </Text>
          ) : null}

          {feedback ? (
            <View
              style={[
                styles.feedbackBanner,
                { borderColor: feedback.ok ? AeroColors.success : AeroColors.danger },
              ]}
            >
              <Text
                style={[
                  styles.feedbackText,
                  { color: feedback.ok ? AeroColors.success : AeroColors.danger },
                ]}
              >
                {feedback.text}
              </Text>
            </View>
          ) : null}

          {/* Primary Actions */}
          <View style={styles.actionsCol}>
            <OrangeButton
              title={saving ? 'Saving…' : ride.syncStatus === 'SYNCED' ? 'Saved & Synced' : 'Save Ride'}
              disabled={saving}
              icon={<BookmarkCheck size={17} color="#080A0B" />}
              onPress={handleSaveRide}
            />
            <View style={styles.dualRow}>
              <View style={{ flex: 1 }}>
                <SecondaryButton
                  title="Share Ride"
                  icon={<Share2 size={16} color={AeroColors.orangeBright} />}
                  onPress={() => router.push({ pathname: '/share-ride', params: { rideId: ride.id } })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <SecondaryButton
                  title="View Route"
                  icon={<MapIcon size={16} color={AeroColors.textPrimary} />}
                  onPress={() => setRouteModalOpen(true)}
                />
              </View>
            </View>
            <SecondaryButton
              title="Delete Ride"
              danger
              icon={<Trash2 size={16} color={AeroColors.danger} />}
              onPress={() => setDeleteModalOpen(true)}
            />
          </View>
        </ScrollView>
      </View>

      {/* Full Route Modal */}
      <Modal
        visible={routeModalOpen}
        transparent={false}
        animationType="slide"
        onRequestClose={() => setRouteModalOpen(false)}
      >
        <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
          <View style={styles.container}>
            <AppHeader
              title="RECORDED ROUTE"
              subtitle={`${summary.totalDistanceKm.toFixed(2)} km · ${summary.pointCount} GPS pts`}
              rightAction={
                <Pressable onPress={() => setRouteModalOpen(false)} style={styles.closeIconBtn}>
                  <X size={20} color={AeroColors.textPrimary} />
                </Pressable>
              }
            />
            <View style={{ flex: 1 }}>
              <RecordedRouteMap
                points={points}
                hideEndpoints={ride.hideEndpoints}
                isFinished
                statusBadgeLabel={ride.hideEndpoints ? 'PRIVACY MASK ON' : 'FULL TRACE'}
              />
            </View>
            <SecondaryButton title="Close Route View" onPress={() => setRouteModalOpen(false)} />
          </View>
        </SafeAreaView>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete Recorded Ride?</Text>
            <Text style={styles.modalBody}>
              This permanently removes &quot;{summary.title}&quot; ({summary.totalDistanceKm.toFixed(2)} km) from your local ride history and synced account.
            </Text>
            <View style={styles.dualRow}>
              <View style={{ flex: 1 }}>
                <SecondaryButton title="Cancel" onPress={() => setDeleteModalOpen(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <SecondaryButton title="Delete" danger onPress={handleDeleteConfirm} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function MetricBox({
  label,
  value,
  accent,
  icon,
}: {
  label: string;
  value: string;
  accent?: string;
  icon?: React.ReactNode;
}) {
  return (
    <View style={styles.metricBox}>
      <View style={styles.rowGap}>
        {icon}
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
      <Text style={[styles.metricValue, accent ? { color: accent } : null]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 12, gap: 10 },
  centerWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  scrollContent: { gap: 10, paddingBottom: 24 },
  muted: { color: AeroColors.textSecondary, fontSize: 13, textAlign: 'center' },
  emptyTitle: { color: AeroColors.textPrimary, fontSize: 17, fontWeight: '900' },
  heroCard: {
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.lg,
    borderWidth: 1,
    borderColor: AeroColors.orangeBorder,
    padding: 16,
    alignItems: 'center',
    gap: 4,
  },
  completedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  completedText: {
    color: AeroColors.success,
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 1,
  },
  heroDistance: {
    color: AeroColors.orange,
    fontSize: 44,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  heroDate: { color: AeroColors.textSecondary, fontSize: 12, fontWeight: '700' },
  mapCard: { gap: 6 },
  mapFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  mapFooterText: { color: AeroColors.textSecondary, fontSize: 11, fontWeight: '600' },
  viewRouteLink: { color: AeroColors.orangeBright, fontSize: 11.5, fontWeight: '800' },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricBox: {
    width: '48.7%',
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    padding: 12,
    gap: 4,
  },
  metricLabel: {
    color: AeroColors.textMuted,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  metricValue: {
    color: AeroColors.textPrimary,
    fontSize: 17,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 2,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rowDivider: { height: 1, backgroundColor: AeroColors.divider, marginVertical: 4 },
  infoLabel: { color: AeroColors.textSecondary, fontSize: 12.5, fontWeight: '700' },
  infoValue: {
    color: AeroColors.textPrimary,
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  infoValueMuted: {
    color: AeroColors.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    maxWidth: '58%',
    textAlign: 'right',
  },
  groupNote: {
    color: AeroColors.textMuted,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
  },
  feedbackBanner: {
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderRadius: AeroRadius.md,
    padding: 10,
  },
  feedbackText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  actionsCol: { gap: 8 },
  dualRow: { flexDirection: 'row', gap: 10 },
  closeIconBtn: {
    width: 38,
    height: 38,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    alignItems: 'center',
    justifyContent: 'center',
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
