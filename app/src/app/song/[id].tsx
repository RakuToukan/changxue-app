import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { songsApi, type Line, type SongDetail } from '@/api/songs';
import { ClipButton, OffsetStepper, shifted } from '@/components/ClipButton';
import { Badge, Button, ErrorBox, Loading, ScreenHeader } from '@/components/ui';
import { colors, fonts, hskColor } from '@/theme/colors';

function Distribution({ dist }: { dist: Record<string, number> }) {
  const total = Object.values(dist).reduce((a, b) => a + b, 0) || 1;
  return (
    <View style={{ gap: 8, backgroundColor: colors.surface, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: colors.border }}>
      <Text accessibilityRole="header" style={{ fontWeight: '700', color: colors.text }}>Kata per level HSK</Text>
      {[1, 2, 3, 4, 5, 6].map((lv) => {
        const n = dist[String(lv)] ?? 0;
        return (
          <View key={lv} accessible accessibilityLabel={`HSK ${lv}: ${n} kata`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ width: 52, color: colors.textMuted }}>HSK {lv}</Text>
            <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.track, overflow: 'hidden' }}>
              <View style={{ width: `${(n / total) * 100}%`, height: '100%', backgroundColor: hskColor[lv - 1] }} />
            </View>
            <Text style={{ width: 32, textAlign: 'right', color: colors.text, fontVariant: ['tabular-nums'] }}>{n}</Text>
          </View>
        );
      })}
    </View>
  );
}

function LyricLine({ line, clip, songId }: { line: Line; clip: { url: string; start: number; end: number } | null; songId: string }) {
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.border }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 6 }}>
        {line.tokens.length ? line.tokens.map((t, i) => (
          <View key={i} style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 12, color: colors.textMuted }}>{t.pinyin}</Text>
            <Text style={{ fontSize: 24, color: colors.text, fontFamily: fonts.hanzi }}>{t.hanzi}</Text>
            <View style={{ height: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: t.hsk_level ? hskColor[t.hsk_level - 1] : 'transparent' }} />
          </View>
        )) : <Text style={{ fontSize: 24, color: colors.text, fontFamily: fonts.hanzi }}>{line.text}</Text>}
      </View>
      {line.translation_failed ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
          <Text style={{ color: colors.danger }}>Terjemahan belum tersedia</Text>
        </View>
      ) : <Text style={{ color: colors.text, lineHeight: 21 }}>{line.translation_id}</Text>}
      {clip ? <View style={{ alignSelf: 'flex-start' }}><ClipButton compact id={`${songId}-${line.index}`} clip={clip} /></View> : null}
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

  const s: SongDetail | undefined = q.data;
  const [offset, setOffset] = useState(0);
  useEffect(() => { if (s) setOffset(s.audio_offset ?? 0); }, [s?.id, s?.audio_offset]);
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <ScreenHeader />
        {q.isLoading ? <Loading label="Memuat lagu" /> : !s ? <ErrorBox message={errorMessage(q.error)} /> : (
          <>
            <View style={{ gap: 4 }}>
              <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: '700', color: colors.text }}>{s.title}</Text>
              <Text style={{ color: colors.textMuted }}>{s.artist}</Text>
            </View>
            {s.status === 'ready' ? <Badge category={s.category} level={s.song_level} /> : <Text style={{ color: s.status === 'failed' ? colors.danger : colors.primary, fontWeight: '600' }}>{s.status === 'failed' ? 'Impor gagal' : 'Sedang diproses'}</Text>}
            {s.status === 'ready' ? (
              <>
                <Button title="Belajar lagu ini" icon="school" onPress={() => router.push({ pathname: '/study/[id]', params: { id: s.id } })} />
                {s.level_distribution ? <Distribution dist={s.level_distribution} /> : null}
                {s.translation_failed_lines > 0 ? (
                  <View style={{ gap: 8 }}>
                    <ErrorBox message={`${s.translation_failed_lines} baris belum punya terjemahan.`} />
                    <Button title="Terjemahkan ulang" variant="ghost" loading={retry.isPending} onPress={() => retry.mutate()} />
                    {retry.isError ? <ErrorBox message={errorMessage(retry.error)} /> : null}
                  </View>
                ) : null}
                <Text accessibilityRole="header" style={{ fontWeight: '700', color: colors.text, marginTop: 4 }}>Lirik</Text>
                {s.has_audio ? (
                  <View style={{ gap: 4 }}>
                    <Text style={{ color: colors.textMuted }}>Klip audio terlalu cepat atau lambat? Geser untuk semua baris lagu ini.</Text>
                    <OffsetStepper value={offset} onChange={(n) => { setOffset(n); void songsApi.setAudioOffset(s.id, n).catch(() => undefined); }} />
                  </View>
                ) : null}
                {s.lines.map((l) => <LyricLine key={l.index} line={l} songId={s.id} clip={s.has_audio ? shifted({ url: `/songs/${s.id}/audio`, start: l.time, end: l.end }, offset) : null} />)}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
