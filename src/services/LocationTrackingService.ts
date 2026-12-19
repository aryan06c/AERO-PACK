export interface RawGpsFix {
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: string;
}

export type LocationErrorCode =
  | 'GPS_DISABLED'
  | 'PERMISSION_DENIED'
  | 'BACKGROUND_DENIED'
  | 'SIGNAL_LOST'
  | 'BROWSER_BACKGROUND_UNSUPPORTED';

interface LocationPermissionReport {
  servicesEnabled: boolean;
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  platformWarning?: string;
}

type FixListener = (fix: RawGpsFix) => void;
type ErrorListener = (code: LocationErrorCode, message: string) => void;

const fixListeners = new Set<FixListener>();
const errorListeners = new Set<ErrorListener>();
let watchId: number | null = null;

export const LocationTrackingService = {
  subscribe(onFix: FixListener, onError?: ErrorListener): () => void {
    fixListeners.add(onFix);
    if (onError) errorListeners.add(onError);
    return () => {
      fixListeners.delete(onFix);
      if (onError) errorListeners.delete(onError);
    };
  },

  async checkAndRequestPermissions(): Promise<LocationPermissionReport> {
    const servicesEnabled = Boolean(navigator.geolocation);
    const permission = servicesEnabled
      ? await navigator.permissions?.query({ name: 'geolocation' }).catch(() => undefined)
      : undefined;
    return {
      servicesEnabled,
      foregroundGranted: servicesEnabled && permission?.state !== 'denied',
      backgroundGranted: false,
      platformWarning: servicesEnabled ? 'Keep AeroPack open while recording. Browser GPS may pause when the screen locks or the tab goes into the background.' : undefined,
    };
  },

  async getLastKnownPosition(): Promise<RawGpsFix | null> {
    return null;
  },

  async startSharedTracking(options?: { batterySaver?: boolean }): Promise<LocationPermissionReport> {
    const permissions = await this.checkAndRequestPermissions();
    if (!permissions.foregroundGranted || watchId !== null) return permissions;

    watchId = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        const fix = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          altitude: coords.altitude,
          accuracy: coords.accuracy,
          speed: coords.speed,
          heading: coords.heading,
          timestamp: new Date(timestamp).toISOString(),
        };
        for (const listener of fixListeners) listener(fix);
      },
      (error) => {
        const code = error.code === 1 ? 'PERMISSION_DENIED' : 'SIGNAL_LOST';
        for (const listener of errorListeners) {
          listener(code, error.message || 'Browser geolocation signal unavailable.');
        }
      },
      { enableHighAccuracy: !options?.batterySaver, maximumAge: 4000, timeout: 12000 },
    );
    return permissions;
  },

  async stopSharedTracking(): Promise<void> {
    if (watchId === null) return;
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  },
};
