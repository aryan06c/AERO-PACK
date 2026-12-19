import type { RefObject } from 'react';
import type { ViewShotRef } from 'react-native-view-shot';
import { formatDurationHms, type RecordedRoutePoint } from '@/services/DistanceCalculationService';
import type { ComputedRideSummary } from '@/services/RideSummaryService';

export interface ShareActionResult {
  ok: boolean;
  message: string;
}

export function maskRoutePointsForPrivacy(
  points: RecordedRoutePoint[],
  hideEndpoints: boolean
): RecordedRoutePoint[] {
  if (!hideEndpoints || points.length < 12) return points;
  const trim = Math.max(1, Math.min(Math.floor(points.length * 0.08), 10));
  return points.slice(trim, points.length - trim);
}

function renderShareCardCanvasPng(params: {
  summary: ComputedRideSummary;
  points: RecordedRoutePoint[];
  riderName: string | null;
  hideEndpoints: boolean;
}): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas context unavailable'));
      return;
    }

    // OLED Dark Background
    ctx.fillStyle = '#080A0B';
    ctx.fillRect(0, 0, 1080, 1350);

    // Card Frame
    ctx.fillStyle = '#111518';
    ctx.strokeStyle = '#293137';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(48, 48, 984, 1254, 36);
    ctx.fill();
    ctx.stroke();

    // Brand Header
    ctx.fillStyle = '#FF7A18';
    ctx.fillRect(96, 108, 16, 48);
    ctx.fillStyle = '#F5F5F5';
    ctx.font = '900 42px system-ui, sans-serif';
    ctx.fillText('AEROPACK', 130, 146);

    ctx.fillStyle = '#A6ADB2';
    ctx.font = '700 24px system-ui, sans-serif';
    const dateStr = new Date(params.summary.startTime).toLocaleDateString();
    ctx.fillText(dateStr, 96, 198);
    if (params.riderName) {
      ctx.fillStyle = '#FF963D';
      ctx.fillText(params.riderName, 96, 234);
    }

    // Route Map Box
    ctx.fillStyle = '#0B0E11';
    ctx.strokeStyle = '#293137';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(96, 280, 888, 520, 28);
    ctx.fill();
    ctx.stroke();

    const displayPoints = maskRoutePointsForPrivacy(params.points, params.hideEndpoints);
    if (displayPoints.length >= 2) {
      const lats = displayPoints.map((p) => p.latitude);
      const lngs = displayPoints.map((p) => p.longitude);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);
      const pad = 64;
      const boxX = 96 + pad;
      const boxY = 280 + pad;
      const boxW = 888 - pad * 2;
      const boxH = 520 - pad * 2;

      const project = (lat: number, lng: number) => ({
        x: boxX + ((lng - minLng) / Math.max(0.0001, maxLng - minLng)) * boxW,
        y: boxY + ((maxLat - lat) / Math.max(0.0001, maxLat - minLat)) * boxH,
      });

      ctx.strokeStyle = 'rgba(255, 122, 24, 0.28)';
      ctx.lineWidth = 22;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      displayPoints.forEach((pt, idx) => {
        const p = project(pt.latitude, pt.longitude);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();

      ctx.strokeStyle = '#FF7A18';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      displayPoints.forEach((pt, idx) => {
        const p = project(pt.latitude, pt.longitude);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();

      if (!params.hideEndpoints) {
        const start = project(displayPoints[0].latitude, displayPoints[0].longitude);
        const end = project(displayPoints[displayPoints.length - 1].latitude, displayPoints[displayPoints.length - 1].longitude);
        ctx.fillStyle = '#39C77A';
        ctx.beginPath();
        ctx.arc(start.x, start.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FF4545';
        ctx.beginPath();
        ctx.arc(end.x, end.y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#727B81';
      ctx.font = '700 26px system-ui, sans-serif';
      ctx.fillText('GPS ROUTE RECORDED', 390, 548);
    }

    // Hero Distance
    ctx.fillStyle = '#A6ADB2';
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText('TOTAL DISTANCE', 96, 890);
    ctx.fillStyle = '#FF7A18';
    ctx.font = '900 112px system-ui, sans-serif';
    ctx.fillText(`${params.summary.totalDistanceKm.toFixed(2)} KM`, 96, 1004);

    // Duration & Avg Speed
    ctx.fillStyle = '#A6ADB2';
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText('DURATION', 96, 1110);
    ctx.fillText('AVG SPEED', 560, 1110);

    ctx.fillStyle = '#F5F5F5';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillText(formatDurationHms(params.summary.activeDurationSec), 96, 1175);
    ctx.fillText(`${params.summary.averageSpeedKmh.toFixed(1)} km/h`, 560, 1175);

    ctx.fillStyle = '#727B81';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText('Ride Together. Stay Connected.', 96, 1255);

    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Failed to generate PNG blob'));
      else resolve(blob);
    }, 'image/png');
  });
}

export const NativeShareService = {
  async shareRideCard(params: {
    viewShotRef: RefObject<ViewShotRef | null>;
    summary: ComputedRideSummary;
    points: RecordedRoutePoint[];
    riderName: string | null;
    hideEndpoints: boolean;
  }): Promise<ShareActionResult> {
    try {
      const blob = await renderShareCardCanvasPng(params);
      const file = new File([blob], `aeropack-ride-${params.summary.totalDistanceKm.toFixed(1)}km.png`, {
        type: 'image/png',
      });

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `AeroPack Ride — ${params.summary.totalDistanceKm.toFixed(2)} km`,
          files: [file],
        });
        return { ok: true, message: 'Share card shared.' };
      }

      // Download PNG fallback in browser
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
      return { ok: true, message: 'Share card PNG downloaded (native share sheet requires Android/iOS).' };
    } catch (err) {
      return { ok: false, message: (err as Error).message || 'Could not share image.' };
    }
  },

  async saveRideCardToPhotos(params: {
    viewShotRef: RefObject<ViewShotRef | null>;
    summary: ComputedRideSummary;
    points: RecordedRoutePoint[];
    riderName: string | null;
    hideEndpoints: boolean;
  }): Promise<ShareActionResult> {
    try {
      const blob = await renderShareCardCanvasPng(params);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aeropack-ride-${params.summary.totalDistanceKm.toFixed(1)}km.png`;
      a.click();
      URL.revokeObjectURL(url);
      return { ok: true, message: 'Share card PNG downloaded to your device.' };
    } catch (err) {
      return { ok: false, message: (err as Error).message || 'Failed to save image.' };
    }
  },
};
