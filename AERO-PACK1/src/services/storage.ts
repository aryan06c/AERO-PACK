import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'aeropack_auth_token';
const ACTIVE_RIDE_KEY = 'aeropack_active_ride_id';
const ROUTE_PACKAGE_PREFIX = 'aeropack_route_pkg_';
const SETTINGS_KEY = 'aeropack_user_settings';

export interface AeroSettings {
  voiceGuidance: boolean;
  batterySaver: boolean;
  locationSharing: boolean;
  hazardAlerts: boolean;
  leaderBroadcastVoice: boolean;
  privacyMinimalTelemetry: boolean;
}

export const DEFAULT_SETTINGS: AeroSettings = {
  voiceGuidance: true,
  batterySaver: false,
  locationSharing: true,
  hazardAlerts: true,
  leaderBroadcastVoice: true,
  privacyMinimalTelemetry: false,
};

export async function saveAuthToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getAuthToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(TOKEN_KEY);
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function clearAuthToken(): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function saveActiveRideId(rideId: string): Promise<void> {
  await AsyncStorage.setItem(ACTIVE_RIDE_KEY, rideId);
}

export async function getActiveRideId(): Promise<string | null> {
  return AsyncStorage.getItem(ACTIVE_RIDE_KEY);
}

export async function saveOfflineRoutePackage(rideId: string, pkg: unknown): Promise<void> {
  await AsyncStorage.setItem(`${ROUTE_PACKAGE_PREFIX}${rideId}`, JSON.stringify(pkg));
}

export async function loadOfflineRoutePackage<T = unknown>(rideId: string): Promise<T | null> {
  const raw = await AsyncStorage.getItem(`${ROUTE_PACKAGE_PREFIX}${rideId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function loadSettings(): Promise<AeroSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) return DEFAULT_SETTINGS;
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AeroSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(next: AeroSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}
