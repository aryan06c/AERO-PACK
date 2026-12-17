import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckCircle2, Copy, Download, MapPin, Play, Plus, Users } from 'lucide-react-native';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { aeroApi } from '@/services/api';
import { checkGpsPermissionStatus } from '@/services/locationService';
import { AeroCard, AppHeader, CompactBottomSheet, OrangeButton, SecondaryButton, StatusBadge } from '@/components/aeropack/UiKit';

export default function PreRideLobbyScreen() {
  const {
    token,
    user,
    activeRide,
    participants,
    routePackage,
    downloadProgress,
    wsConnected,
    isOfflineFallback,
    selectRide,
    refreshRideData,
    downloadOfflineRoute,
  } = useAeroPack();

  const [gpsPerm, setGpsPerm] = useState<'GRANTED' | 'DENIED' | 'UNAVAILABLE'>('UNAVAILABLE');
  const [joinSheet, setJoinSheet] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [banner, setBanner] = useState<string | null>(null);

  const isLeader = user?.role === 'LEADER' || user?.role === 'ADMIN';

  useEffect(() => {
    checkGpsPermissionStatus().then(setGpsPerm);
  }, []);

  const handleCopyCode = async () => {
    if (!activeRide) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(activeRide.ride_code).catch(() => {});
    }
    setBanner(`Ride code ${activeRide.ride_code} ready to share`);
  };

  const handleJoin = async () => {
    if (!token || !joinCode.trim()) return;
    try {
      const res = await aeroApi.joinRide(token, joinCode.trim().toUpperCase());
      await selectRide(res.ride.id);
      setJoinCode('');
      setJoinSheet(false);
      await refreshRideData();
      setBanner(`Joined #${res.ride.ride_code}`);
    } catch (err) {
      setBanner((err as Error).message);
    }
  };

  const handleStartRide = async () => {
    if (!token || !activeRide) return;
    try {
      await aeroApi.updateRideStatus(token, activeRide.id, 'ACTIVE');
      await refreshRideData();
      router.replace('/');
    } catch (err) {
      setBanner((err as Error).message);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.container}>
        <AppHeader
          title="PRE-RIDE LOBBY"
          subtitle={activeRide ? `#${activeRide.ride_code} · ${activeRide.status}` : 'Staging'}
          connected={!isOfflineFallback && wsConnected}
          onBack={() => router.back()}
        />

        {banner ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText} numberOfLines={1}>{banner}</Text>
          </View>
        ) : null}

        {/* Ride Summary Card */}
        <AeroCard style={styles.heroCard}>
          <View style={styles.rowBetween}>
            <StatusBadge label={`CODE: ${activeRide?.ride_code ?? '--'}`} tone="orange" />
            <Text style={styles.dateText}>
              {activeRide?.started_at ? new Date(activeRide.started_at).toLocaleDateString() : 'Scheduled Today'}
            </Text>
          </View>
          <Text style={styles.rideTitle} numberOfLines={2}>
            {activeRide?.title ?? 'No Ride Selected'}
          </Text>
          <View style={styles.rowCenter}>
            <MapPin size={14} color={AeroColors.orangeBright} />
            <Text style={styles.routeEndpoints} numberOfLines={1}>
              {activeRide ? `${activeRide.start_location_name} → ${activeRide.destination_name}` : '--'}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaText}>Leader: {activeRide?.leader_name ?? '--'}</Text>
            <Text style={styles.metaVal}>
              {activeRide?.distance_km ?? 0} km · {participants.length} Joined
            </Text>
          </View>
        </AeroCard>

        {/* Compact Readiness Strip */}
        <AeroCard style={styles.readinessCard}>
          <Text style={styles.sectionTitle}>Pre-Ride Readiness</Text>
          <View style={styles.readinessGrid}>
            <ReadinessPill label="Route" ok={Boolean(routePackage?.route)} />
            <ReadinessPill label="Offline Map" ok={Boolean(routePackage)} />
            <ReadinessPill label={`GPS ${gpsPerm}`} ok={gpsPerm === 'GRANTED'} />
          </View>
        </AeroCard>

        {/* Compact Participant Preview */}
        <AeroCard style={styles.rosterCard}>
          <View style={styles.rowBetween}>
            <View style={styles.rowCenter}>
              <Users size={15} color={AeroColors.orangeBright} />
              <Text style={styles.sectionTitle}>Participants ({participants.length})</Text>
            </View>
            <Text style={styles.muted}>Max {activeRide?.max_participants ?? 100}</Text>
          </View>
          <View style={styles.chipsWrap}>
            {participants.slice(0, 6).map((p) => (
              <View key={p.id} style={styles.riderChip}>
                <Text style={styles.riderChipText} numberOfLines={1}>
                  {p.full_name.split(' ')[0]} · {p.role_in_ride === 'LEADER' ? 'LDR' : 'RDR'}
                </Text>
              </View>
            ))}
          </View>
        </AeroCard>

        {/* Action Grid (No Scroll) */}
        <View style={styles.actionsWrap}>
          <View style={styles.actionRow}>
            <View style={{ flex: 1 }}>
              <SecondaryButton
                title="Join Ride"
                compact
                icon={<Plus size={15} color={AeroColors.orangeBright} />}
                onPress={() => setJoinSheet(true)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <SecondaryButton
                title="Copy Code"
                compact
                icon={<Copy size={15} color={AeroColors.textPrimary} />}
                onPress={handleCopyCode}
              />
            </View>
          </View>

          <View style={styles.actionRow}>
            <View style={{ flex: 1 }}>
              <SecondaryButton
                title={downloadProgress !== null ? `Saving ${downloadProgress}%` : 'Download Maps'}
                compact
                icon={<Download size={15} color={AeroColors.orangeBright} />}
                onPress={downloadOfflineRoute}
              />
            </View>
            {isLeader ? (
              <View style={{ flex: 1 }}>
                <OrangeButton
                  title="Start Ride"
                  compact
                  icon={<Play size={15} color="#080A0B" />}
                  onPress={handleStartRide}
                />
              </View>
            ) : (
              <View style={{ flex: 1 }}>
                <OrangeButton title="Open Map" compact onPress={() => router.replace('/')} />
              </View>
            )}
          </View>
        </View>
      </View>

      <CompactBottomSheet visible={joinSheet} title="Join Ride by Code" onClose={() => setJoinSheet(false)}>
        <View style={{ gap: 10 }}>
          <TextInput
            value={joinCode}
            onChangeText={setJoinCode}
            placeholder="Enter Ride Code (e.g. AP-7021)"
            placeholderTextColor={AeroColors.textMuted}
            autoCapitalize="characters"
            style={styles.input}
          />
          <OrangeButton title="Join Peloton" onPress={handleJoin} />
        </View>
      </CompactBottomSheet>
    </SafeAreaView>
  );
}

