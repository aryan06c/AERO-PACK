import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Crosshair, Maximize2, Satellite } from 'lucide-react-native';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import type { RecordedRoutePoint } from '@/services/DistanceCalculationService';

interface RecordedRouteMapProps {
  points: RecordedRoutePoint[];
  currentPosition?: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
  } | null;
  plannedCoordinates?: number[][]; // optional group ride route [lng, lat]
  followMode?: 'FOLLOW' | 'OVERVIEW';
  onToggleFollowMode?: (mode: 'FOLLOW' | 'OVERVIEW') => void;
  hideEndpoints?: boolean;
  isFinished?: boolean;
  compact?: boolean;
  statusBadgeLabel?: string;
  height?: number;
}

function getPrivacyDisplayPoints(
  points: RecordedRoutePoint[],
  hideEndpoints: boolean
): RecordedRoutePoint[] {
  if (!hideEndpoints || points.length < 12) return points;
  const trim = Math.max(1, Math.min(Math.floor(points.length * 0.08), 10));
  return points.slice(trim, points.length - trim);
}

export function RecordedRouteMap({
  points,
  currentPosition,
  plannedCoordinates,
  followMode = 'OVERVIEW',
  onToggleFollowMode,
  hideEndpoints = false,
  isFinished = false,
  compact = false,
  statusBadgeLabel,
  height,
}: RecordedRouteMapProps) {
  const vbWidth = compact ? 180 : 420;
  const vbHeight = compact ? 120 : 250;
  const pad = compact ? 14 : 26;

  const displayPoints = useMemo(
    () => getPrivacyDisplayPoints(points, hideEndpoints),
    [points, hideEndpoints]
  );

  const bounds = useMemo(() => {
    if (followMode === 'FOLLOW' && currentPosition) {
      return {
        minLat: currentPosition.latitude - 0.008,
        maxLat: currentPosition.latitude + 0.008,
        minLng: currentPosition.longitude - 0.011,
        maxLng: currentPosition.longitude + 0.011,
      };
    }

    const lats: number[] = [];
    const lngs: number[] = [];
    for (const p of displayPoints) {
      lats.push(p.latitude);
      lngs.push(p.longitude);
    }
    if (currentPosition && !isFinished) {
      lats.push(currentPosition.latitude);
      lngs.push(currentPosition.longitude);
    }

    if (lats.length === 0 && plannedCoordinates && plannedCoordinates.length > 0) {
      for (const c of plannedCoordinates) {
        lngs.push(c[0]);
        lats.push(c[1]);
      }
    }

    if (lats.length === 0 || lngs.length === 0) {
      return null;
    }

    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = Math.max(0.004, maxLat - minLat);
    const lngSpan = Math.max(0.004, maxLng - minLng);

    return {
      minLat: minLat - latSpan * 0.16,
      maxLat: maxLat + latSpan * 0.16,
      minLng: minLng - lngSpan * 0.16,
      maxLng: maxLng + lngSpan * 0.16,
    };
  }, [displayPoints, currentPosition, plannedCoordinates, followMode, isFinished]);

  const project = (lat: number, lng: number) => {
    if (!bounds) return { x: vbWidth / 2, y: vbHeight / 2 };
    const xRatio = (lng - bounds.minLng) / Math.max(0.0001, bounds.maxLng - bounds.minLng);
    const yRatio = (bounds.maxLat - lat) / Math.max(0.0001, bounds.maxLat - bounds.minLat);
    return {
      x: pad + xRatio * (vbWidth - pad * 2),
      y: pad + yRatio * (vbHeight - pad * 2),
    };
  };

  const recordedPoly = useMemo(() => {
    if (!bounds || displayPoints.length < 2) return '';
    return displayPoints
      .map((p) => {
        const pt = project(p.latitude, p.longitude);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');
  }, [bounds, displayPoints]);

  const plannedPoly = useMemo(() => {
    if (!bounds || !plannedCoordinates || plannedCoordinates.length < 2 || compact) return '';
    return plannedCoordinates
      .map((c) => {
        const pt = project(c[1], c[0]);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');
  }, [bounds, plannedCoordinates, compact]);

  const startPt =
    bounds && !hideEndpoints && displayPoints.length >= 1
      ? project(displayPoints[0].latitude, displayPoints[0].longitude)
      : null;

  const finishPt =
    bounds && isFinished && !hideEndpoints && displayPoints.length >= 2
      ? project(
          displayPoints[displayPoints.length - 1].latitude,
          displayPoints[displayPoints.length - 1].longitude
        )
      : null;

  const livePt =
    bounds && currentPosition && !isFinished
      ? project(currentPosition.latitude, currentPosition.longitude)
      : null;

  return (
    <View style={[styles.wrapper, height !== undefined && { height, flex: undefined }]}>
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        preserveAspectRatio="xMidYMid slice"
      >
        <Rect x={0} y={0} width={vbWidth} height={vbHeight} fill="#0B0E11" />

        {/* Subtle topographic grid */}
        {[1, 2, 3, 4].map((i) => (
          <Line
            key={`gx-${i}`}
            x1={(vbWidth / 5) * i}
            y1={0}
            x2={(vbWidth / 5) * i}
            y2={vbHeight}
            stroke="#161C21"
            strokeWidth={compact ? 0.7 : 1}
          />
        ))}
        {[1, 2, 3].map((i) => (
          <Line
            key={`gy-${i}`}
            x1={0}
            y1={(vbHeight / 4) * i}
            x2={vbWidth}
            y2={(vbHeight / 4) * i}
            stroke="#161C21"
            strokeWidth={compact ? 0.7 : 1}
          />
        ))}

        {/* Optional group ride reference route (dashed muted line) */}
        {plannedPoly ? (
          <Polyline
            points={plannedPoly}
            fill="none"
            stroke="#364149"
            strokeWidth={2.2}
            strokeDasharray="6,6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {/* Actual recorded GPS route (glowing orange polyline) */}
        {recordedPoly ? (
          <>
            <Polyline
              points={recordedPoly}
              fill="none"
              stroke="rgba(255, 122, 24, 0.25)"
              strokeWidth={compact ? 6 : 11}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Polyline
              points={recordedPoly}
              fill="none"
              stroke={AeroColors.orange}
              strokeWidth={compact ? 2.8 : 4.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : null}

        {/* Start Marker */}
        {startPt ? (
          <>
            <Circle
              cx={startPt.x}
              cy={startPt.y}
              r={compact ? 3.5 : 6}
              fill={AeroColors.success}
              stroke="#080A0B"
              strokeWidth={compact ? 1 : 2}
            />
            {!compact ? (
              <SvgText
                x={startPt.x}
                y={startPt.y - 10}
                fill={AeroColors.success}
                fontSize={9}
                fontWeight="800"
                textAnchor="middle"
              >
                START
              </SvgText>
            ) : null}
          </>
        ) : null}

        {/* Finish Marker */}
        {finishPt ? (
          <>
            <Circle
              cx={finishPt.x}
              cy={finishPt.y}
              r={compact ? 3.5 : 6.5}
              fill={AeroColors.danger}
              stroke="#080A0B"
              strokeWidth={compact ? 1 : 2}
            />
            {!compact ? (
              <SvgText
                x={finishPt.x}
                y={finishPt.y - 10}
                fill={AeroColors.danger}
                fontSize={9}
                fontWeight="800"
                textAnchor="middle"
              >
                FINISH
              </SvgText>
            ) : null}
          </>
        ) : null}

        {/* Current Rider Position Marker */}
        {livePt ? (
          <>
            <Circle
              cx={livePt.x}
              cy={livePt.y}
              r={compact ? 7 : 18}
              fill="rgba(255, 122, 24, 0.18)"
            />
            <Circle
              cx={livePt.x}
              cy={livePt.y}
              r={compact ? 3.8 : 7.5}
              fill={AeroColors.orange}
              stroke="#FFFFFF"
              strokeWidth={compact ? 1 : 2.4}
            />
          </>
        ) : null}
      </Svg>

      {/* No GPS coordinates yet (never fake routes!) */}
      {!recordedPoly && !livePt ? (
        <View style={styles.emptyOverlay}>
          {!compact ? <Satellite size={20} color={AeroColors.textMuted} /> : null}
          <Text style={[styles.emptyText, compact && { fontSize: 9 }]}>
            {compact ? 'NO GPS TRACE' : 'Waiting for real GPS coordinates…'}
          </Text>
        </View>
      ) : null}

      {/* Top status badge & controls for full map */}
      {!compact && statusBadgeLabel ? (
        <View style={styles.topLeftBadge}>
          <Text style={styles.topLeftBadgeText}>{statusBadgeLabel}</Text>
        </View>
      ) : null}

      {!compact && onToggleFollowMode ? (
        <View style={styles.controlsOverlay}>
          <Pressable
            onPress={() => onToggleFollowMode('FOLLOW')}
            style={[styles.ctrlBtn, followMode === 'FOLLOW' && styles.ctrlBtnActive]}
            accessibilityLabel="Follow current rider position"
          >
            <Crosshair size={14} color={followMode === 'FOLLOW' ? '#080A0B' : AeroColors.textPrimary} />
          </Pressable>
          <Pressable
            onPress={() => onToggleFollowMode('OVERVIEW')}
            style={[styles.ctrlBtn, followMode === 'OVERVIEW' && styles.ctrlBtnActive]}
            accessibilityLabel="Fit entire recorded route"
          >
            <Maximize2 size={14} color={followMode === 'OVERVIEW' ? '#080A0B' : AeroColors.textPrimary} />
          </Pressable>
        </View>
      ) : null}

      {!compact && hideEndpoints && displayPoints.length >= 2 ? (
        <View style={styles.privacyBadge}>
          <Text style={styles.privacyBadgeText}>START / FINISH HIDDEN</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    borderRadius: AeroRadius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: AeroColors.divider,
    backgroundColor: '#0B0E11',
    position: 'relative',
  },
  emptyOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    pointerEvents: 'none',
  },
  emptyText: {
    color: AeroColors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  topLeftBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: AeroRadius.pill,
    backgroundColor: 'rgba(17, 21, 24, 0.9)',
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  topLeftBadgeText: {
    color: AeroColors.orangeLight,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  controlsOverlay: {
    position: 'absolute',
    top: 8,
    right: 8,
    gap: 6,
  },
  ctrlBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(17, 21, 24, 0.9)',
    borderWidth: 1,
    borderColor: AeroColors.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnActive: {
    backgroundColor: AeroColors.orange,
    borderColor: AeroColors.orange,
  },
  privacyBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: AeroRadius.pill,
    backgroundColor: 'rgba(8, 10, 11, 0.85)',
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  privacyBadgeText: {
    color: AeroColors.textSecondary,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
