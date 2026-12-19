const recentSpoken = new Map<string, number>();

export function speakPriorityAlert(params: {
  id: string;
  text: string;
  enabled: boolean;
  priority?: 'EMERGENCY' | 'HAZARD' | 'NAVIGATION' | 'ROUTINE';
}): void {
  if (!params.enabled || typeof window.speechSynthesis === 'undefined') return;

  const now = Date.now();
  const lastAt = recentSpoken.get(params.id) ?? 0;
  // Deduplicate repeated announcements within 45 seconds
  if (now - lastAt < 45_000) return;
  recentSpoken.set(params.id, now);

  if (params.priority === 'EMERGENCY' || params.priority === 'HAZARD') {
    window.speechSynthesis?.cancel();
  }

  const utterance = new SpeechSynthesisUtterance(params.text);
  utterance.lang = 'en-IN';
  utterance.pitch = params.priority === 'EMERGENCY' ? 1.08 : 1;
  utterance.rate = 0.98;
  window.speechSynthesis.speak(utterance);
}

export function stopVoiceGuidance(): void {
  window.speechSynthesis?.cancel();
}
