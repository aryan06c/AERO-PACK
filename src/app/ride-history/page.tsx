'use client';

import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native-web';
import { useAeroRouter } from '@/navigation';
import { SafeAreaView } from '@/components/SafeAreaView';
import { ChevronRight, CloudUpload, Play, Route } from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { formatDurationHms, type RecordedRoutePoint } from '@/services/DistanceCalculationService';
import { RideHistoryService } from '@/services/RideHistoryService';
import type { RecordedRideRecord } from '@/services/RidePersistenceService';
import { RecordedRouteMap } from '@/components/aeropack/RecordedRouteMap';
import {
  AeroCard,
  AppHeader,
  OrangeButton,
  SecondaryButton,
  StatusBadge,
} from '@/components/aeropack/UiKit';

export default function RideHistoryScreen() {
  const router = useAeroRouter();
  const { user, token } = useAeroPack();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [items, setItems] = useState<Array<{ ride: RecordedRideRecord; points: RecordedRoutePoint[] }>>([]);

  const loadHistory = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    try {
      const list = await RideHistoryService.getLocalHistory(user.id);
      setItems(list);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  React.useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const pendingCount = items.filter((i) => i.ride.syncStatus === 'PENDING').length;
  const totalKm = items.reduce((sum, i) => sum + i.ride.totalDistanceMeters / 1000, 0);
  const totalSec = items.reduce((sum, i) => sum + i.ride.activeDuration, 0);

  const handleSyncPending = async () => {
    if (!token || !user?.id || syncing) return;
    setSyncing(true);
    setSyncNotice(null);
    try {
      const count = await RideHistoryService.syncPendingRides(token, user.id);
      setSyncNotice(
        count > 0 ? `Synced ${count} ride(s) to AeroPack.` : 'Could not sync right now. Will retry when online.'
      );
      await loadHistory();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <AppHeader
          title="RIDE HISTORY"
          subtitle={`${items.length} Recorded Activit${items.length === 1 ? 'y' : 'ies'}`}
          onBack={() => router.back()}
        />

        {/* Aggregate Stats Bar */}
        <View style={styles.summaryStrip}>
          <View style={styles.summaryCell}>
            <Text style={styles.summaryVal}>{items.length}</Text>
            <Text style={styles.summaryLbl}>RIDES</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCell}>
            <Text style={[styles.summaryVal, { color: AeroColors.orange }]}>{totalKm.toFixed(1)}</Text>
            <Text style={styles.summaryLbl}>TOTAL KM</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCell}>
            <Text style={styles.summaryVal}>{formatDurationHms(totalSec)}</Text>
            <Text style={styles.summaryLbl}>ACTIVE TIME</Text>
          </View>
        </View>

        {pendingCount > 0 && token ? (
          <SecondaryButton
            title={syncing ? 'Syncing…' : `Sync ${pendingCount} Pending Ride(s)`}
            disabled={syncing}
            compact
            icon={<CloudUpload size={15} color={AeroColors.warning} />}
            onPress={handleSyncPending}
          />
        ) : null}

        {syncNotice ? <Text style={styles.noticeText}>{syncNotice}</Text> : null}
        {!loading && (
          <SecondaryButton
            title={refreshing ? 'Refreshing…' : 'Refresh History'}
            compact
            disabled={refreshing}
            onPress={() => {
              setRefreshing(true);
              void loadHistory();
            }}
          />
        )}

        {loading ? (
          <View style={styles.centerWrap}>
            <ActivityIndicator color={AeroColors.orange} size="large" />
            <Text style={styles.muted}>Loading recorded rides…</Text>
          </View>
        ) : items.length === 0 ? (
          <AeroCard style={styles.emptyCard}>
            <Route size={30} color={AeroColors.textMuted} />
            <Text style={styles.emptyTitle}>No Recorded Rides Yet</Text>
            <Text style={styles.muted}>
              Tap the orange Record button to track a solo ride or personal stats during a group ride.
            </Text>
            <OrangeButton
              title="Record Your First Ride"
              icon={<Play size={16} color="#080A0B" fill="#080A0B" />}
              onPress={() => router.push('/record')}
            />
          </AeroCard>
        ) : (
          <ScrollView
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {items.map(({ ride, points }) => {
              const distKm = ride.totalDistanceMeters / 1000;
              return (
                <Pressable
                  key={ride.id}
                  onPress={() => router.push({ pathname: '/ride-summary', params: { rideId: ride.id } })}
                  style={({ pressed }) => [styles.rideCard, pressed && { opacity: 0.82 }]}
                >
                  <View style={styles.thumbBox}>
                    <RecordedRouteMap
                      points={points}
                      hideEndpoints={ride.hideEndpoints}
                      isFinished
                      compact
                      height={84}
                    />
                  </View>

                  <View style={styles.rideInfo}>
                    <View style={styles.rideTopRow}>
                      <Text style={styles.rideTitle} numberOfLines={1}>
                        {ride.title}
                      </Text>
                      <ChevronRight size={15} color={AeroColors.textMuted} />
                    </View>

                    <View style={styles.metaRow}>
                      <Text style={styles.rideDate}>
                        {new Date(ride.startTime).toLocaleDateString()}
                      </Text>
                      <StatusBadge
                        label={ride.syncStatus === 'SYNCED' ? 'SYNCED' : 'LOCAL'}
                        tone={ride.syncStatus === 'SYNCED' ? 'green' : 'amber'}
                      />
                    </View>

                    <View style={styles.cardStatsRow}>
                      <View style={styles.cardStat}>
                        <Text style={styles.cardStatDist}>{distKm.toFixed(2)} km</Text>
                      </View>
                      <View style={styles.cardStat}>
                        <Text style={styles.cardStatVal}>{formatDurationHms(ride.activeDuration)}</Text>
                      </View>
                      <View style={styles.cardStat}>
                        <Text style={styles.cardStatVal}>{ride.averageSpeed.toFixed(1)} km/h</Text>
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 12, gap: 10 },
  centerWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  muted: { color: AeroColors.textSecondary, fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
  summaryStrip: {
    flexDirection: 'row',
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    paddingVertical: 10,
    alignItems: 'center',
  },
  summaryCell: { flex: 1, alignItems: 'center', gap: 2 },
  summaryDivider: { width: 1, height: 26, backgroundColor: AeroColors.divider },
  summaryVal: {
    color: AeroColors.textPrimary,
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  summaryLbl: {
    color: AeroColors.textMuted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  noticeText: { color: AeroColors.orangeLight, fontSize: 11.5, fontWeight: '700', textAlign: 'center' },
  emptyCard: { alignItems: 'center', gap: 12, paddingVertical: 28, paddingHorizontal: 18 },
  emptyTitle: { color: AeroColors.textPrimary, fontSize: 17, fontWeight: '900' },
  listContent: { gap: 10, paddingBottom: 24 },
  rideCard: {
    flexDirection: 'row',
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    padding: 10,
    gap: 10,
    alignItems: 'center',
  },
  thumbBox: {
    width: 104,
    height: 84,
  },
  rideInfo: {
    flex: 1,
    gap: 5,
    justifyContent: 'center',
  },
  rideTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  rideTitle: {
    flex: 1,
    color: AeroColors.textPrimary,
    fontSize: 13.5,
    fontWeight: '900',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  rideDate: {
    color: AeroColors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  cardStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    marginTop: 2,
  },
  cardStat: { flexShrink: 1 },
  cardStatDist: {
    color: AeroColors.orange,
    fontSize: 13,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  cardStatVal: {
    color: AeroColors.textPrimary,
    fontSize: 11.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
