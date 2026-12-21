import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { playClip, stopClip, useClipState, type Clip } from '@/lib/clip';
import { colors } from '@/theme/colors';

export const OFFSET_STEP = 0.5;
export const OFFSET_MAX = 15;
const fmtOffset = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1).replace('.', ',')} dtk`;
/** Klip setelah digeser; awal tidak boleh negatif. */
export const shifted = (clip: Clip, offset: number): Clip => ({ ...clip, start: Math.max(0, clip.start + offset), end: Math.max(0.5, clip.end + offset) });

/** Geser klip audio: (-) n detik (+). Negatif = klip mulai lebih awal. */
export function OffsetStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(Math.round(Math.max(-OFFSET_MAX, Math.min(OFFSET_MAX, n)) * 10) / 10);
  const btn = (name: 'remove' | 'add', label: string, next: number, off: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={off}
      onPress={() => set(next)}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.border, backgroundColor: pressed ? colors.muted : colors.surface, opacity: off ? 0.4 : 1 })}
    >
      <Ionicons name={name} size={18} color={colors.text} />
    </Pressable>
  );
  return (
    <View accessibilityRole="adjustable" accessibilityLabel="Geser audio" accessibilityValue={{ text: fmtOffset(value) }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {btn('remove', `Majukan klip ${String(OFFSET_STEP).replace('.', ',')} detik lebih awal`, value - OFFSET_STEP, value <= -OFFSET_MAX)}
      <Text style={{ minWidth: 64, textAlign: 'center', fontVariant: ['tabular-nums'], fontWeight: '600', color: colors.text }}>{fmtOffset(value)}</Text>
      {btn('add', `Mundurkan klip ${String(OFFSET_STEP).replace('.', ',')} detik lebih lambat`, value + OFFSET_STEP, value >= OFFSET_MAX)}
    </View>
  );
}

/** Tombol putar klip audio satu baris lirik. `id` harus unik per baris agar hanya satu tombol tampil aktif. */
export function ClipButton({ id, clip, label = 'Putar klip', compact }: { id: string; clip: Clip; label?: string; compact?: boolean }) {
  const { key, error } = useClipState();
  const playing = key === id;
  useEffect(() => () => { if (playing) stopClip(); }, [playing]);

  return (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Hentikan klip audio' : `${label} audio baris ini`}
        accessibilityState={{ selected: playing }}
        onPress={() => (playing ? stopClip() : void playClip(id, clip))}
        style={({ pressed }) => ({
          minHeight: compact ? 40 : 44, minWidth: compact ? 40 : 44, paddingHorizontal: compact ? 8 : 14, borderRadius: 22,
          flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
          backgroundColor: playing ? colors.primary : pressed ? colors.tint : 'transparent',
          borderWidth: 1.5, borderColor: colors.primary,
        })}
      >
        <Ionicons name={playing ? 'stop' : 'play'} size={18} color={playing ? colors.primaryText : colors.primary} />
        {compact ? null : <Text style={{ fontWeight: '600', color: playing ? colors.primaryText : colors.primary }}>{playing ? 'Berhenti' : label}</Text>}
      </Pressable>
      {error && !playing ? <Text accessibilityRole="alert" style={{ fontSize: 12, color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}
