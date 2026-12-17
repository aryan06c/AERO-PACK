import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
} from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bell, Flag, MapPin, Menu, Users } from 'lucide-react-native';
import { AeroColors } from '@/constants/aeropack-theme';

export default function AppTabs() {
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <View style={styles.bottomBar}>
          <TabTrigger name="index" href="/" asChild>
            <TabButton label="Map" Icon={MapPin} />
          </TabTrigger>
          <TabTrigger name="group" href="/group" asChild>
            <TabButton label="Group" Icon={Users} />
          </TabTrigger>
          <TabTrigger name="checkpoints" href="/checkpoints" asChild>
            <TabButton label="Checkpoints" Icon={Flag} />
          </TabTrigger>
          <TabTrigger name="alerts" href="/alerts" asChild>
            <TabButton label="Alerts" Icon={Bell} />
          </TabTrigger>
          <TabTrigger name="more" href="/more" asChild>
            <TabButton label="More" Icon={Menu} />
          </TabTrigger>
        </View>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> &
  Pick<ComponentProps<typeof Pressable>, 'ref'> & {
    label: string;
    Icon: typeof MapPin;
  };

export function TabButton({ label, Icon, isFocused, ...props }: TabButtonProps) {
  const color = isFocused ? AeroColors.orange : AeroColors.textMuted;
  return (
    <Pressable {...props} style={({ pressed }) => [styles.tabItem, pressed && { opacity: 0.75 }]}>
      <Icon size={20} color={color} />
      <Text style={[styles.tabLabel, { color }]} numberOfLines={1}>
        {label}
      </Text>
      {isFocused ? <View style={styles.activeDot} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AeroColors.background,
  },
  slot: {
    flex: 1,
    backgroundColor: AeroColors.background,
  },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: AeroColors.secondaryBackground,
    borderTopWidth: 1,
    borderTopColor: AeroColors.divider,
    height: 64,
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
  activeDot: {
    position: 'absolute',
    top: 2,
    width: 18,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: AeroColors.orange,
  },
});
