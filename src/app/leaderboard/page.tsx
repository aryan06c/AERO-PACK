'use client';

import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native-web';
import { useAeroRouter, useQueryParams } from '@/navigation';
import { SafeAreaView } from '@/components/SafeAreaView';
import { Trophy } from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { AeroCard, AppHeader, StatusBadge } from '@/components/aeropack/UiKit';

const DEMO_FALLBACK_RANKINGS = [
  { rank: 1, name: 'Rider A', status: 'Arrived', time: 'Demo', dist: '42.0 km' },
  { rank: 2, name: 'Rider B', status: 'Arrived', time: 'Demo', dist: '42.0 km' },
  { rank: 3, name: 'Rider C', status: 'Arrived', time: 'Demo', dist: '42.0 km' },
  { rank: 4, name: 'Rider D', status: 'En Route', time: 'Demo', dist: '39.4 km' },
];

export default function CheckpointLeaderboardScreen() {
  const router = useAeroRouter();
  const { checkpointId } = useQueryParams<{ checkpointId?: string }>();
  const { user, activeRide, leaderboard, wsConnected, isOfflineFallback } = useAeroPack();
  const [selectedCpId, setSelectedCpId] = useState<string | null>(checkpointId ?? null);

  useEffect(() => {
    if (checkpointId) {
      setSelectedCpId(checkpointId);
    }
  }, [checkpointId]);

  const buckets = leaderboard?.checkpoints ?? [];
  const overallRankings = leaderboard?.overallRankings ?? [];
  const activeBucket = buckets.find((b) => b.checkpoint.id === selectedCpId) ?? buckets[0] ?? null;
  const hasLiveRankings = overallRankings.length > 0;
  const hasLiveBuckets = buckets.length > 0;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/checkpoints');
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <AppHeader
          title="CHECKPOINT LEADERBOARD"
          subtitle={
            activeBucket
              ? `${activeBucket.checkpoint.name}${activeRide ? ` · #${activeRide.ride_code}` : ''}`
              : activeRide
              ? `#${activeRide.ride_code} · Safe Completion Points`
              : 'Rankings'
          }
          connected={!isOfflineFallback && wsConnected}
          onBack={handleBack}
        />

        {/* Overall Peloton Rankings */}
        <AeroCard style={{ gap: 8 }}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.rowCenter}>
              <Trophy size={16} color={AeroColors.orange} />
              <Text style={styles.sectionTitle}>Overall Peloton Standings</Text>
            </View>
            {!hasLiveRankings ? <StatusBadge label="DEMO DATA" tone="amber" /> : null}
          </View>

          {hasLiveRankings ? (
            overallRankings.slice(0, 5).map((r) => {
              const isTop = r.rank <= 3;
              const isMe = r.userId === user?.id;
              const points = r.completedCheckpoints * 100;
              return (
                <View key={r.userId} style={[styles.rankRow, isTop && styles.rankRowTop, isMe && styles.rankRowMe]}>
                  <View style={[styles.rankBadge, isTop && styles.rankBadgeTop]}>
                    <Text style={[styles.rankNum, isTop && { color: '#080A0B' }]}>#{r.rank}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.riderName} numberOfLines={1}>
                      {r.fullName} {isMe ? '(You)' : ''}
                    </Text>
                    <Text style={styles.muted}>
                      {r.completedCheckpoints}/{r.totalCheckpoints} CPs ·{' '}
                      {r.latestArrivalAt
                        ? new Date(r.latestArrivalAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : 'In Progress'}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.pointsText}>{points} pts</Text>
                    <Text style={styles.muted}>{r.completionPct}%</Text>
                  </View>
                </View>
              );
            })
          ) : (
            <View style={{ gap: 6 }}>
              <Text style={styles.demoNotice}>
                Backend ranking data is not available right now. Showing clearly labelled development/demo preview.
              </Text>
              {DEMO_FALLBACK_RANKINGS.map((d) => (
                <View key={d.rank} style={[styles.rankRow, d.rank <= 3 && styles.rankRowTop]}>
                  <View style={[styles.rankBadge, d.rank <= 3 && styles.rankBadgeTop]}>
                    <Text style={[styles.rankNum, d.rank <= 3 && { color: '#080A0B' }]}>#{d.rank}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.riderName}>{d.name}</Text>
                    <Text style={styles.muted}>
                      {d.status} · {d.dist} (Demo)
                    </Text>
                  </View>
                  <StatusBadge label={d.status.toUpperCase()} tone={d.status === 'Arrived' ? 'green' : 'neutral'} />
                </View>
              ))}
            </View>
          )}
        </AeroCard>

        {/* Per-Checkpoint Arrival Positions */}
        <AeroCard style={{ flex: 1 }}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle} numberOfLines={1}>
              {activeBucket ? activeBucket.checkpoint.name : 'Checkpoint Arrival Positions'}
            </Text>
            {activeBucket ? (
              <StatusBadge label={`${activeBucket.arrivals.length} ARRIVED`} tone="orange" />
            ) : !hasLiveBuckets ? (
              <StatusBadge label="DEMO" tone="amber" />
            ) : null}
          </View>

          {hasLiveBuckets ? (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.cpTabs}
                style={{ maxHeight: 40 }}
              >
                {buckets.map((b) => {
                  const active = activeBucket?.checkpoint.id === b.checkpoint.id;
                  return (
                    <Pressable
                      key={b.checkpoint.id}
                      onPress={() => setSelectedCpId(b.checkpoint.id)}
                      style={[styles.cpTab, active && styles.cpTabActive]}
                    >
                      <Text style={[styles.cpTabText, active && styles.cpTabTextActive]}>
                        {b.checkpoint.sequence_order}. {b.checkpoint.name.split(' ')[0]}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 6 }}>
                {activeBucket?.arrivals.length ? (
                  activeBucket.arrivals.map((a) => (
                    <View key={a.id} style={styles.arrivalRow}>
                      <Text style={styles.arrivalPos}>#{a.rank}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.riderName}>{a.fullName}</Text>
                        <Text style={styles.muted}>
                          Arrived{' '}
                          {new Date(a.arrivedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          · {activeBucket.checkpoint.distance_from_start_km} km
                        </Text>
                      </View>
                      <StatusBadge
                        label={a.verified ? 'VERIFIED' : 'PENDING'}
                        tone={a.verified ? 'green' : 'amber'}
                      />
                    </View>
                  ))
                ) : (
                  <Text style={styles.muted}>No arrivals recorded at this checkpoint yet.</Text>
                )}
              </ScrollView>
            </>
          ) : (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 6 }}>
              <Text style={styles.demoNotice}>
                Connect to the AeroPack backend to load live checkpoint arrivals.
              </Text>
              {DEMO_FALLBACK_RANKINGS.map((d) => (
                <View key={`cp-demo-${d.rank}`} style={styles.arrivalRow}>
                  <Text style={styles.arrivalPos}>#{d.rank}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.riderName}>{d.name}</Text>
                    <Text style={styles.muted}>
                      {d.status} · {d.dist} (Demo)
                    </Text>
                  </View>
                  <StatusBadge label="DEMO" tone="amber" />
                </View>
              ))}
            </ScrollView>
          )}
        </AeroCard>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 14, gap: 10 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  sectionTitle: { color: AeroColors.textPrimary, fontSize: 14, fontWeight: '900', flexShrink: 1 },
  demoNotice: { color: AeroColors.warning, fontSize: 11, fontWeight: '600', lineHeight: 15 },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: AeroRadius.md,
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  rankRowTop: { borderColor: AeroColors.orangeBorder },
  rankRowMe: { backgroundColor: AeroColors.elevatedCard },
  rankBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: AeroColors.elevatedCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeTop: { backgroundColor: AeroColors.orange },
  rankNum: { color: AeroColors.textPrimary, fontSize: 12, fontWeight: '900' },
  riderName: { color: AeroColors.textPrimary, fontSize: 13.5, fontWeight: '800' },
  muted: { color: AeroColors.textSecondary, fontSize: 11 },
  pointsText: { color: AeroColors.orangeBright, fontSize: 13, fontWeight: '900' },
  cpTabs: { gap: 6, alignItems: 'center' },
  cpTab: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: AeroRadius.pill,
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    justifyContent: 'center',
  },
  cpTabActive: { backgroundColor: AeroColors.orange, borderColor: AeroColors.orange },
  cpTabText: { color: AeroColors.textSecondary, fontSize: 11.5, fontWeight: '800' },
  cpTabTextActive: { color: '#080A0B' },
  arrivalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: AeroColors.divider,
  },
  arrivalPos: { color: AeroColors.orange, fontSize: 14, fontWeight: '900', width: 28 },
});
