import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import type { RefObject } from 'react';
import type { ViewShotRef } from 'react-native-view-shot';
import type { ComputedRideSummary } from '@/services/RideSummaryService';
import type { RecordedRoutePoint } from '@/services/DistanceCalculationService';

export interface ShareActionResult {
  ok: boolean;
  message: string;
}

export const NativeShareService = {
  async captureCardUri(viewShotRef: RefObject<ViewShotRef | null>): Promise<string> {
    if (!viewShotRef.current || typeof viewShotRef.current.capture !== 'function') {
      throw new Error('Share card renderer is not ready');
    }
    const uri = await viewShotRef.current.capture();
    if (!uri) {
      throw new Error('Failed to capture share card image');
    }
    return uri;
  },

  async shareRideCard(params: {
    viewShotRef: RefObject<ViewShotRef | null>;
    summary: ComputedRideSummary;
    points: RecordedRoutePoint[];
    riderName: string | null;
    hideEndpoints: boolean;
  }): Promise<ShareActionResult> {
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        return { ok: false, message: 'Native sharing is not available on this device.' };
      }
      const uri = await this.captureCardUri(params.viewShotRef);
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: `Share ${params.summary.title} (${params.summary.totalDistanceKm.toFixed(2)} km)`,
        UTI: 'public.png',
      });
      return { ok: true, message: 'Share sheet opened.' };
    } catch (err) {
      return { ok: false, message: (err as Error).message || 'Could not share ride card.' };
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
      const perm = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
      if (perm.status !== 'granted') {
        return { ok: false, message: 'Photo Library permission is required to save the share card image.' };
      }
      const uri = await this.captureCardUri(params.viewShotRef);
      await MediaLibrary.Asset.create(uri);
      return { ok: true, message: 'Share card PNG saved to device Photos.' };
    } catch (err) {
      return { ok: false, message: (err as Error).message || 'Failed to save image to device.' };
    }
  },
};
