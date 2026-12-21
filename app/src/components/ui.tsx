import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { categoryColor, colors } from '@/theme/colors';
import type { Category } from '@/api/songs';

type Variant = 'primary' | 'ghost' | 'danger';

export function Button({ title, onPress, loading, variant = 'primary', disabled, style, icon }: {
  title: string; onPress: () => void; loading?: boolean; variant?: Variant; disabled?: boolean; style?: ViewStyle; icon?: keyof typeof Ionicons.glyphMap;
}) {
  const fg = variant === 'primary' ? colors.primaryText : variant === 'danger' ? colors.danger : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        variant === 'primary' && { backgroundColor: pressed ? colors.primaryPressed : colors.primary },
        variant === 'danger' && { backgroundColor: pressed ? '#EFC9C3' : colors.dangerSoft },
        variant === 'ghost' && { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: pressed ? colors.tint : 'transparent' },
        { opacity: disabled ? 0.45 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          <Text style={[s.btnText, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function TextField({ label, error, ...p }: TextInputProps & { label: string; error?: string }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#8C7F72"
        autoCapitalize="none"
        accessibilityLabel={label}
        {...p}
        onFocus={(e) => { setFocus(true); p.onFocus?.(e); }}
        onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[s.input, focus && { borderColor: colors.primary, borderWidth: 2 }, error ? { borderColor: colors.danger } : null]}
      />
      {error ? <Text style={s.err}>{error}</Text> : null}
    </View>
  );
}

export function Badge({ category, level }: { category: Category | null; level: number | null }) {
  if (!category) return null;
  const c = categoryColor[category];
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      <View style={[s.badge, { backgroundColor: c.bg }]}><Text style={[s.badgeText, { color: c.fg }]}>{category[0].toUpperCase() + category.slice(1)}</Text></View>
      {level ? <View style={[s.badge, { backgroundColor: colors.muted }]}><Text style={[s.badgeText, { color: colors.text }]}>HSK {level}</Text></View> : null}
    </View>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <View accessibilityRole="alert" style={s.errBox}>
      <Ionicons name="alert-circle" size={18} color={colors.danger} style={{ marginTop: 1 }} />
      <Text style={{ color: colors.danger, flex: 1, lineHeight: 20 }}>{message}</Text>
    </View>
  );
}

/** Kembali satu layar; bila tidak ada riwayat (halaman dibuka langsung lewat URL atau di-reload), pulang ke daftar lagu. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Baris judul layar dengan tombol kembali 44px. */
export function ScreenHeader({ title, onClose, closeIcon = 'chevron-back' }: { title?: string; onClose?: () => void; closeIcon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: -8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Kembali" onPress={onClose ?? goBack} hitSlop={4} style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: pressed ? colors.muted : 'transparent' })}>
        <Ionicons name={closeIcon} size={24} color={colors.text} />
      </Pressable>
      {title ? <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{title}</Text> : null}
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View accessibilityRole="progressbar" style={{ alignItems: 'center', gap: 10, paddingVertical: 32 }}>
      <ActivityIndicator color={colors.primary} />
      <Text style={{ color: colors.textMuted }}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  btn: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnText: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 14, fontWeight: '600', color: colors.text },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#B8A98F', borderRadius: 10, paddingHorizontal: 14, fontSize: 16, backgroundColor: colors.surface, color: colors.text },
  err: { color: colors.danger, fontSize: 13 },
  badge: { borderRadius: 6, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  errBox: { flexDirection: 'row', gap: 8, backgroundColor: colors.dangerSoft, borderRadius: 10, padding: 12 },
});
