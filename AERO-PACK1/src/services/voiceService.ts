import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

const recentSpoken = new Map<string, number>();

export function speakPriorityAlert(params: {
  id: string;
  text: string;
  enabled: boolean;
  priority?: 'EMERGENCY' | 'HAZARD' | 'NAVIGATION' | 'ROUTINE';
}): void {
  if (!params.enabled) return;

  const now = Date.now();
  const lastAt = recentSpoken.get(params.id) ?? 0;
  // Deduplicate repeated announcements within 45 seconds
  if (now - lastAt < 45_000) return;
  recentSpoken.set(params.id, now);

  if (params.priority === 'EMERGENCY' || params.priority === 'HAZARD') {
    Speech.stop().catch(() => {});
  }

  Speech.speak(params.text, {
    language: 'en-IN',
    pitch: params.priority === 'EMERGENCY' ? 1.08 : 1.0,
    rate: Platform.OS === 'ios' ? 0.52 : 0.98,
  });
}

export function stopVoiceGuidance(): void {
  Speech.stop().catch(() => {});
}
