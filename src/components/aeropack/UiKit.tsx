import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native-web';
import { ChevronLeft, ShieldAlert, Wifi, WifiOff } from 'lucide-react';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';

export function AeroCard({ children, style }: { children: React.ReactNode; style?: React.ComponentProps<typeof View>['style'] }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function StatusBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'orange' | 'green' | 'amber' | 'red' | 'neutral';
}) {
  const palette =
    tone === 'orange'
      ? { bg: AeroColors.orangeMuted, fg: AeroColors.orangeBright, border: AeroColors.orangeBorder }
      : tone === 'green'
      ? { bg: AeroColors.successMuted, fg: AeroColors.success, border: 'rgba(57,199,122,0.4)' }
      : tone === 'amber'
      ? { bg: AeroColors.warningMuted, fg: AeroColors.warning, border: 'rgba(255,194,71,0.42)' }
      : tone === 'red'
      ? { bg: AeroColors.dangerMuted, fg: AeroColors.danger, border: 'rgba(255,69,69,0.45)' }
      : { bg: AeroColors.elevatedCard, fg: AeroColors.textSecondary, border: AeroColors.divider };

  return (
    <View style={[styles.badge, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Text style={[styles.badgeText, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function StatCard({
  label,
  value,
  unit,
  accent = AeroColors.textPrimary,
}: {
  label: string;
  value: string | number;
  unit?: string;
  accent?: string;
}) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.statValRow}>
        <Text style={[styles.statValue, { color: accent }]} numberOfLines={1}>
          {value}
        </Text>
        {unit ? <Text style={styles.statUnit}>{unit}</Text> : null}
      </View>
    </View>
  );
}

export function OrangeButton({
  title,
  onPress,
  disabled = false,
  compact = false,
  icon,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  compact?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.primaryBtn,
        compact && styles.btnCompact,
        { opacity: disabled ? 0.45 : pressed ? 0.84 : 1 },
      ]}
    >
      {icon}
      <Text style={[styles.primaryBtnText, compact && styles.btnTextCompact]}>{title}</Text>
    </Pressable>
  );
}

export function SecondaryButton({
  title,
  onPress,
  disabled = false,
  compact = false,
  danger = false,
  icon,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  compact?: boolean;
  danger?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.secondaryBtn,
        compact && styles.btnCompact,
        danger && { borderColor: 'rgba(255,69,69,0.5)', backgroundColor: AeroColors.dangerMuted },
        { opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
      ]}
    >
      {icon}
      <Text style={[styles.secondaryBtnText, compact && styles.btnTextCompact, danger && { color: AeroColors.danger }]}>
        {title}
      </Text>
    </Pressable>
  );
}

export function AppHeader({
  title,
  subtitle,
  connected,
  roleLabel,
  onBack,
  rightAction,
}: {
  title: string;
  subtitle?: string;
  connected?: boolean;
  roleLabel?: string;
  onBack?: () => void;
  rightAction?: React.ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        {onBack ? (
          <Pressable onPress={onBack} style={styles.backBtn} accessibilityLabel="Go back">
            <ChevronLeft size={20} color={AeroColors.textPrimary} />
          </Pressable>
        ) : (
          <View style={styles.logoDot} />
        )}
        <View style={{ flex: 1 }}>
          <View style={styles.headerTitleRow}>
            <Text style={styles.headerBrand} numberOfLines={1}>
              {title}
            </Text>
            {roleLabel ? <StatusBadge label={roleLabel} tone="orange" /> : null}
          </View>
          {subtitle ? (
            <Text style={styles.headerSub} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.headerRight}>
        {connected !== undefined ? (
          <View style={styles.connPill}>
            {connected ? (
              <Wifi size={12} color={AeroColors.success} />
            ) : (
              <WifiOff size={12} color={AeroColors.warning} />
            )}
            <Text style={[styles.connText, { color: connected ? AeroColors.success : AeroColors.warning }]}>
              {connected ? 'CONNECTED' : 'OFFLINE'}
            </Text>
          </View>
        ) : null}
        {rightAction}
      </View>
    </View>
  );
}

export function CompactBottomSheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable style={styles.sheetCard} onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <Pressable onPress={onClose} style={styles.sheetCloseBtn}>
              <Text style={styles.sheetCloseText}>Close</Text>
            </Pressable>
          </View>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function SosConfirmModal({
  visible,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.confirmBackdrop}>
        <View style={styles.confirmCard}>
          <View style={styles.confirmIconWrap}>
            <ShieldAlert size={28} color={AeroColors.danger} />
          </View>
          <Text style={styles.confirmTitle}>Trigger Emergency SOS?</Text>
          <Text style={styles.confirmBody}>
            This sends your GPS coordinates to the Ride Leader and assigns the closest responder. If offline, SOS is saved locally as Pending Offline.
          </Text>
          <View style={styles.confirmBtns}>
            <View style={{ flex: 1 }}>
              <SecondaryButton title="Cancel" onPress={onCancel} />
            </View>
            <Pressable onPress={onConfirm} style={styles.confirmSosBtn}>
              <Text style={styles.confirmSosText}>SEND SOS</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    padding: 12,
    gap: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: AeroRadius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statCard: {
    flex: 1,
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.md,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
  },
  statLabel: {
    color: AeroColors.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  statValRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  statUnit: {
    color: AeroColors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  primaryBtn: {
    minHeight: 46,
    borderRadius: AeroRadius.md,
    backgroundColor: AeroColors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    color: '#080A0B',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  secondaryBtn: {
    minHeight: 46,
    borderRadius: AeroRadius.md,
    backgroundColor: AeroColors.elevatedCard,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    color: AeroColors.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  btnCompact: {
    minHeight: 42,
    paddingHorizontal: 12,
  },
  btnTextCompact: {
    fontSize: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 6,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.card,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoDot: {
    width: 10,
    height: 28,
    borderRadius: 5,
    backgroundColor: AeroColors.orange,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerBrand: {
    color: AeroColors.textPrimary,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  headerSub: {
    color: AeroColors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  connPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: AeroColors.secondaryBackground,
    borderWidth: 1,
    borderColor: AeroColors.divider,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: AeroRadius.pill,
  },
  connText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: AeroColors.secondaryBackground,
    borderTopLeftRadius: AeroRadius.xl,
    borderTopRightRadius: AeroRadius.xl,
    borderTopWidth: 1,
    borderColor: AeroColors.divider,
    padding: 16,
    paddingBottom: 28,
    gap: 12,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: AeroColors.divider,
    alignSelf: 'center',
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sheetTitle: {
    color: AeroColors.textPrimary,
    fontSize: 16,
    fontWeight: '900',
  },
  sheetCloseBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: AeroRadius.sm,
    backgroundColor: AeroColors.elevatedCard,
  },
  sheetCloseText: {
    color: AeroColors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    padding: 20,
  },
  confirmCard: {
    backgroundColor: AeroColors.card,
    borderRadius: AeroRadius.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,69,69,0.55)',
    padding: 20,
    gap: 12,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
  },
  confirmIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: AeroColors.dangerMuted,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  confirmTitle: {
    color: AeroColors.textPrimary,
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  confirmBody: {
    color: AeroColors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  confirmBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  confirmSosBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: AeroRadius.md,
    backgroundColor: AeroColors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmSosText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
});
