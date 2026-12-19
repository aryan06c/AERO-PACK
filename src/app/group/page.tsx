'use client';

import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native-web';
import { useAeroRouter } from '@/navigation';
import { SafeAreaView } from '@/components/SafeAreaView';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { AeroCard, AppHeader, StatusBadge } from '@/components/aeropack/UiKit';

export default function GroupStatusScreen() {
  const router = useAeroRouter();
  const { user, activeRide, peloton, wsConnected, isOfflineFallback, refreshRideData } = useAeroPack();

  const isLeader = user?.role === 'LEADER' || user?.role === 'ADMIN';

  const metrics = useMemo(() => {
    const riders = peloton?.riders ?? [];
    const total = peloton?.totalRiders ?? 0;
    const active = peloton?.activeRiders ?? 0;
    const staleGps = riders.filter((r) => r.freshness === 'LAST_SEEN' || r.freshness === 'OFFLINE' || r.freshness === 'LOCATION_UNAVAILABLE').length;
    const stopped = peloton?.stoppedRiders ?? 0;
    const separated = peloton?.fallingBehindRiders ?? 0;

    // Group clusters
    const mainGroup = riders.filter((r) => r.pelotonStatus === 'ON_ROUTE' || r.pelotonStatus === 'READY' || r.roleInRide === 'LEADER');
    const midBehind = riders.filter((r) => r.pelotonStatus === 'FALLING_BEHIND' && r.distanceFromLeaderM <= 1000);
    const farBehind = riders.filter((r) => r.pelotonStatus === 'FALLING_BEHIND' && r.distanceFromLeaderM > 1000);
    const gpsOk = riders.filter((r) => r.freshness === 'LIVE').length;

    return { total, active, staleGps, stopped, separated, mainGroup, midBehind, farBehind, gpsOk };
  }, [peloton]);

  const previewRiders = peloton?.riders.slice(0, 4) ?? [];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.container}>
        <AppHeader
          title="GROUP STATUS"
          subtitle={activeRide ? `#${activeRide.ride_code} · Peloton Formation` : 'No Ride'}
          connected={!isOfflineFallback && wsConnected}
          rightAction={
            <Pressable onPress={refreshRideData} style={styles.refreshBtn} accessibilityLabel="Refresh peloton">
              <RefreshCw size={16} color={AeroColors.orange} />
            </Pressable>
          }
        />

        {/* 5-KPI Horizontal Grid */}
        <View style={styles.kpiStrip}>
          <KpiMini label="TOTAL" value={metrics.total} color={AeroColors.textPrimary} />
          <KpiMini label="ACTIVE" value={metrics.active} color={AeroColors.success} />
          <KpiMini label="STALE" value={metrics.staleGps} color={AeroColors.warning} />
          <KpiMini label="STOP" value={metrics.stopped} color={AeroColors.orangeBright} />
          <KpiMini label="SPLIT" value={metrics.separated} color={AeroColors.danger} />
        </View>

        {/* Compact Group Separation Cards */}
        <View style={styles.clusterCol}>
          <GroupClusterCard
            title="MAIN GROUP"
            count={metrics.mainGroup.length}
            statusLabel="TOGETHER"
            tone="green"
          />
          <GroupClusterCard
            title="GROUP B"
            count={metrics.midBehind.length}
            statusLabel={metrics.midBehind.length > 0 ? `${Math.max(...metrics.midBehind.map((r) => r.distanceFromLeaderM))} M BEHIND` : '0 M BEHIND'}
            tone="orange"
          />
          <GroupClusterCard
            title="GROUP C / SWEEP"
            count={metrics.farBehind.length}
            statusLabel={
              metrics.farBehind.length > 0
                ? `${(Math.max(...metrics.farBehind.map((r) => r.distanceFromLeaderM)) / 1000).toFixed(1)} KM BEHIND`
                : 'CLEAR'
            }
            tone={metrics.farBehind.length > 0 ? 'red' : 'green'}
          />
        </View>

        {/* GPS Availability Compact Summary */}
        <AeroCard style={styles.gpsSummaryCard}>
          <Text style={styles.sectionTitle}>GPS & Separation Summary</Text>
          <View style={styles.gpsRow}>
            <StatusBadge label={`GPS LIVE: ${metrics.gpsOk}`} tone="green" />
            <StatusBadge label={`STALE/OFFLINE: ${metrics.staleGps}`} tone="amber" />
            <StatusBadge label={`STOP/SPLIT: ${metrics.stopped + metrics.separated}`} tone="orange" />
          </View>
        </AeroCard>

        {/* Compact Rider Preview (Leader can tap to inspect Rider Detail) */}
        <AeroCard style={styles.ridersCard}>
          <View style={styles.ridersHeader}>
            <Text style={styles.sectionTitle}>Peloton Riders ({peloton?.riders.length ?? 0})</Text>
            {isLeader ? <Text style={styles.tapHint}>Tap rider for detail</Text> : null}
          </View>

          <View style={{ gap: 6, flex: 1, justifyContent: 'space-evenly' }}>
            {previewRiders.map((r) => (
              <Pressable
                key={r.userId}
                disabled={!isLeader}
                onPress={() => router.push({ pathname: '/rider-detail', params: { userId: r.userId } })}
                style={({ pressed }) => [styles.riderRow, pressed && isLeader && { opacity: 0.75 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.riderName} numberOfLines={1}>
                    {r.fullName}
                  </Text>
                  <Text style={styles.riderMeta} numberOfLines={1}>
                    {r.roleInRide} · {r.freshness}
                    {r.locationAgeSeconds !== null ? ` (${r.locationAgeSeconds}s)` : ''} · {r.distanceFromLeaderM}m
                  </Text>
                </View>
                <StatusBadge
                  label={r.pelotonStatus}
                  tone={
                    r.pelotonStatus === 'SOS'
                      ? 'red'
                      : r.pelotonStatus === 'FALLING_BEHIND'
                      ? 'orange'
                      : r.pelotonStatus === 'ON_ROUTE'
                      ? 'green'
                      : 'neutral'
                  }
                />
                {isLeader ? <ChevronRight size={15} color={AeroColors.textMuted} /> : null}
              </Pressable>
            ))}
          </View>
        </AeroCard>
      </View>
    </SafeAreaView>
  );
}

