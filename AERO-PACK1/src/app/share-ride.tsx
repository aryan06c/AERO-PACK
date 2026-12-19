import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ViewShotRef } from 'react-native-view-shot';
import { Download, Share2, Shield } from 'lucide-react-native';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import type { RecordedRoutePoint } from '@/services/DistanceCalculationService';
import { NativeShareService } from '@/services/NativeShareService';
import { RideHistoryService } from '@/services/RideHistoryService';
import type { RecordedRideRecord } from '@/services/RidePersistenceService';
import { RideSummaryService } from '@/services/RideSummaryService';
import { ShareCardGenerator } from '@/components/aeropack/ShareCardGenerator';
import {
  AeroCard,
  AppHeader,
  OrangeButton,
  SecondaryButton,
} from '@/components/aeropack/UiKit';

export default function ShareRideScreen() {
  const { rideId } = useLocalSearchParams<{ rideId?: string }>();
  const { token, user } = useAeroPack();
  const viewShotRef = useRef<ViewShotRef | null>(null);

  const [loading, setLoading] = useState(true);
  const [ride, setRide] = useState<RecordedRideRecord | null>(null);
  const [points, setPoints] = useState<RecordedRoutePoint[]>([]);
  const [hideEndpoints, setHideEndpoints] = useState(true);
  const [hideRiderName, setHideRiderName] = useState(false);
  const [busy, setBusy] = useState<'SHARE' | 'SAVE' | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!rideId) {
      setLoading(false);
      return;
    }
    RideHistoryService.getRideDetail(rideId)
      .then((found) => {
        if (found) {
          setRide(found.ride);
          setPoints(found.points);
          setHideEndpoints(found.ride.hideEndpoints);
          setHideRiderName(found.ride.hideRiderName);
        }
      })
      .finally(() => setLoading(false));
  }, [rideId]);

  const summary = useMemo(
    () => (ride ? RideSummaryService.buildSummary(ride, points) : null),
    [ride, points]
  );

  const riderDisplayName = hideRiderName ? null : (user?.fullName || null);

  const persistPrivacy = async (patch: { hideEndpoints?: boolean; hideRiderName?: boolean }) => {
    if (!ride) return;
    const updated = await RideHistoryService.updatePrivacy(ride, patch, token, points);
    setRide(updated);
  };

  const handleToggleEndpoints = async (value: boolean) => {
    setHideEndpoints(value);
    await persistPrivacy({ hideEndpoints: value });
  };

  const handleToggleRiderName = async (value: boolean) => {
    setHideRiderName(value);
    await persistPrivacy({ hideRiderName: value });
  };

  const handleShareImage = async () => {
    if (!summary || busy) return;
    setBusy('SHARE');
    setStatusMessage(null);
    try {
      const res = await NativeShareService.shareRideCard({
        viewShotRef,
        summary,
        points,
        riderName: riderDisplayName,
        hideEndpoints,
      });
      setStatusMessage({ ok: res.ok, text: res.message });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveToDevice = async () => {
    if (!summary || busy) return;
    setBusy('SAVE');
    setStatusMessage(null);
    try {
      const res = await NativeShareService.saveRideCardToPhotos({
        viewShotRef,
        summary,
        points,
        riderName: riderDisplayName,
        hideEndpoints,
      });
      setStatusMessage({ ok: res.ok, text: res.message });
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.centerWrap}>
          <ActivityIndicator color={AeroColors.orange} size="large" />
          <Text style={styles.muted}>Preparing share card…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!ride || !summary) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.container}>
          <AppHeader title="SHARE RIDE" onBack={() => router.back()} />
          <AeroCard style={{ alignItems: 'center', gap: 10, paddingVertical: 24 }}>
            <Text style={styles.emptyTitle}>Ride Not Available</Text>
            <Text style={styles.muted}>Could not load recorded ride data to generate a share card.</Text>
            <OrangeButton title="Back to History" onPress={() => router.replace('/ride-history')} />
          </AeroCard>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <AppHeader
          title="SHARE RIDE"
          subtitle="Generate AeroPack Story Card"
          onBack={() => router.back()}
        />

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Live Rendered Share Card (captured as PNG) */}
          <ShareCardGenerator
            viewShotRef={viewShotRef}
            summary={summary}
            points={points}
            riderName={riderDisplayName}
            hideEndpoints={hideEndpoints}
          />

          {/* Privacy Controls */}
          <AeroCard>
            <View style={styles.privacyHeader}>
              <Shield size={15} color={AeroColors.orangeBright} />
              <Text style={styles.sectionTitle}>Privacy Settings</Text>
            </View>

            <View style={styles.toggleRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.toggleTitle}>Hide start & finish locations</Text>
                <Text style={styles.toggleSub}>
                  Protects your home location by masking endpoints and hiding start/finish pins.
                </Text>
              </View>
              <Switch
                value={hideEndpoints}
                onValueChange={handleToggleEndpoints}
                trackColor={{ false: AeroColors.divider, true: AeroColors.orangeBorder }}
                thumbColor={hideEndpoints ? AeroColors.orange : AeroColors.textMuted}
              />
            </View>

            <View style={styles.rowDivider} />

            <View style={styles.toggleRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.toggleTitle}>Hide rider name</Text>
                <Text style={styles.toggleSub}>
                  Removes your display name from the generated share card image.
                </Text>
              </View>
              <Switch
                value={hideRiderName}
                onValueChange={handleToggleRiderName}
                trackColor={{ false: AeroColors.divider, true: AeroColors.orangeBorder }}
                thumbColor={hideRiderName ? AeroColors.orange : AeroColors.textMuted}
              />
            </View>
          </AeroCard>

          {statusMessage ? (
            <View
              style={[
                styles.statusBanner,
                { borderColor: statusMessage.ok ? AeroColors.success : AeroColors.danger },
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  { color: statusMessage.ok ? AeroColors.success : AeroColors.danger },
                ]}
              >
                {statusMessage.text}
              </Text>
            </View>
          ) : null}

          <View style={styles.actionsCol}>
            <OrangeButton
              title={busy === 'SHARE' ? 'Generating PNG…' : 'Share Image'}
              disabled={busy !== null}
              icon={<Share2 size={17} color="#080A0B" />}
              onPress={handleShareImage}
            />
            <SecondaryButton
              title={busy === 'SAVE' ? 'Saving Image…' : 'Save Image to Device'}
              disabled={busy !== null}
              icon={<Download size={16} color={AeroColors.textPrimary} />}
              onPress={handleSaveToDevice}
            />
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 12, gap: 10 },
  scrollContent: { gap: 12, paddingBottom: 28 },
  centerWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  muted: { color: AeroColors.textSecondary, fontSize: 13, textAlign: 'center' },
  emptyTitle: { color: AeroColors.textPrimary, fontSize: 17, fontWeight: '900' },
  privacyHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { color: AeroColors.textPrimary, fontSize: 13.5, fontWeight: '900' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toggleTitle: { color: AeroColors.textPrimary, fontSize: 13, fontWeight: '800' },
  toggleSub: { color: AeroColors.textSecondary, fontSize: 11, lineHeight: 15 },
  rowDivider: { height: 1, backgroundColor: AeroColors.divider, marginVertical: 4 },
  statusBanner: {
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderRadius: AeroRadius.md,
    padding: 10,
  },
  statusText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  actionsCol: { gap: 8 },
});
