export const notificationTones = [
  { id: 'SIGNATURE', label: 'Orellis Signature' },
  { id: 'SOFT', label: 'Soft Chime' },
  { id: 'CLASSIC', label: 'Classic Ping' },
] as const;
export type NotificationTone = typeof notificationTones[number]['id'];
export type SoundChoice = NotificationTone | 'DEFAULT' | 'OFF';
export type SoundChoices = Partial<Record<string, SoundChoice>>;
type Notice = { id: string; kind: string; category: string; read: boolean };
type Preference = { category: string; sound_enabled: boolean };

export function notificationTone(notice: Notice, preferences: readonly Preference[], choices: SoundChoices): NotificationTone | null {
  const shift = notice.kind === 'NEW_SHIFT';
  const choice = choices[shift ? 'NEW_SHIFT' : notice.category];
  if (choice === 'OFF') return null;
  if (shift && choice && choice !== 'DEFAULT') return choice;
  if (!preferences.some(preference => preference.category === notice.category && preference.sound_enabled)) return null;
  return shift ? 'SIGNATURE' : choice && choice !== 'DEFAULT' ? choice : 'CLASSIC';
}

export function createNotificationSoundTracker() {
  let initialized = false;
  const seen = new Set<string>();
  return (items: readonly Notice[], preferences: readonly Preference[], choices: SoundChoices) => {
    const arrivals = initialized ? items.filter(item => !item.read && !seen.has(item.id)) : [];
    initialized = true;
    for (const item of items) seen.add(item.id);
    // Sound one alert per update, with available shifts first if audible.
    const audible = arrivals.map(item => ({ kind: item.kind, tone: notificationTone(item, preferences, choices) }));
    return audible.find(item => item.kind === 'NEW_SHIFT' && item.tone)?.tone ?? audible.find(item => item.tone)?.tone ?? null;
  };
}

export const notificationPatterns: Record<NotificationTone, readonly (readonly [number, number, number, number])[]> = {
  // A short, original syncopated pattern: two rising pulses, then a held resolution.
  SIGNATURE: [[0, 587.33, .14, .095], [.115, 739.99, .16, .10], [.27, 880, .18, .095], [.39, 1174.66, .28, .075]],
  SOFT: [[0, 523.25, .27, .055], [.14, 659.25, .31, .045]],
  CLASSIC: [[0, 880, .18, .075]],
};

let context: AudioContext | undefined;
let endsAt = 0;

export async function unlockNotificationAudio() {
  try {
    if (!context || context.state === 'closed') {
      const Audio = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return false;
      context = new Audio();
      endsAt = 0;
    }
    if (context.state !== 'running') {
      const audio = context;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try { await Promise.race([audio.resume(), new Promise(resolve => { timeout = setTimeout(resolve, 500); })]); }
      finally { clearTimeout(timeout); }
    }
    return context.state === 'running';
  } catch { return false; }
}

export function playNotificationTone(tone: NotificationTone, preview = false) {
  const audio = context;
  if (!audio || audio.state !== 'running' || document.hidden) return false;
  if (audio.currentTime < endsAt) return preview; // Don't stack sounds on rapid updates or taps.
  const start = audio.currentTime + .015;
  for (const [offset, frequency, duration, volume] of notificationPatterns[tone]) {
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    const at = start + offset;
    oscillator.type = tone === 'SIGNATURE' ? 'triangle' : 'sine';
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(.0001, at);
    envelope.gain.exponentialRampToValueAtTime(volume, at + .018);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
    oscillator.connect(envelope).connect(audio.destination);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
    oscillator.start(at);
    oscillator.stop(at + duration + .01);
    endsAt = Math.max(endsAt, at + duration + .01);
  }
  return true;
}
