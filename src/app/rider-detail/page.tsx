'use client';

import React from 'react';
import { StyleSheet, Text, View } from 'react-native-web';
import { useAeroRouter, useQueryParams } from '@/navigation';
import { SafeAreaView } from '@/components/SafeAreaView';
import { AeroColors } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { AeroCard, AppHeader, StatCard, StatusBadge } from '@/components/aeropack/UiKit';

export default function RiderDetailScreen() {
  const router = useAeroRouter();
  const { userId } = useQueryParams<{ userId?: string }>();
  const { peloton, participants } = useAeroPack();

  const rider = peloton?.riders.find((r) => r.userId === userId) ?? peloton?.riders[0];
  const member = participants.find((p) => p.user_id === rider?.userId);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.container}>
        <AppHeader
          title="RIDER DETAIL"
          subtitle={rider?.fullName ?? 'Participant'}
          roleLabel={rider?.roleInRide ?? 'MEMBER'}
          onBack={() => router.back()}
        />

        {rider ? (
          <>
            <View style={styles.statsRow}>
              <StatCard label="Speed" value={rider.speedKmh} unit="km/h" accent={AeroColors.orange} />
              <StatCard label="Progress" value={Math.round(rider.routeProgressPct)} unit="%" />
            </View>

            <AeroCard>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Peloton Status</Text>
                <StatusBadge
                  label={rider.pelotonStatus}
                  tone={rider.pelotonStatus === 'SOS' ? 'red' : rider.pelotonStatus === 'FALLING_BEHIND' ? 'orange' : 'green'}
                />
              </View>
              <DetailRow label="GPS Freshness" value={`${rider.freshness}${rider.locationAgeSeconds !== null ? ` (${rider.locationAgeSeconds}s ago)` : ''}`} />
              <DetailRow label="Distance from Leader" value={`${rider.distanceFromLeaderM} m`} />
              <DetailRow label="Off-Route Offset" value={`${rider.distanceFromRouteM} m`} />
              <DetailRow label="Battery" value={rider.batteryPct !== null ? `${rider.batteryPct}%` : 'Not shared'} />
              <DetailRow label="Connectivity" value={rider.connectivity} />
              <DetailRow label="Position Source" value={rider.source ?? 'Unknown'} />
              <DetailRow label="Emergency Contact" value={member?.emergency_contact_phone ?? 'Not configured'} />
            </AeroCard>
          </>
        ) : (
          <AeroCard>
            <Text style={styles.label}>Rider not found in active peloton.</Text>
          </AeroCard>
        )}
      </View>
    </SafeAreaView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.val}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 6, gap: 10 },
  statsRow: { flexDirection: 'row', gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: AeroColors.divider,
  },
  label: { color: AeroColors.textSecondary, fontSize: 12.5, fontWeight: '700' },
  val: { color: AeroColors.textPrimary, fontSize: 13, fontWeight: '800' },
});
