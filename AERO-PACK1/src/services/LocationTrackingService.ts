import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

export const AEROPACK_BG_LOCATION_TASK = 'AEROPACK_BACKGROUND_RECORDING_TASK';

export interface RawGpsFix {
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number | null;
  speed: number | null; // m/s
  heading: number | null;
  timestamp: string;
}

export type LocationErrorCode =
  | 'GPS_DISABLED'
  | 'PERMISSION_DENIED'
  | 'BACKGROUND_DENIED'
  | 'SIGNAL_LOST'
  | 'BROWSER_BACKGROUND_UNSUPPORTED';

export interface LocationPermissionReport {
  servicesEnabled: boolean;
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  platformWarning?: string;
}

type FixListener = (fix: RawGpsFix) => void;
type ErrorListener = (code: LocationErrorCode, message: string) => void;

const fixListeners = new Set<FixListener>();
const errorListeners = new Set<ErrorListener>();

let foregroundSubscription: Location.LocationSubscription | null = null;
let webWatchId: number | null = null;
let isTrackingActive = false;

function emitFix(fix: RawGpsFix) {
  for (const listener of fixListeners) {
    listener(fix);
  }
}

function emitError(code: LocationErrorCode, message: string) {
  for (const listener of errorListeners) {
    listener(code, message);
  }
}

