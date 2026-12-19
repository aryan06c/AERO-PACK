import { Tabs } from 'expo-router';
import { Bell, Flag, MapPin, Menu, Users } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AeroColors } from '@/constants/aeropack-theme';
import { FloatingRecordButtonDock } from '@/components/aeropack/FloatingRecordButton';

const MAIN_TAB_NAMES = ['index', 'group', 'checkpoints', 'alerts', 'more'] as const;

const TAB_META: Record<
  (typeof MAIN_TAB_NAMES)[number],
  { label: string; Icon: typeof MapPin }
> = {
  index: { label: 'Map', Icon: MapPin },
  group: { label: 'Group', Icon: Users },
  checkpoints: { label: 'Checkpoints', Icon: Flag },
  alerts: { label: 'Alerts', Icon: Bell },
  more: { label: 'More', Icon: Menu },
};

type CustomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

function AeroTabBarWithFloatingRecord({ state, emitter, navigateToTab, insets }: CustomTabBarProps) {
  const safeInsets = useSafeAreaInsets();
  const activeRouteName = state.routes[state.index]?.name ?? 'index';
  const showFloatingRecord = activeRouteName === 'index';
  const bottomPad = Math.max(8, insets?.bottom ?? safeInsets.bottom);

  return (
    <View style={styles.footerWrapper}>
      {/* Floating Record Ride button — rendered ONLY on the Map screen (index) */}
      {showFloatingRecord ? <FloatingRecordButtonDock /> : null}

      {/* Fixed 5-item bottom navigation bar at very bottom */}
      <View style={[styles.bottomBar, { height: 60 + bottomPad, paddingBottom: bottomPad }]}>
        {MAIN_TAB_NAMES.map((name) => {
          const route = state.routes.find((r) => r.name === name);
          if (!route) return null;
          const isFocused = state.routes[state.index]?.name === name;
          const { label, Icon } = TAB_META[name];
          const color = isFocused ? AeroColors.orange : AeroColors.textMuted;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const onLongPress = () => {
            emitter.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [styles.tabItem, pressed && { opacity: 0.75 }]}
            >
              {isFocused ? <View style={styles.activeIndicator} /> : null}
              <Icon size={20} color={color} />
              <Text style={[styles.tabLabel, { color }]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function AeroAppTabs() {
  return (
    <Tabs
      backBehavior="history"
      tabBar={(props) => <AeroTabBarWithFloatingRecord {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: AeroColors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Map' }} />
      <Tabs.Screen name="group" options={{ title: 'Group' }} />
      <Tabs.Screen name="checkpoints" options={{ title: 'Checkpoints' }} />
      <Tabs.Screen name="alerts" options={{ title: 'Alerts' }} />
      <Tabs.Screen name="more" options={{ title: 'More' }} />

      {/* Ride Recording secondary screens (hidden from bottom nav) */}
      <Tabs.Screen name="record" options={{ href: null }} />
      <Tabs.Screen name="ride-summary" options={{ href: null }} />
      <Tabs.Screen name="ride-history" options={{ href: null }} />
      <Tabs.Screen name="share-ride" options={{ href: null }} />

      {/* Existing secondary routes (hidden from bottom nav) */}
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

const styles = StyleSheet.create({
  footerWrapper: {
    backgroundColor: AeroColors.background,
  },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: AeroColors.secondaryBackground,
    borderTopColor: AeroColors.divider,
    borderTopWidth: 1,
    paddingTop: 6,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabItem: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    position: 'relative',
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  activeIndicator: {
    position: 'absolute',
    top: -6,
    width: 22,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: AeroColors.orange,
  },
});
