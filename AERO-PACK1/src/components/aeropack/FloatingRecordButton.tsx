import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Pause, Play, RotateCcw } from 'lucide-react-native';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { useRideRecording } from '@/context/RideRecordingContext';
import { formatDurationHms } from '@/services/DistanceCalculationService';

export function FloatingRecordButtonDock() {
  const {
    state,
    elapsedSeconds,
    totalDistanceKm,
    recoverableRide,
  } = useRideRecording();

  const isRecording = state === 'RECORDING';
  const isPaused = state === 'PAUSED';
  const hasRecovery = Boolean(recoverableRide) && !isRecording && !isPaused;

  const accessibilityLabel = isRecording
    ? 'Open active ride recording (currently recording)'
    : isPaused
    ? 'Open paused ride recording'
    : 'Record ride';

  return (
    <View style={styles.dockContainer} pointerEvents="box-none">
      {/* Subtle live status pill shown beside/above only during an active or paused session */}
      {(isRecording || isPaused) ? (
        <Pressable
          onPress={() => router.push('/record')}
          style={[styles.livePill, isPaused && styles.livePillPaused]}
        >
          <View style={[styles.liveDot, isPaused && { backgroundColor: AeroColors.warning }]} />
          <Text style={styles.livePillText}>
            {isRecording ? 'REC' : 'PAUSED'} · {formatDurationHms(elapsedSeconds)} · {totalDistanceKm.toFixed(2)} km
          </Text>
        </Pressable>
      ) : hasRecovery ? (
        <Pressable onPress={() => router.push('/record')} style={styles.recoveryPill}>
          <RotateCcw size={11} color={AeroColors.warning} />
          <Text style={styles.recoveryPillText}>Unfinished ride — tap to recover</Text>
        </Pressable>
      ) : null}

      {/* Centered floating circular orange Record button (64dp) */}
      <Pressable
        onPress={() => router.push('/record')}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [
          styles.outerRing,
          isRecording && styles.outerRingRecording,
          isPaused && styles.outerRingPaused,
          pressed && styles.pressed,
        ]}
      >
        <View
          style={[
            styles.circleButton,
            isPaused && styles.circleButtonPaused,
          ]}
        >
          {isRecording ? (
            <Pause size={26} color="#080A0B" fill="#080A0B" />
          ) : (
            <Play
              size={26}
              color="#080A0B"
              fill="#080A0B"
              style={{ marginLeft: 3 }}
            />
          )}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  dockContainer: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingTop: 6,
    paddingBottom: 10,
    backgroundColor: AeroColors.background,
    gap: 5,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: AeroRadius.pill,
    backgroundColor: AeroColors.elevatedCard,
    borderWidth: 1,
    borderColor: AeroColors.orangeBorder,
  },
  livePillPaused: {
    borderColor: 'rgba(255, 194, 71, 0.5)',
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: AeroColors.orange,
  },
  livePillText: {
    color: AeroColors.textPrimary,
    fontSize: 10.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.3,
  },
  recoveryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: AeroRadius.pill,
    backgroundColor: AeroColors.warningMuted,
    borderWidth: 1,
    borderColor: 'rgba(255, 194, 71, 0.45)',
  },
  recoveryPillText: {
    color: AeroColors.warning,
    fontSize: 10.5,
    fontWeight: '800',
  },
  outerRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 122, 24, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 122, 24, 0.32)',
  },
  outerRingRecording: {
    backgroundColor: 'rgba(255, 122, 24, 0.24)',
    borderColor: AeroColors.orange,
    borderWidth: 1.5,
  },
  outerRingPaused: {
    backgroundColor: 'rgba(255, 194, 71, 0.18)',
    borderColor: AeroColors.warning,
    borderWidth: 1.5,
  },
  circleButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: AeroColors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#FF7A18',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.42,
        shadowRadius: 12,
      },
      android: {
        elevation: 10,
      },
      default: {
        boxShadow: '0 6px 20px rgba(255, 122, 24, 0.42)',
      },
    }),
  },
  circleButtonPaused: {
    backgroundColor: AeroColors.orangeBright,
  },
  pressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.92,
  },
});
