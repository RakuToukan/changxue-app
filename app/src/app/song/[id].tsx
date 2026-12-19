import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { songsApi, type Line, type SongDetail } from '@/api/songs';
import { Badge, Button, ErrorBox } from '@/components/ui';
import { colors, hskColor } from '@/theme/colors';

function Distribution({ dist }: { dist: Record<string, number> }) {
  const total = Object.values(dist).reduce((a, b) => a + b, 0) || 1;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontWeight: '700', color: colors.text }}>Kata per level HSK</Text>
      {[1, 2, 3, 4, 5, 6].map((lv) => {
        const n = dist[String(lv)] ?? 0;
        return (
          <View key={lv} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ width: 52, color: colors.textMuted }}>HSK {lv}</Text>
            <View style={{ flex: 1, height: 12, borderRadius: 6, backgroundColor: colors.track, overflow: 'hidden' }}>
              <View style={{ width: `${(n / total) * 100}%`, height: '100%', backgroundColor: hskColor[lv - 1] }} />
            </View>
            <Text style={{ width: 32, textAlign: 'right', color: colors.textMuted }}>{n}</Text>
          </View>
        );
      })}
    </View>
  );
}

function LyricLine({ line }: { line: Line }) {
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: 14, padding: 12, gap: 6, borderWidth: 1, borderColor: colors.border }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 4 }}>
        {line.tokens.length ? line.tokens.map((t, i) => (
          <View key={i} style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 12, color: colors.primary }}>{t.pinyin}</Text>
            <Text style={{ fontSize: 22, color: colors.text }}>{t.hanzi}</Text>
          </View>
        )) : <Text style={{ fontSize: 22, color: colors.text }}>{line.text}</Text>}
      </View>
      {line.translation_failed
        ? <Text style={{ color: colors.danger, fontStyle: 'italic' }}>⚠ Terjemahan gagal</Text>
        : <Text style={{ color: colors.textMuted }}>{line.translation_id}</Text>}
    </View>
  );
}

export default function SongDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['song', id],
    queryFn: () => songsApi.detail(id),
    refetchInterval: (query) => (query.state.data?.status === 'processing' ? 3000 : false),
  });
  const retry = useMutation({
    mutationFn: () => songsApi.retranslate(id),
    onSuccess: () => {
      // Job terjemah ulang berjalan di latar; muat ulang detail tiap 3 detik sebentar.
      let n = 0;
      const t = setInterval(() => { void qc.invalidateQueries({ queryKey: ['song', id] }); if (++n > 15) clearInterval(t); }, 3000);
    },
  });

  if (q.isLoading) return <SafeAreaView style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></SafeAreaView>;
  const s: SongDetail | undefined = q.data;
  if (!s) return <SafeAreaView style={{ flex: 1, padding: 24 }}><ErrorBox message={errorMessage(q.error)} /></SafeAreaView>;

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={{ color: colors.primary, fontWeight: '700' }}>‹ Kembali</Text></Pressable>
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>{s.title}</Text>
        <Text style={{ color: colors.textMuted }}>{s.artist}</Text>
        {s.status === 'ready' ? <Badge category={s.category} level={s.song_level} /> : <Text style={{ color: colors.primary }}>{s.status === 'failed' ? 'Impor gagal' : 'Sedang diproses…'}</Text>}
        {s.status === 'ready' ? (
          <>
            <Button title="Belajar lagu ini" onPress={() => router.push({ pathname: '/study/[id]', params: { id: s.id } })} />
            {s.level_distribution ? <Distribution dist={s.level_distribution} /> : null}
            {s.translation_failed_lines > 0 ? (
              <View style={{ gap: 8 }}>
                <ErrorBox message={`${s.translation_failed_lines} baris belum punya terjemahan.`} />
                <Button title="Terjemahkan ulang" variant="ghost" loading={retry.isPending} onPress={() => retry.mutate()} />
                {retry.isError ? <ErrorBox message={errorMessage(retry.error)} /> : null}
              </View>
            ) : null}
            {s.lines.map((l) => <LyricLine key={l.index} line={l} />)}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
