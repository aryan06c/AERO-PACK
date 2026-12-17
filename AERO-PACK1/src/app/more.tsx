import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BatteryCharging,
  Bell,
  ChevronRight,
  Download,
  HelpCircle,
  Lock,
  LogOut,
  MapPin,
  Radio,
  Shield,
  User,
  Volume2,
} from 'lucide-react-native';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useAeroPack } from '@/context/AeroPackContext';
import { AppHeader, SecondaryButton } from '@/components/aeropack/UiKit';

export default function MoreSettingsScreen() {
  const { user, activeRide, wsConnected, isOfflineFallback, settings, routePackage, logout } = useAeroPack();
  const isLeader = user?.role === 'LEADER' || user?.role === 'ADMIN';

  const rows = [
    {
      key: 'offline',
      title: 'Offline Maps',
      sub: routePackage ? 'Package Ready' : 'Not Saved',
      Icon: Download,
      onPress: () => router.push({ pathname: '/settings-detail', params: { section: 'offline' } }),
    },
    {
      key: 'lobby',
      title: 'Ride Lobby',
      sub: activeRide ? `#${activeRide.ride_code}` : 'Join/Create',
      Icon: Radio,
      onPress: () => router.push('/lobby'),
    },
    ...(isLeader
      ? [
          {
            key: 'leader',
            title: 'Leader Control',
            sub: 'Peloton & Route',
            Icon: Shield,
            onPress: () => router.push('/leader'),
          },
        ]
      : []),
    {
      key: 'voice',
      title: 'Voice Guidance',
      sub: settings.voiceGuidance ? 'Enabled' : 'Muted',
      Icon: Volume2,
      onPress: () => router.push({ pathname: '/settings-detail', params: { section: 'voice' } }),
    },
    {
      key: 'battery',
      title: 'Battery Saver',
      sub: settings.batterySaver ? '90s Interval' : 'Normal 45s',
      Icon: BatteryCharging,
      onPress: () => router.push({ pathname: '/settings-detail', params: { section: 'battery' } }),
    },
    {
      key: 'location',
      title: 'Location Sharing',
      sub: settings.locationSharing ? 'Active' : 'Paused',
      Icon: MapPin,
      onPress: () => router.push({ pathname: '/settings-detail', params: { section: 'location' } }),
    },
    {
      key: 'privacy',
      title: 'Privacy & Data',
      sub: 'Ride-only scope',
      Icon: Lock,
      onPress: () => router.push({ pathname: '/settings-detail', params: { section: 'privacy' } }),
    },
    {
      key: 'notifications',
      title: 'Notifications',
      sub: settings.hazardAlerts ? 'Hazards ON' : 'Muted',
      Icon: Bell,
      onPress: () => router.push({ pathname: '/settings-detail', params: { section: 'notifications' } }),
    },
    {
      key: 'account',
      title: 'Account',
      sub: user?.fullName?.split(' ')[0] ?? 'Profile',
      Icon: User,
      onPress: () => router.push({ pathname: '/settings-detail', params: { section: 'account' } }),
    },
    {
      key: 'help',
      title: 'Help & Support',
      sub: 'Native Docs',
      Icon: HelpCircle,
      onPress: () => router.push({ pathname: '/settings-detail', params: { section: 'help' } }),
    },
  ];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.container}>
        <AppHeader
          title="MORE"
          subtitle={`${user?.fullName ?? 'Rider'} · ${user?.role ?? 'MEMBER'}`}
          connected={!isOfflineFallback && wsConnected}
        />

        {/* Compact 2-Column Icon Grid (Fits viewport with zero scroll) */}
        <View style={styles.grid}>
          {rows.map(({ key, title, sub, Icon, onPress }) => (
            <Pressable
              key={key}
              onPress={onPress}
              style={({ pressed }) => [styles.tile, pressed && { opacity: 0.78 }]}
            >
              <View style={styles.tileTop}>
                <View style={styles.iconBox}>
                  <Icon size={17} color={AeroColors.orangeBright} />
                </View>
                <ChevronRight size={14} color={AeroColors.textMuted} />
              </View>
              <View>
                <Text style={styles.tileTitle} numberOfLines={1}>{title}</Text>
                <Text style={styles.tileSub} numberOfLines={1}>{sub}</Text>
              </View>
            </Pressable>
          ))}
        </View>

        <SecondaryButton
          title="Log Out"
          danger
          icon={<LogOut size={16} color={AeroColors.danger} />}
          onPress={logout}
        />
      </View>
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
  grid: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignContent: 'space-evenly',
  },
  tile: {
    width: '48.5%',
    minHeight: 72,
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    paddingHorizontal: 11,
    paddingVertical: 9,
    justifyContent: 'space-between',
  },
  tileTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: AeroRadius.xs,
    backgroundColor: AeroColors.orangeMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: {
    color: AeroColors.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  tileSub: {
    color: AeroColors.textSecondary,
    fontSize: 10.5,
    fontWeight: '600',
  },
});
