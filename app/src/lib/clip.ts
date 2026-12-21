import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useSyncExternalStore } from 'react';
import { API_URL } from './config';

/** Klip audio satu baris lirik: potongan [start, end] detik dari berkas audio lagu di server. */
export type Clip = { url: string; start: number; end: number };

type State = { key: string | null; error: string | null };

let player: AudioPlayer | null = null;
let loadedUrl = '';
let timer: ReturnType<typeof setInterval> | null = null;
let modeSet = false;
let state: State = { key: null, error: null };
const subs = new Set<() => void>();
const emit = (next: State) => { state = next; subs.forEach((f) => f()); };

function clearTimer() { if (timer) { clearInterval(timer); timer = null; } }

export function stopClip() {
  clearTimer();
  try { player?.pause(); } catch { /* pemutar sudah dilepas */ }
  if (state.key !== null || state.error !== null) emit({ key: null, error: null });
}

/** Satu pemutar bersama: memulai klip baru otomatis menghentikan yang sedang diputar. */
export async function playClip(key: string, clip: Clip) {
  stopClip();
  emit({ key, error: null });
  try {
    if (!modeSet) { modeSet = true; await setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined); }
    const uri = /^https?:/.test(clip.url) ? clip.url : `${API_URL}${clip.url}`;
    if (!player) player = createAudioPlayer({ uri });
    else if (loadedUrl !== uri) player.replace({ uri });
    loadedUrl = uri;
    await player.seekTo(clip.start);
    if (state.key !== key) return; // dibatalkan saat memuat
    player.play();
    const t0 = Date.now();
    // Berhenti di akhir baris; batas waktu cadangan bila audio gagal dimuat atau macet.
    const deadline = (clip.end - clip.start + 10) * 1000;
    timer = setInterval(() => {
      if (state.key !== key) return clearTimer();
      if ((player?.currentTime ?? 0) >= clip.end - 0.03) stopClip();
      else if (Date.now() - t0 > deadline) { stopClip(); emit({ key: null, error: 'Audio tidak bisa dimuat.' }); }
    }, 80);
  } catch {
    clearTimer();
    emit({ key: null, error: 'Audio tidak bisa diputar.' });
  }
}

export function useClipState(): State {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => state, () => state);
}
