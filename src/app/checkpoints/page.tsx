'use client';

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native-web';
import { useAeroRouter } from '@/navigation';
import { SafeAreaView } from '@/components/SafeAreaView';
import { CheckCircle2, Coffee, Flag, Plus, Trash2, Trophy } from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { aeroApi } from '@/services/api';
import { haversineKm } from '@/services/locationService';
import { enqueueOfflineEvent } from '@/services/offlineQueue';
import { AppHeader, CompactBottomSheet, OrangeButton, SecondaryButton, StatusBadge } from '@/components/aeropack/UiKit';

export default function CheckpointsScreen() {
  const router = useAeroRouter();
  const {
    token,
    user,
    activeRide,
    peloton,
    leaderboard,
    localPosition,
    wsConnected,
    isOfflineFallback,
    refreshRideData,
  } = useAeroPack();

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [selectedCpId, setSelectedCpId] = useState<string | null>(null);
  const [manageSheetOpen, setManageSheetOpen] = useState(false);
  const [cpName, setCpName] = useState('');
  const [cpKm, setCpKm] = useState('92');
  const [cpType, setCpType] = useState<'CHECKPOINT' | 'WATER_STOP' | 'FOOD_STOP' | 'REST_AREA'>('CHECKPOINT');

  const isLeader = user?.role === 'LEADER' || user?.role === 'ADMIN';
  const totalRiders = peloton?.totalRiders ?? 1;
  const displayBuckets = useMemo(() => {
    const buckets = leaderboard?.checkpoints ?? [];
    const completed = buckets.filter((b) => b.arrivals.some((a) => a.userId === user?.id));
    const pending = buckets.filter((b) => !b.arrivals.some((a) => a.userId === user?.id));
    const cards: Array<{ tag: 'COMPLETED' | 'UP NEXT' | 'UPCOMING'; bucket: (typeof buckets)[number] }> = [];
    if (completed.length > 0) {
      cards.push({ tag: 'COMPLETED', bucket: completed[completed.length - 1] });
    }
    if (pending[0]) cards.push({ tag: 'UP NEXT', bucket: pending[0] });
    if (pending[1]) cards.push({ tag: 'UPCOMING', bucket: pending[1] });
    if (cards.length < 3) {
      for (const b of buckets) {
        if (!cards.some((c) => c.bucket.checkpoint.id === b.checkpoint.id) && cards.length < 3) {
          cards.push({ tag: 'UPCOMING', bucket: b });
        }
      }
    }
    return cards;
  }, [leaderboard?.checkpoints, user?.id]);

  const activeCheckpointId =
    selectedCpId && displayBuckets.some((c) => c.bucket.checkpoint.id === selectedCpId)
      ? selectedCpId
      : displayBuckets.find((c) => c.tag === 'UP NEXT')?.bucket.checkpoint.id ??
        displayBuckets[0]?.bucket.checkpoint.id ??
        null;

  const openLeaderboard = () => {
    if (activeCheckpointId) {
      router.push({ pathname: '/leaderboard', params: { checkpointId: activeCheckpointId } });
    } else {
      router.push('/leaderboard');
    }
  };

  const refLat = localPosition?.lat ?? activeRide?.start_lat ?? 18.7546;
  const refLng = localPosition?.lng ?? activeRide?.start_lng ?? 73.4062;

  const handleCheckIn = async (cpId: string, lat: number, lng: number, name: string) => {
    if (!token || !activeRide || !user) return;
    const idempotencyKey = `checkin-${cpId}-${user.id}`;
    const arrivedAt = new Date().toISOString();
    try {
      const res = await aeroApi.arriveCheckpoint(token, activeRide.id, cpId, {
        idempotencyKey,
        lat,
        lng,
        arrivedAt,
        dwellSeconds: 12,
        observationCount: 3,
      });
      await refreshRideData();
      setStatusMsg(res.status === 'DUPLICATE' ? `Already verified at ${name}` : `Verified arrival at ${name}`);
    } catch {
      await enqueueOfflineEvent({
        idempotencyKey,
        rideId: activeRide.id,
        eventType: 'CHECKPOINT_ARRIVAL',
        clientCreatedAt: arrivedAt,
        payload: { checkpointId: cpId, lat, lng, arrivedAt, dwellSeconds: 12, observationCount: 3 },
      });
      setStatusMsg(`Offline — ${name} arrival queued for sync`);
    }
  };

  const handleAddCheckpoint = async () => {
    if (!token || !activeRide || !cpName.trim()) return;
    try {
      await aeroApi.createCheckpoint(token, activeRide.id, {
        name: cpName.trim(),
        checkpointType: cpType,
        lat: refLat,
        lng: refLng,
        distanceFromStartKm: Number(cpKm) || 0,
      });
      setCpName('');
      setManageSheetOpen(false);
      await refreshRideData();
      setStatusMsg('Checkpoint added');
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  };

  const handleDeleteCheckpoint = async (cpId: string) => {
    if (!token || !activeRide) return;
    try {
      await aeroApi.deleteCheckpoint(token, activeRide.id, cpId);
      await refreshRideData();
      setStatusMsg('Checkpoint removed');
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.container}>
        <AppHeader
          title="CHECKPOINTS"
          subtitle={activeRide ? `#${activeRide.ride_code} · ${leaderboard?.checkpoints.length ?? 0} Stops` : 'No Ride'}
          connected={!isOfflineFallback && wsConnected}
          rightAction={
            <Pressable onPress={openLeaderboard} style={styles.lbChip} accessibilityRole="button" accessibilityLabel="Open checkpoint leaderboard">
              <Trophy size={14} color="#080A0B" />
              <Text style={styles.lbChipText}>Ranks</Text>
            </Pressable>
          }
        />

        {statusMsg ? (
          <View style={styles.msgBanner}>
            <Text style={styles.msgText} numberOfLines={1}>{statusMsg}</Text>
          </View>
        ) : null}

        {/* 3 Compact Checkpoint Cards (No vertical scroll) */}
        <View style={styles.cardsWrap}>
          {displayBuckets.map(({ tag, bucket }) => {
            const cp = bucket.checkpoint;
            const arrived = bucket.arrivals.length;
            const remaining = Math.max(0, totalRiders - arrived);
            const distKm = haversineKm(refLat, refLng, cp.lat, cp.lng).toFixed(1);
            const etaMin = Math.max(3, Math.round((Number(distKm) / 24) * 60));
            const isNext = tag === 'UP NEXT';
            const isSelected = activeCheckpointId === cp.id;

            return (
              <Pressable
                key={cp.id}
                onPress={() => setSelectedCpId(cp.id)}
                style={[styles.cpCard, isNext && styles.cpCardNext, isSelected && styles.cpCardSelected]}
              >
                <View style={styles.cpTopRow}>
                  <StatusBadge
                    label={tag}
                    tone={tag === 'COMPLETED' ? 'green' : isNext ? 'orange' : 'neutral'}
                  />
                  <Text style={styles.cpDist}>{distKm} KM · ETA {etaMin}m</Text>
                </View>

                <Text style={styles.cpName} numberOfLines={1}>
                  {cp.name}
                </Text>

                <View style={styles.cpBottomRow}>
                  <Text style={styles.cpCounts}>
                    {arrived} ARRIVED · {remaining} REMAINING
                  </Text>
                  <View style={styles.cpActions}>
                    {isLeader ? (
                      <Pressable
                        onPress={() => handleDeleteCheckpoint(cp.id)}
                        style={styles.delIconBtn}
                        accessibilityLabel="Remove checkpoint"
                      >
                        <Trash2 size={14} color={AeroColors.danger} />
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => handleCheckIn(cp.id, cp.lat, cp.lng, cp.name)}
                      style={[styles.checkBtn, tag === 'COMPLETED' && styles.checkBtnDone]}
                    >
                      <CheckCircle2 size={14} color={tag === 'COMPLETED' ? AeroColors.success : '#080A0B'} />
                      <Text style={[styles.checkBtnText, tag === 'COMPLETED' && { color: AeroColors.success }]}>
                        {tag === 'COMPLETED' ? 'Arrived' : 'Check In'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* Bottom Actions */}
        <View style={styles.footerRow}>
          <View style={{ flex: 1 }}>
            <OrangeButton
              title="Open Leaderboard"
              icon={<Trophy size={16} color="#080A0B" />}
              onPress={openLeaderboard}
            />
          </View>
          {isLeader ? (
            <View style={{ flex: 1 }}>
              <SecondaryButton
                title="Manage Stops"
                icon={<Plus size={16} color={AeroColors.orangeBright} />}
                onPress={() => setManageSheetOpen(true)}
              />
            </View>
          ) : null}
        </View>
      </View>

      {/* Leader Checkpoint / Break Bottom Sheet */}
      <CompactBottomSheet visible={manageSheetOpen} title="Add Checkpoint or Break" onClose={() => setManageSheetOpen(false)}>
        <View style={{ gap: 10 }}>
          <View style={styles.typeRow}>
            {(['CHECKPOINT', 'WATER_STOP', 'FOOD_STOP', 'REST_AREA'] as const).map((t) => (
              <Pressable
                key={t}
                onPress={() => setCpType(t)}
                style={[styles.typeChip, cpType === t && styles.typeChipActive]}
              >
                {t !== 'CHECKPOINT' ? (
                  <Coffee size={12} color={cpType === t ? '#080A0B' : AeroColors.textSecondary} />
                ) : (
                  <Flag size={12} color={cpType === t ? '#080A0B' : AeroColors.textSecondary} />
                )}
                <Text style={[styles.typeText, cpType === t && styles.typeTextActive]}>{t.replace('_', ' ')}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={cpName}
            onChangeText={setCpName}
            placeholder="Checkpoint or Break name"
            placeholderTextColor={AeroColors.textMuted}
            style={styles.input}
          />
          <TextInput
            value={cpKm}
            onChangeText={setCpKm}
            keyboardType="numeric"
            placeholder="Distance from start (km)"
            placeholderTextColor={AeroColors.textMuted}
            style={styles.input}
          />
          <OrangeButton title="Save & Publish Stop" onPress={handleAddCheckpoint} />
        </View>
      </CompactBottomSheet>
    </SafeAreaView>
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
    justifyContent: 'space-between',
  },
  lbChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: AeroColors.orange,
    paddingHorizontal: 11,
    height: 36,
    borderRadius: AeroRadius.pill,
  },
  lbChipText: { color: '#080A0B', fontSize: 12, fontWeight: '900' },
  msgBanner: {
    backgroundColor: AeroColors.orangeMuted,
    borderColor: AeroColors.orangeBorder,
    borderWidth: 1,
    borderRadius: AeroRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  msgText: { color: AeroColors.orangeLight, fontSize: 12, fontWeight: '700' },
  cardsWrap: {
    flex: 1,
    gap: 8,
    justifyContent: 'space-evenly',
  },
  cpCard: {
    flex: 1,
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'space-between',
  },
  cpCardNext: {
    borderColor: AeroColors.orangeBorder,
    backgroundColor: AeroColors.elevatedCard,
  },
  cpCardSelected: {
    borderColor: AeroColors.orange,
    borderWidth: 1.5,
  },
  cpTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cpDist: {
    color: AeroColors.orangeBright,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  cpName: {
    color: AeroColors.textPrimary,
    fontSize: 17,
    fontWeight: '900',
  },
  cpBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cpCounts: {
    color: AeroColors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  cpActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  delIconBtn: {
    width: 34,
    height: 34,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.dangerMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: AeroColors.orange,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: AeroRadius.pill,
  },
  checkBtnDone: {
    backgroundColor: AeroColors.successMuted,
    borderWidth: 1,
    borderColor: 'rgba(57,199,122,0.4)',
  },
  checkBtnText: {
    color: '#080A0B',
    fontSize: 11.5,
    fontWeight: '900',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  typeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: AeroRadius.pill,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  typeChipActive: {
    backgroundColor: AeroColors.orange,
    borderColor: AeroColors.orange,
  },
  typeText: { color: AeroColors.textSecondary, fontSize: 10.5, fontWeight: '800' },
  typeTextActive: { color: '#080A0B' },
  input: {
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    borderRadius: AeroRadius.md,
    color: AeroColors.textPrimary,
    paddingHorizontal: 12,
    minHeight: 44,
    fontSize: 14,
  },
});
