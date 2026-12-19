import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { categoryColor, colors } from '@/theme/colors';
import type { Category } from '@/api/songs';

export function Button({ title, onPress, loading, variant = 'primary', disabled, style }: {
  title: string; onPress: () => void; loading?: boolean; variant?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; style?: ViewStyle;
}) {
  const bg = variant === 'primary' ? colors.primary : variant === 'danger' ? colors.dangerSoft : 'transparent';
  const fg = variant === 'primary' ? colors.primaryText : variant === 'danger' ? colors.danger : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={[s.btn, { backgroundColor: bg, opacity: disabled ? 0.5 : 1 }, variant === 'ghost' && { borderWidth: 1, borderColor: colors.primary }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function TextField({ label, error, ...p }: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#8A8A97" autoCapitalize="none" {...p} style={[s.input, error ? { borderColor: colors.danger } : null]} />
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
      {level ? <View style={[s.badge, { backgroundColor: colors.tint }]}><Text style={[s.badgeText, { color: colors.primary }]}>HSK {level}</Text></View> : null}
    </View>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return <View style={s.errBox}><Text style={{ color: colors.danger }}>{message}</Text></View>;
}

const s = StyleSheet.create({
  btn: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnText: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#B5B4BD', borderRadius: 12, paddingHorizontal: 14, fontSize: 16, backgroundColor: colors.surface, color: colors.text },
  err: { color: colors.danger, fontSize: 12 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  errBox: { backgroundColor: colors.dangerSoft, borderRadius: 12, padding: 12 },
});