function ReadinessPill({ label, ok }: { label: string; ok: boolean }) {
  return (
    <View style={[styles.readyPill, ok && styles.readyPillOk]}>
      <CheckCircle2 size={13} color={ok ? AeroColors.success : AeroColors.textMuted} />
      <Text style={[styles.readyText, ok && { color: AeroColors.textPrimary }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 14,
    gap: 10,
    justifyContent: 'space-between',
  },
  banner: {
    backgroundColor: AeroColors.orangeMuted,
    borderColor: AeroColors.orangeBorder,
    borderWidth: 1,
    borderRadius: AeroRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  bannerText: { color: AeroColors.orangeLight, fontSize: 12, fontWeight: '700' },
  heroCard: { borderColor: AeroColors.orangeBorder },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateText: { color: AeroColors.textSecondary, fontSize: 11, fontWeight: '700' },
  rideTitle: { color: AeroColors.textPrimary, fontSize: 18, fontWeight: '900' },
  routeEndpoints: { color: AeroColors.orangeBright, fontSize: 13, fontWeight: '800', flex: 1 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaText: { color: AeroColors.textSecondary, fontSize: 12 },
  metaVal: { color: AeroColors.textPrimary, fontSize: 12, fontWeight: '800' },
  readinessCard: { paddingVertical: 10 },
  sectionTitle: { color: AeroColors.textPrimary, fontSize: 13, fontWeight: '800' },
  readinessGrid: { flexDirection: 'row', gap: 6 },
  readyPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  readyPillOk: { borderColor: 'rgba(57,199,122,0.45)', backgroundColor: AeroColors.successMuted },
  readyText: { color: AeroColors.textSecondary, fontSize: 11, fontWeight: '700' },
  rosterCard: { flex: 1, justifyContent: 'center' },
  muted: { color: AeroColors.textMuted, fontSize: 11, fontWeight: '700' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  riderChip: {
    backgroundColor: AeroColors.elevatedCard,
    borderRadius: AeroRadius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  riderChipText: { color: AeroColors.textPrimary, fontSize: 11.5, fontWeight: '700' },
  actionsWrap: { gap: 8 },
  actionRow: { flexDirection: 'row', gap: 8 },
  input: {
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    borderRadius: AeroRadius.md,
    color: AeroColors.textPrimary,
    paddingHorizontal: 12,
    minHeight: 46,
    fontSize: 14,
    fontWeight: '700',
  },
});