// Top-level background task definition required by expo-task-manager on Android/iOS
if (Platform.OS !== 'web') {
  try {
    if (!TaskManager.isTaskDefined(AEROPACK_BG_LOCATION_TASK)) {
      TaskManager.defineTask(AEROPACK_BG_LOCATION_TASK, async ({ data, error }) => {
        if (error) {
          emitError('SIGNAL_LOST', error.message || 'Background GPS signal error');
          return;
        }
        const payload = data as { locations?: Location.LocationObject[] } | undefined;
        const locations = payload?.locations ?? [];
        for (const loc of locations) {
          emitFix({
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            altitude: loc.coords.altitude ?? null,
            accuracy: loc.coords.accuracy ?? null,
            speed: loc.coords.speed ?? null,
            heading: loc.coords.heading ?? null,
            timestamp: new Date(loc.timestamp || Date.now()).toISOString(),
          });
        }
      });
    }
  } catch {
    // TaskManager unavailable in non-native environments
  }
}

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
    if (Platform.OS === 'web') {
      const hasGeo = typeof navigator !== 'undefined' && 'geolocation' in navigator;
      return {
        servicesEnabled: hasGeo,
        foregroundGranted: hasGeo,
        backgroundGranted: false,
        platformWarning:
          'Web preview uses foreground browser geolocation only. Background GPS & screen-lock recording require an Android or iOS native build.',
      };
    }

    const servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled) {
      emitError('GPS_DISABLED', 'Device GPS / Location Services are turned off. Enable Location in device settings.');
      return { servicesEnabled: false, foregroundGranted: false, backgroundGranted: false };
    }

    let fgGranted = false;
    try {
      const fg = await Location.requestForegroundPermissionsAsync();
      fgGranted = fg.status === 'granted';
    } catch {
      emitError('PERMISSION_DENIED', 'Unable to request location permission on this device.');
      return { servicesEnabled: true, foregroundGranted: false, backgroundGranted: false };
    }

    if (!fgGranted) {
      emitError('PERMISSION_DENIED', 'Location permission is required to record your ride distance and route.');
      return { servicesEnabled: true, foregroundGranted: false, backgroundGranted: false };
    }

    let bgGranted = false;
    try {
      const bg = await Location.requestBackgroundPermissionsAsync();
      bgGranted = bg.status === 'granted';
    } catch {
      bgGranted = false;
    }

    if (!bgGranted) {
      emitError(
        'BACKGROUND_DENIED',
        'Background ("Allow all the time") location permission was not granted. Recording will continue while the app is open, but may pause when backgrounded or locked.'
      );
    }

    return {
      servicesEnabled: true,
      foregroundGranted: true,
      backgroundGranted: bgGranted,
      platformWarning: bgGranted
        ? undefined
        : 'Background ("Allow all the time") location is off. Keep AeroPack open during your ride or grant Always Allow in Settings.',
    };
  },

  async getLastKnownPosition(): Promise<RawGpsFix | null> {
    if (Platform.OS === 'web') return null;
    try {
      const loc = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 100 });
      if (!loc) return null;
      return {
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        altitude: loc.coords.altitude ?? null,
        accuracy: loc.coords.accuracy ?? null,
        speed: loc.coords.speed ?? null,
        heading: loc.coords.heading ?? null,
        timestamp: new Date(loc.timestamp || Date.now()).toISOString(),
      };
    } catch {
      return null;
    }
  },

  async startSharedTracking(options?: { batterySaver?: boolean }): Promise<LocationPermissionReport> {
    const perms = await this.checkAndRequestPermissions();
    if (!perms.servicesEnabled || !perms.foregroundGranted) {
      return perms;
    }

    if (isTrackingActive) {
      return perms;
    }

    const timeInterval = options?.batterySaver ? 8000 : 3000;
    const distanceInterval = options?.batterySaver ? 15 : 5;

    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        webWatchId = navigator.geolocation.watchPosition(
          (pos) => {
            emitFix({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              altitude: pos.coords.altitude ?? null,
              accuracy: pos.coords.accuracy ?? null,
              speed: pos.coords.speed ?? null,
              heading: pos.coords.heading ?? null,
              timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
            });
          },
          (err) => {
            const code: LocationErrorCode = err.code === 1 ? 'PERMISSION_DENIED' : 'SIGNAL_LOST';
            emitError(code, err.message || 'Browser geolocation signal unavailable.');
          },
          {
            enableHighAccuracy: !options?.batterySaver,
            maximumAge: 4000,
            timeout: 12000,
          }
        );
        isTrackingActive = true;
      }
      return perms;
    }

    // Native foreground watch for responsive live UI
    try {
      foregroundSubscription = await Location.watchPositionAsync(
        {
          accuracy: options?.batterySaver ? Location.Accuracy.Balanced : Location.Accuracy.BestForNavigation,
          timeInterval,
          distanceInterval,
        },
        (loc) => {
          emitFix({
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            altitude: loc.coords.altitude ?? null,
            accuracy: loc.coords.accuracy ?? null,
            speed: loc.coords.speed ?? null,
            heading: loc.coords.heading ?? null,
            timestamp: new Date(loc.timestamp || Date.now()).toISOString(),
          });
        }
      );
    } catch (err) {
      emitError('SIGNAL_LOST', (err as Error).message || 'Could not start GPS position watch.');
      return perms;
    }

    // Native Android Foreground Service / iOS Core Location Background updates
    if (perms.backgroundGranted) {
      try {
        const started = await Location.hasStartedLocationUpdatesAsync(AEROPACK_BG_LOCATION_TASK);
        if (!started) {
          await Location.startLocationUpdatesAsync(AEROPACK_BG_LOCATION_TASK, {
            accuracy: options?.batterySaver ? Location.Accuracy.Balanced : Location.Accuracy.High,
            timeInterval: options?.batterySaver ? 10000 : 4000,
            distanceInterval,
            deferredUpdatesInterval: 5000,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
              notificationTitle: 'AeroPack Ride Recording Active',
              notificationBody: 'Tracking distance, speed, and route in the background.',
              notificationColor: '#FF7A18',
            },
          });
        }
      } catch (err) {
        emitError('BACKGROUND_DENIED', (err as Error).message || 'Background location service could not start.');
      }
    }

    isTrackingActive = true;
    return perms;
  },

  async stopSharedTracking(): Promise<void> {
    isTrackingActive = false;

    if (Platform.OS === 'web') {
      if (webWatchId !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(webWatchId);
        webWatchId = null;
      }
      return;
    }

    if (foregroundSubscription) {
      foregroundSubscription.remove();
      foregroundSubscription = null;
    }

    try {
      const started = await Location.hasStartedLocationUpdatesAsync(AEROPACK_BG_LOCATION_TASK);
      if (started) {
        await Location.stopLocationUpdatesAsync(AEROPACK_BG_LOCATION_TASK);
      }
    } catch {
      // Ignore if not registered
    }
  },

  isTracking(): boolean {
    return isTrackingActive;
  },
};