function KpiMini({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.kpiBox}>
      <Text style={[styles.kpiVal, { color }]}>{value}</Text>
      <Text style={styles.kpiLbl}>{label}</Text>
    </View>
  );
}

function GroupClusterCard({
  title,
  count,
  statusLabel,
  tone,
}: {
  title: string;
  count: number;
  statusLabel: string;
  tone: 'green' | 'orange' | 'red';
}) {
  const accent =
    tone === 'green' ? AeroColors.success : tone === 'orange' ? AeroColors.orange : AeroColors.danger;

  return (
    <View style={[styles.clusterCard, { borderLeftColor: accent }]}>
      <View>
        <Text style={styles.clusterTitle}>{title}</Text>
        <Text style={styles.clusterCount}>{count} RIDERS</Text>
      </View>
      <StatusBadge label={statusLabel} tone={tone} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  refreshBtn: {
    width: 40,
    height: 40,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiStrip: {
    flexDirection: 'row',
    gap: 6,
  },
  kpiBox: {
    flex: 1,
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.sm,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    paddingVertical: 7,
    alignItems: 'center',
  },
  kpiVal: {
    fontSize: 18,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  kpiLbl: {
    color: AeroColors.textMuted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  clusterCol: {
    gap: 6,
  },
  clusterCard: {
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    borderLeftWidth: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clusterTitle: {
    color: AeroColors.textPrimary,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  clusterCount: {
    color: AeroColors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  gpsSummaryCard: {
    paddingVertical: 9,
    gap: 6,
  },
  sectionTitle: {
    color: AeroColors.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  gpsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  ridersCard: {
    flex: 1,
    paddingVertical: 10,
  },
  ridersHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tapHint: {
    color: AeroColors.orangeBright,
    fontSize: 10.5,
    fontWeight: '700',
  },
  riderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: AeroColors.divider,
  },
  riderName: {
    color: AeroColors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  riderMeta: {
    color: AeroColors.textSecondary,
    fontSize: 10.5,
  },
});
