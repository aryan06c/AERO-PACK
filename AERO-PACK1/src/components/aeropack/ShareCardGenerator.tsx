import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polyline, Rect } from 'react-native-svg';
import ViewShot from 'react-native-view-shot';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import { formatDurationHms, type RecordedRoutePoint } from '@/services/DistanceCalculationService';
import type { ComputedRideSummary } from '@/services/RideSummaryService';

interface ShareCardGeneratorProps {
  viewShotRef: React.RefObject<ViewShot | null>;
  summary: ComputedRideSummary;
  points: RecordedRoutePoint[];
  riderName: string | null;
  hideEndpoints: boolean;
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

  let poly = '';
  let startPt: { x: number; y: number } | null = null;
  let endPt: { x: number; y: number } | null = null;

  if (points.length >= 2) {
    const lats = points.map((p) => p.latitude);
    const lngs = points.map((p) => p.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const project = (lat: number, lng: number) => ({
      x: pad + ((lng - minLng) / Math.max(0.0001, maxLng - minLng)) * (width - pad * 2),
      y: pad + ((maxLat - lat) / Math.max(0.0001, maxLat - minLat)) * (height - pad * 2),
    });

    poly = points
      .map((pt) => {
        const p = project(pt.latitude, pt.longitude);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');

    startPt = project(points[0].latitude, points[0].longitude);
    endPt = project(points[points.length - 1].latitude, points[points.length - 1].longitude);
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
            {poly ? (
              <Polyline
                points={poly}
                fill="none"
                stroke={AeroColors.orange}
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            {!hideEndpoints && startPt ? <Circle cx={startPt.x} cy={startPt.y} r={5} fill={AeroColors.success} /> : null}
            {!hideEndpoints && endPt ? <Circle cx={endPt.x} cy={endPt.y} r={5} fill={AeroColors.danger} /> : null}
          </Svg>
          {points.length < 2 ? (
            <Text style={styles.noPointsText}>GPS Route Trace</Text>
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

        <Text style={styles.tagline}>Ride Together. Stay Connected.</Text>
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
  heroDistBlock: { gap: 2 },
  label: { color: AeroColors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  distValue: { color: AeroColors.orange, fontSize: 34, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statsGrid: { flexDirection: 'row', gap: 12 },
  statCell: { flex: 1, gap: 2 },
  statVal: { color: AeroColors.textPrimary, fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  tagline: { color: AeroColors.textMuted, fontSize: 11, fontWeight: '700', marginTop: 2 },
});
