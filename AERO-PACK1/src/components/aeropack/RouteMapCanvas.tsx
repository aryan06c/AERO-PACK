import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { AeroColors, AeroRadius } from '@/constants/aeropack-theme';
import type { CheckpointRecord, PelotonRiderSnapshot, RouteMarkerRecord } from '@/services/api';

interface RouteMapCanvasProps {
  coordinates: number[][]; // [lng, lat, ele?]
  checkpoints: CheckpointRecord[];
  markers: RouteMarkerRecord[];
  riders: PelotonRiderSnapshot[];
  currentUserId: string;
  currentCoords: { lat: number; lng: number } | null;
  focusMode: 'OVERVIEW' | 'RIDER' | 'LEADER';
}

export function RouteMapCanvas({
  coordinates,
  checkpoints,
  markers,
  riders,
  currentUserId,
  currentCoords,
  focusMode,
}: RouteMapCanvasProps) {
  const width = 420;
  const height = 270;
  const pad = 28;

  const leaderRider = riders.find((r) => r.roleInRide === 'LEADER');

  const bounds = useMemo(() => {
    const lats: number[] = [];
    const lngs: number[] = [];

    if (focusMode === 'RIDER' && currentCoords) {
      return {
        minLat: currentCoords.lat - 0.075,
        maxLat: currentCoords.lat + 0.075,
        minLng: currentCoords.lng - 0.1,
        maxLng: currentCoords.lng + 0.1,
      };
    }

    if (focusMode === 'LEADER' && leaderRider?.lat && leaderRider?.lng) {
      return {
        minLat: leaderRider.lat - 0.075,
        maxLat: leaderRider.lat + 0.075,
        minLng: leaderRider.lng - 0.1,
        maxLng: leaderRider.lng + 0.1,
      };
    }

    for (const c of coordinates) {
      lngs.push(c[0]);
      lats.push(c[1]);
    }
    for (const cp of checkpoints) {
      lats.push(cp.lat);
      lngs.push(cp.lng);
    }
    if (currentCoords) {
      lats.push(currentCoords.lat);
      lngs.push(currentCoords.lng);
    }

    if (lats.length === 0 || lngs.length === 0) {
      return { minLat: 18.45, maxLat: 19.1, minLng: 72.8, maxLng: 73.9 };
    }

    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = Math.max(0.04, maxLat - minLat);
    const lngSpan = Math.max(0.04, maxLng - minLng);

    return {
      minLat: minLat - latSpan * 0.12,
      maxLat: maxLat + latSpan * 0.12,
      minLng: minLng - lngSpan * 0.12,
      maxLng: maxLng + lngSpan * 0.12,
    };
  }, [coordinates, checkpoints, currentCoords, focusMode, leaderRider]);

  const project = (lat: number, lng: number) => {
    const xRatio = (lng - bounds.minLng) / Math.max(0.0001, bounds.maxLng - bounds.minLng);
    const yRatio = (bounds.maxLat - lat) / Math.max(0.0001, bounds.maxLat - bounds.minLat);
    return {
      x: pad + xRatio * (width - pad * 2),
      y: pad + yRatio * (height - pad * 2),
    };
  };

  const polyPoints = coordinates
    .map((c) => {
      const p = project(c[1], c[0]);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <View style={styles.wrapper}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice">
        <Rect x={0} y={0} width={width} height={height} fill="#0B0E11" />

        {/* Subtle topographic grid */}
        {[1, 2, 3, 4].map((i) => (
          <Line
            key={`gx-${i}`}
            x1={(width / 5) * i}
            y1={0}
            x2={(width / 5) * i}
            y2={height}
            stroke="#161C21"
            strokeWidth={1}
          />
        ))}
        {[1, 2, 3].map((i) => (
          <Line
            key={`gy-${i}`}
            x1={0}
            y1={(height / 4) * i}
            x2={width}
            y2={(height / 4) * i}
            stroke="#161C21"
            strokeWidth={1}
          />
        ))}

        {/* Orange Planned Route Polyline */}
        {polyPoints ? (
          <>
            <Polyline
              points={polyPoints}
              fill="none"
              stroke="rgba(255, 122, 24, 0.25)"
              strokeWidth={10}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Polyline
              points={polyPoints}
              fill="none"
              stroke={AeroColors.orange}
              strokeWidth={3.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : null}

        {/* Checkpoints, Breaks & Finish */}
        {checkpoints.map((cp) => {
          const p = project(cp.lat, cp.lng);
          const isFinish = cp.checkpoint_type === 'FINISH';
          const isBreak = cp.checkpoint_type === 'WATER_STOP' || cp.checkpoint_type === 'FOOD_STOP' || cp.checkpoint_type === 'REST_AREA';
          const strokeColor = isFinish ? AeroColors.orangeBright : isBreak ? AeroColors.warning : '#F5F5F5';

          return (
            <React.Fragment key={cp.id}>
              <Circle
                cx={p.x}
                cy={p.y}
                r={isFinish ? 7.5 : 5.5}
                fill="#0B0E11"
                stroke={strokeColor}
                strokeWidth={2.5}
              />
              <SvgText x={p.x} y={p.y - 9} fill={strokeColor} fontSize={9} fontWeight="800" textAnchor="middle">
                {isFinish ? 'FINISH' : isBreak ? `BRK ${cp.sequence_order}` : `CP ${cp.sequence_order}`}
              </SvgText>
            </React.Fragment>
          );
        })}

        {/* Road Hazards */}
        {markers.map((mk) => {
          const p = project(mk.lat, mk.lng);
          const color = mk.severity === 'CRITICAL' ? AeroColors.danger : AeroColors.warning;
          return (
            <React.Fragment key={mk.id}>
              <Circle cx={p.x} cy={p.y} r={6.5} fill={color} opacity={0.28} />
              <Circle cx={p.x} cy={p.y} r={3.5} fill={color} />
            </React.Fragment>
          );
        })}

        {/* Peloton & Leader Markers */}
        {riders.map((r) => {
          if (r.lat === null || r.lng === null) return null;
          if (r.userId === currentUserId && currentCoords) return null;
          const p = project(r.lat, r.lng);
          const isLeader = r.roleInRide === 'LEADER';
          const isSos = r.pelotonStatus === 'SOS';
          const isOffline = r.freshness === 'OFFLINE' || r.pelotonStatus === 'OFFLINE';

          const color = isSos
            ? AeroColors.danger
            : isLeader
            ? AeroColors.orangeBright
            : isOffline
            ? AeroColors.textMuted
            : r.pelotonStatus === 'FALLING_BEHIND'
            ? AeroColors.warning
            : '#D8DEE4';

          return (
            <React.Fragment key={r.userId}>
              {isLeader || isSos ? <Circle cx={p.x} cy={p.y} r={12} fill={color} opacity={0.25} /> : null}
              <Circle cx={p.x} cy={p.y} r={isLeader ? 6.8 : 4.6} fill={color} stroke="#080A0B" strokeWidth={1.8} />
              {isLeader ? (
                <SvgText x={p.x} y={p.y + 15} fill={AeroColors.orangeLight} fontSize={9.5} fontWeight="900" textAnchor="middle">
                  LEADER
                </SvgText>
              ) : null}
            </React.Fragment>
          );
        })}

        {/* Current Rider Marker */}
        {currentCoords ? (
          (() => {
            const p = project(currentCoords.lat, currentCoords.lng);
            return (
              <>
                <Circle cx={p.x} cy={p.y} r={14} fill="rgba(255, 122, 24, 0.24)" />
                <Circle cx={p.x} cy={p.y} r={7} fill={AeroColors.orange} stroke="#FFFFFF" strokeWidth={2.2} />
                <SvgText x={p.x} y={p.y + 16} fill="#FFFFFF" fontSize={9.5} fontWeight="900" textAnchor="middle">
                  YOU
                </SvgText>
              </>
            );
          })()
        ) : null}
      </Svg>

      <View style={styles.legend}>
        <LegendItem color={AeroColors.orange} label="Route / You" />
        <LegendItem color={AeroColors.orangeBright} label="Leader" />
        <LegendItem color={AeroColors.warning} label="Break / Hazard" />
        <LegendItem color={AeroColors.danger} label="Critical / SOS" />
      </View>
    </View>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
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
  },
  legend: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    right: 6,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: AeroRadius.pill,
    backgroundColor: 'rgba(17, 21, 24, 0.88)',
    borderWidth: 1,
    borderColor: AeroColors.divider,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  legendText: {
    color: AeroColors.textSecondary,
    fontSize: 9.5,
    fontWeight: '700',
  },
});
