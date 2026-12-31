import { mkdirSync, writeFileSync } from 'node:fs';
import { notificationPatterns } from '../src/lib/notification-audio.ts';
import { nativeShiftChannels } from '../supabase/functions/_shared/native-shift-alerts.ts';

function wave(notes, triangle) {
  const sampleRate = 22050;
  const frames = Math.ceil(sampleRate * (.025 + Math.max(...notes.map(([start, , length]) => start + length))));
  const file = Buffer.alloc(44 + frames * 2);
  file.write('RIFF', 0); file.writeUInt32LE(file.length - 8, 4); file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22);
  file.writeUInt32LE(sampleRate, 24); file.writeUInt32LE(sampleRate * 2, 28);
  file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34); file.write('data', 36); file.writeUInt32LE(frames * 2, 40);
  for (let index = 0; index < frames; index++) {
    let sum = 0;
    for (const [start, frequency, length, volume] of notes) {
      const t = index / sampleRate - start;
      if (t < 0 || t > length) continue;
      const sine = Math.sin(2 * Math.PI * frequency * t);
      const instrument = triangle ? 2 / Math.PI * Math.asin(sine) : sine;
      const envelope = t < .018 ? t / .018 : .001 ** ((t - .018) / (length - .018));
      sum += instrument * envelope * volume * 2;
    }
    file.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sum)) * 32767), 44 + index * 2);
  }
  return file;
}

for (const directory of ['../android/app/src/main/res/raw/', '../ios/App/App/PushSounds/']) {
  const target = new URL(directory, import.meta.url);
  mkdirSync(target, { recursive: true });
  for (const [tone, pattern] of Object.entries(notificationPatterns)) {
    writeFileSync(new URL(nativeShiftChannels[tone].file, target), wave(pattern, tone === 'SIGNATURE'));
  }
}
