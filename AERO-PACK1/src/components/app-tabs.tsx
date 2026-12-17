import { Tabs } from 'expo-router';
import { Bell, Flag, MapPin, Menu, Users } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AeroColors } from '@/constants/aeropack-theme';

export default function AppTabs() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: AeroColors.background },
        tabBarStyle: {
          backgroundColor: AeroColors.secondaryBackground,
          borderTopColor: AeroColors.divider,
          borderTopWidth: 1,
          height: 60 + Math.max(0, insets.bottom),
          paddingBottom: Math.max(8, insets.bottom),
          paddingTop: 6,
        },
        tabBarActiveTintColor: AeroColors.orange,
        tabBarInactiveTintColor: AeroColors.textMuted,
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '800',
          letterSpacing: 0.2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Map',
          tabBarIcon: ({ color, size }) => <MapPin size={size - 1} color={color} />,
        }}
      />
      <Tabs.Screen
        name="group"
        options={{
          title: 'Group',
          tabBarIcon: ({ color, size }) => <Users size={size - 1} color={color} />,
        }}
      />
      <Tabs.Screen
        name="checkpoints"
        options={{
          title: 'Checkpoints',
          tabBarIcon: ({ color, size }) => <Flag size={size - 1} color={color} />,
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'Alerts',
          tabBarIcon: ({ color, size }) => <Bell size={size - 1} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => <Menu size={size - 1} color={color} />,
        }}
      />

      {/* Secondary routes (hidden from bottom nav, navigated via push/back) */}
      <Tabs.Screen name="lobby" options={{ href: null }} />
      <Tabs.Screen name="leader" options={{ href: null }} />
      <Tabs.Screen name="leaderboard" options={{ href: null }} />
      <Tabs.Screen name="rider-detail" options={{ href: null }} />
      <Tabs.Screen name="settings-detail" options={{ href: null }} />
      <Tabs.Screen name="map" options={{ href: null }} />
      <Tabs.Screen name="explore" options={{ href: null }} />
    </Tabs>
  );
}
