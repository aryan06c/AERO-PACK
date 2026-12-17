import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AeroColors } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { AeroCard, AppHeader, OrangeButton, SecondaryButton, StatusBadge } from '@/components/aeropack/UiKit';

export default function SettingsDetailScreen() {
  const { section = 'offline' } = useLocalSearchParams<{ section?: string }>();
  const {
    user,
    activeRide,
    routePackage,
    downloadProgress,
    pendingSyncCount,
    lastSyncAt,
    settings,
    adaptiveSchedule,
    toggleSetting,
    downloadOfflineRoute,
    flushOfflineQueue,
  } = useAeroPack();

  const titleMap: Record<string, string> = {
    offline: 'OFFLINE MAPS & SYNC',
    voice: 'VOICE GUIDANCE',
    battery: 'BATTERY OPTIMIZATION',
    location: 'LOCATION SHARING',
    privacy: 'PRIVACY & DATA',
    notifications: 'NOTIFICATIONS',
    account: 'ACCOUNT & PROFILE',
    help: 'HELP & NATIVE SETUP',
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.container}>
        <AppHeader
          title={titleMap[section] || 'SETTINGS'}
          subtitle={activeRide ? `#${activeRide.ride_code}` : 'AeroPack'}
          onBack={() => router.back()}
        />

        {section === 'offline' ? (
          <AeroCard>
            <View style={styles.rowBetween}>
              <Text style={styles.title}>Offline Route Package</Text>
              <StatusBadge label={routePackage ? 'READY' : 'NOT SAVED'} tone={routePackage ? 'green' : 'amber'} />
            </View>
            <Text style={styles.body}>
              {routePackage?.route
                ? `Saved v${routePackage.route.versionNumber} (${(routePackage.route.packageSizeBytes / 1024).toFixed(1)} KB, checksum ${routePackage.route.checksum}).`
                : 'Download route geometry, turn cues, checkpoints, and hazards for zero-connectivity riding.'}
            </Text>
            <Text style={styles.muted}>Pending queued offline events: {pendingSyncCount}</Text>
            <Text style={styles.muted}>Last sync: {lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString() : 'Not yet synced'}</Text>
            <OrangeButton
              title={downloadProgress !== null ? `Downloading ${downloadProgress}%...` : 'Download / Refresh Package'}
              onPress={downloadOfflineRoute}
            />
            <SecondaryButton title="Flush Offline Event Queue Now" onPress={() => flushOfflineQueue()} />
          </AeroCard>
        ) : null}

        {section === 'voice' ? (
          <AeroCard>
            <ToggleRow
              label="Voice Guidance (Native TTS)"
              sub="Speaks hazards, navigation cues, and SOS acknowledgements."
              value={settings.voiceGuidance}
              onToggle={() => toggleSetting('voiceGuidance')}
            />
            <ToggleRow
              label="Leader Voice Broadcasts"
              sub="Automatically speak Ride Leader announcements."
              value={settings.leaderBroadcastVoice}
              onToggle={() => toggleSetting('leaderBroadcastVoice')}
            />
          </AeroCard>
        ) : null}

        {section === 'battery' ? (
          <AeroCard>
            <ToggleRow
              label="Battery Saver GPS Mode"
              sub="Adjusts GPS sampling to 90s / 60m filter instead of 45s normal cadence."
              value={settings.batterySaver}
              onToggle={() => toggleSetting('batterySaver')}
            />
            <Text style={styles.muted}>
              Active schedule: {adaptiveSchedule.mode} ({adaptiveSchedule.intervalSeconds}s / {adaptiveSchedule.distanceFilterMeters}m). Note: actual battery savings depend on real Android/iOS device testing.
            </Text>
          </AeroCard>
        ) : null}

        {section === 'location' || section === 'privacy' ? (
          <AeroCard>
            <ToggleRow
              label="Share Ride Location"
              sub="Visible only to authorized participants during active rides. Stops automatically when the ride ends."
              value={settings.locationSharing}
              onToggle={() => toggleSetting('locationSharing')}
            />
            <ToggleRow
              label="Minimal Telemetry Mode"
              sub="Reduces non-essential diagnostic metadata."
              value={settings.privacyMinimalTelemetry}
              onToggle={() => toggleSetting('privacyMinimalTelemetry')}
            />
          </AeroCard>
        ) : null}

        {section === 'notifications' ? (
          <AeroCard>
            <ToggleRow
              label="Road Hazard & Separation Alerts"
              sub="Prioritizes critical road damage, sharp turns, and peloton splits."
              value={settings.hazardAlerts}
              onToggle={() => toggleSetting('hazardAlerts')}
            />
          </AeroCard>
        ) : null}

        {section === 'account' ? (
          <AeroCard>
            <Text style={styles.title}>{user?.fullName}</Text>
            <Text style={styles.body}>Role: {user?.role}</Text>
            <Text style={styles.muted}>Email: {user?.email ?? 'None'}</Text>
            <Text style={styles.muted}>Phone: {user?.phone ?? 'None'}</Text>
            <Text style={styles.muted}>Emergency Contact: {user?.emergencyContactPhone ?? 'Not configured'}</Text>
          </AeroCard>
        ) : null}

        {section === 'help' ? (
          <AeroCard>
            <Text style={styles.title}>Native Mobile Capabilities & Docs</Text>
            <Text style={styles.body}>
              • Background GPS (`expo-task-manager`), Bluetooth Low Energy proximity, and Mapbox native offline vector tiles require an Android/iOS EAS development build (`npx expo run:android|ios`) and cannot run inside a desktop web browser.
            </Text>
            <Text style={styles.body}>
              • In web preview, AeroPack clearly labels simulated route steps as DEMO SIMULATED and never reports offline SOS events as acknowledged without server confirmation.
            </Text>
          </AeroCard>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function ToggleRow({
  label,
  sub,
  value,
  onToggle,
}: {
  label: string;
  sub: string;
  value: boolean;
  onToggle: () => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.title}>{label}</Text>
        <Text style={styles.muted}>{sub}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onToggle}
        trackColor={{ false: AeroColors.elevatedCard, true: AeroColors.orangeBorder }}
        thumbColor={value ? AeroColors.orange : AeroColors.textMuted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AeroColors.background },
  container: { flex: 1, paddingHorizontal: 14, paddingTop: 6, gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: AeroColors.divider,
  },
  title: { color: AeroColors.textPrimary, fontSize: 14.5, fontWeight: '800' },
  body: { color: AeroColors.textSecondary, fontSize: 13, lineHeight: 19 },
  muted: { color: AeroColors.textMuted, fontSize: 12, lineHeight: 17 },
});
