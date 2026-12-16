/**
 * Phát âm tiếng Anh ngoại tuyến (Native iOS AVSpeechSynthesizer qua expo-speech).
 * Bật playsInSilentMode để iPhone đang gạt nút im lặng vẫn nghe rõ phát âm.
 */
import * as Speech from 'expo-speech';
import { setAudioModeAsync } from 'expo-audio';
import { useStore } from '../store/useStore';
import type { Accent } from '../types';

let audioPrepared = false;

async function ensureSilentPlayback() {
  if (audioPrepared) return;
  try {
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    audioPrepared = true;
  } catch {
    /* ignore */
  }
}

export async function speak(text: string, opts?: { rate?: number; accent?: Accent }) {
  const clean = text
    .replace(/\b(something|someone|somebody|sth|sb)\b/gi, (m) => (m.toLowerCase().startsWith('s') && m.length <= 3 ? '' : m))
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return;
  await ensureSilentPlayback();
  try {
    const speaking = await Speech.isSpeakingAsync();
    if (speaking) await Speech.stop();
  } catch {
    /* ignore */
  }
  const language = opts?.accent ?? useStore.getState().settings.accent ?? 'en-GB';
  Speech.speak(clean, {
    language,
    rate: opts?.rate ?? 0.92,
    pitch: 1.0,
    useApplicationAudioSession: true,
  });
}

export function stopSpeaking() {
  Speech.stop();
}
