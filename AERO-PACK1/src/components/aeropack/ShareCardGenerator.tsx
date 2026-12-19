import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect } from 'react-native-svg';
import ViewShot, { type ViewShotRef } from 'react-native-view-shot';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { formatDurationHms, type RecordedRoutePoint } from '@/services/DistanceCalculationService';
import type { ComputedRideSummary } from '@/services/RideSummaryService';

interface ShareCardGeneratorProps {
  viewShotRef: React.RefObject<ViewShotRef | null>;
  summary: ComputedRideSummary;
  points: RecordedRoutePoint[];
  riderName: string | null;
  hideEndpoints: boolean;
}

function getDisplayPoints(points: RecordedRoutePoint[], hideEndpoints: boolean): RecordedRoutePoint[] {
  if (!hideEndpoints || points.length < 12) return points;
  const trim = Math.max(1, Math.min(Math.floor(points.length * 0.08), 10));
  return points.slice(trim, points.length - trim);
}

export function ShareCardGenerator({
  viewShotRef,
  summary,
  points,
  riderName,
  hideEndpoints,
}: ShareCardGeneratorProps) {
  const width = 320;
  const height = 160;
  const pad = 20;
  const displayPoints = getDisplayPoints(points, hideEndpoints);

  let poly = '';
  let startPt: { x: number; y: number } | null = null;
  let endPt: { x: number; y: number } | null = null;

  if (displayPoints.length >= 2) {
    const lats = displayPoints.map((p) => p.latitude);
    const lngs = displayPoints.map((p) => p.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const project = (lat: number, lng: number) => ({
      x: pad + ((lng - minLng) / Math.max(0.0001, maxLng - minLng)) * (width - pad * 2),
      y: pad + ((maxLat - lat) / Math.max(0.0001, maxLat - minLat)) * (height - pad * 2),
    });

    poly = displayPoints
      .map((pt) => {
        const p = project(pt.latitude, pt.longitude);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');

    startPt = project(displayPoints[0].latitude, displayPoints[0].longitude);
    endPt = project(displayPoints[displayPoints.length - 1].latitude, displayPoints[displayPoints.length - 1].longitude);
  }

  return (
    <ViewShot ref={viewShotRef} options={{ format: 'png', quality: 1, result: 'tmpfile' }}>
      <View style={styles.card}>
        <View style={styles.brandRow}>
          <View style={styles.brandLeft}>
            <View style={styles.accentBar} />
            <Text style={styles.brandName}>AEROPACK</Text>
          </View>
          <Text style={styles.dateText}>{new Date(summary.startTime).toLocaleDateString()}</Text>
        </View>

        {riderName ? <Text style={styles.riderName}>{riderName}</Text> : null}

        <View style={styles.mapFrame}>
          <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
            <Rect x={0} y={0} width={width} height={height} fill="#080A0B" rx={12} />
            {[1, 2, 3].map((i) => (
              <Line
                key={`gx-${i}`}
                x1={(width / 4) * i}
                y1={0}
                x2={(width / 4) * i}
                y2={height}
                stroke="#14191E"
                strokeWidth={1}
              />
            ))}
            {[1, 2].map((i) => (
              <Line
                key={`gy-${i}`}
                x1={0}
                y1={(height / 3) * i}
                x2={width}
                y2={(height / 3) * i}
                stroke="#14191E"
                strokeWidth={1}
              />
            ))}
            {poly ? (
              <>
                <Polyline
                  points={poly}
                  fill="none"
                  stroke="rgba(255, 122, 24, 0.25)"
                  strokeWidth={9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Polyline
                  points={poly}
                  fill="none"
                  stroke={AeroColors.orange}
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            ) : null}
            {!hideEndpoints && startPt ? (
              <Circle cx={startPt.x} cy={startPt.y} r={5} fill={AeroColors.success} stroke="#080A0B" strokeWidth={1.5} />
            ) : null}
            {!hideEndpoints && endPt ? (
              <Circle cx={endPt.x} cy={endPt.y} r={5} fill={AeroColors.danger} stroke="#080A0B" strokeWidth={1.5} />
            ) : null}
          </Svg>
          {displayPoints.length < 2 ? (
            <Text style={styles.noPointsText}>GPS Route Trace</Text>
          ) : hideEndpoints ? (
            <Text style={styles.privacyTag}>START/FINISH HIDDEN</Text>
          ) : null}
        </View>

        <View style={styles.heroDistBlock}>
          <Text style={styles.label}>TOTAL DISTANCE</Text>
          <Text style={styles.distValue}>{summary.totalDistanceKm.toFixed(2)} KM</Text>
        </View>

        <View style={styles.statsGrid}>
          <View style={styles.statCell}>
            <Text style={styles.label}>DURATION</Text>
            <Text style={styles.statVal}>{formatDurationHms(summary.activeDurationSec)}</Text>
          </View>
          <View style={styles.statCell}>
            <Text style={styles.label}>AVG SPEED</Text>
            <Text style={styles.statVal}>{summary.averageSpeedKmh.toFixed(1)} km/h</Text>
          </View>
        </View>

        {(summary.maximumSpeedKmh !== null || summary.elevationGainM !== null) ? (
          <View style={styles.statsGrid}>
            {summary.maximumSpeedKmh !== null ? (
              <View style={styles.statCell}>
                <Text style={styles.label}>MAX SPEED</Text>
                <Text style={styles.statValSmall}>{summary.maximumSpeedKmh.toFixed(1)} km/h</Text>
              </View>
            ) : null}
            {summary.elevationGainM !== null ? (
              <View style={styles.statCell}>
                <Text style={styles.label}>ELEV GAIN</Text>
                <Text style={styles.statValSmall}>{summary.elevationGainM} m</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.footerRow}>
          <Text style={styles.tagline}>Ride Together. Stay Connected.</Text>
          <Text style={styles.rideTitleSmall} numberOfLines={1}>{summary.title}</Text>
        </View>
      </View>
    </ViewShot>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: AeroColors.secondaryBackground,
    borderRadius: AeroRadius.lg,
    borderWidth: 1,
    borderColor: AeroColors.orangeBorder,
    padding: 16,
    gap: 10,
  },
  brandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  accentBar: { width: 5, height: 20, borderRadius: 3, backgroundColor: AeroColors.orange },
  brandName: { color: AeroColors.textPrimary, fontSize: 16, fontWeight: '900', letterSpacing: 1.5 },
  dateText: { color: AeroColors.textSecondary, fontSize: 12, fontWeight: '700' },
  riderName: { color: AeroColors.orangeBright, fontSize: 13, fontWeight: '800' },
  mapFrame: {
    borderRadius: AeroRadius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: AeroColors.divider,
    backgroundColor: '#080A0B',
    position: 'relative',
    justifyContent: 'center',
  },
  noPointsText: {
    position: 'absolute',
    alignSelf: 'center',
    color: AeroColors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  privacyTag: {
    position: 'absolute',
    bottom: 6,
    right: 8,
    color: AeroColors.textMuted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
    backgroundColor: 'rgba(8, 10, 11, 0.82)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  heroDistBlock: { gap: 2 },
  label: { color: AeroColors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  distValue: { color: AeroColors.orange, fontSize: 36, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statsGrid: { flexDirection: 'row', gap: 12 },
  statCell: { flex: 1, gap: 2 },
  statVal: { color: AeroColors.textPrimary, fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statValSmall: { color: AeroColors.textSecondary, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: AeroColors.divider,
    paddingTop: 8,
  },
  tagline: { color: AeroColors.textMuted, fontSize: 10.5, fontWeight: '700' },
  rideTitleSmall: { color: AeroColors.textSecondary, fontSize: 10.5, fontWeight: '700', maxWidth: '50%' },
});
