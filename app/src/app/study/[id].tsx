import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { studyApi, type Rating, type StudyCard } from '@/api/study';
import { ClipButton, OffsetStepper, shifted } from '@/components/ClipButton';
import { songsApi } from '@/api/songs';
import { playClip } from '@/lib/clip';
import { Button, ErrorBox, Loading, ScreenHeader, goBack } from '@/components/ui';
import { colors, fonts, hskColor } from '@/theme/colors';

const RATINGS: { r: Rating; label: string; variant: 'danger' | 'ghost' | 'primary' }[] = [
  { r: 'again', label: 'Lagi', variant: 'danger' },
  { r: 'hard', label: 'Sulit', variant: 'ghost' },
  { r: 'good', label: 'Baik', variant: 'ghost' },
  { r: 'easy', label: 'Mudah', variant: 'primary' },
];

/** Sesi SM-2 untuk satu lagu (`/study/<songId>`) atau satu deck (`/study/<deckId>?kind=deck`). */
export default function Study() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind?: string }>();
  const session = useRef<string | null>(null);
  const [queue, setQueue] = useState<StudyCard[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Offset audio per lagu; nilai awal dari server, diubah lokal lalu disimpan agar kartu berikutnya ikut.
  const [offsets, setOffsets] = useState<Record<string, number>>({});

  const start = useQuery({
    queryKey: ['study-start', id, kind],
    queryFn: () => studyApi.start(kind === 'deck' ? { deck_id: id } : { song_id: id }),
    gcTime: 0,
    staleTime: Infinity,
  });
  useEffect(() => {
    if (start.data && !session.current) { session.current = start.data.session_id; setQueue(start.data.cards); }
  }, [start.data]);

  const card = queue[0];
  const total = done + queue.length;

  async function rate(rating: Rating) {
    if (!card || !session.current) return;
    setBusy(true); setError('');
    try {
      await studyApi.review(session.current, card.card_id, rating);
      setQueue((q) => q.slice(1)); setRevealed(false); setDone((n) => n + 1);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }

  async function more() {
    if (!session.current) return;
    try { setQueue((await studyApi.start({ session_id: session.current })).cards); } catch (e) { setError(errorMessage(e)); }
  }

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={{ flex: 1, padding: 16, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <ScreenHeader closeIcon="close" />
        {start.isLoading ? <Loading label="Menyiapkan kartu" /> : null}
        {start.isError ? <ErrorBox message={errorMessage(start.error)} /> : null}
        {error ? <ErrorBox message={error} /> : null}

        {card ? (
          <>
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: done }} style={{ height: 6, borderRadius: 3, backgroundColor: colors.track, overflow: 'hidden' }}>
              <View style={{ width: `${total ? (done / total) * 100 : 0}%`, height: '100%', backgroundColor: colors.primary }} />
            </View>
            <Text style={{ color: colors.textMuted, fontVariant: ['tabular-nums'] }}>Kartu {done + 1} dari {total}</Text>
            <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={revealed ? `${card.hanzi}, ${card.pinyin}, ${card.meaning_id ?? ''}` : `${card.hanzi}. Ketuk untuk melihat jawaban`}
              onPress={() => setRevealed(true)}
              disabled={revealed}
              style={{ flex: 1, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 14 }}
            >
              {card.hsk_level ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: hskColor[card.hsk_level - 1] }} />
                  <Text style={{ color: colors.textMuted, fontWeight: '600' }}>HSK {card.hsk_level}</Text>
                </View>
              ) : null}
              <Text style={{ fontSize: 80, color: colors.text, fontFamily: fonts.hanzi }}>{card.hanzi}</Text>
              {revealed ? (
                <View style={{ alignItems: 'center', gap: 10, alignSelf: 'stretch' }}>
                  <Text style={{ fontSize: 26, color: colors.primary }}>{card.pinyin}</Text>
                  <Text style={{ fontSize: 22, fontWeight: '600', color: colors.text, textAlign: 'center' }}>{card.meaning_id ?? 'Arti belum tersedia'}</Text>
                  <View style={{ height: 1, alignSelf: 'stretch', backgroundColor: colors.border, marginVertical: 4 }} />
                  {card.line_tokens?.length ? (
                    <View accessible accessibilityLabel={`${card.line_text}. ${card.line_tokens.map((t) => t.pinyin).filter(Boolean).join(' ')}`} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 8, rowGap: 4 }}>
                      {card.line_tokens.map((t, i) => (
                        <View key={i} style={{ alignItems: 'center' }}>
                          <Text style={{ fontSize: 12, color: colors.textMuted }}>{t.pinyin || ' '}</Text>
                          <Text style={{ fontSize: 20, fontFamily: fonts.hanzi, color: t.hanzi === card.hanzi ? colors.primary : colors.text, fontWeight: t.hanzi === card.hanzi ? '700' : '400' }}>{t.hanzi}</Text>
                        </View>
                      ))}
                    </View>
                  ) : <Text style={{ fontSize: 18, color: colors.text, textAlign: 'center', fontFamily: fonts.hanzi }}>{card.line_text}</Text>}
                  {card.line_translation ? <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{card.line_translation}</Text> : null}
                </View>
              ) : <Text style={{ color: colors.textMuted }}>Ketuk untuk melihat jawaban</Text>}
            </Pressable>
            {revealed && card.audio ? (
              // Di luar Pressable kartu: tombol di dalam tombol tidak valid di HTML.
              <View style={{ alignItems: 'center', paddingBottom: 16 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                  <ClipButton id={`card-${card.card_id}`} clip={shifted(card.audio, offsets[card.song_id] ?? card.audio.offset)} label="Putar klip" />
                  <OffsetStepper
                    value={offsets[card.song_id] ?? card.audio.offset}
                    onChange={(n) => {
                      setOffsets((o) => ({ ...o, [card.song_id]: n }));
                      void songsApi.setAudioOffset(card.song_id, n).catch(() => setError('Offset audio gagal disimpan.'));
                      void playClip(`card-${card.card_id}`, shifted(card.audio!, n));
                    }}
                  />
                </View>
              </View>
            ) : null}
            </View>
            {revealed ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {RATINGS.map(({ r, label, variant }) => <Button key={r} title={label} variant={variant} disabled={busy} onPress={() => void rate(r)} style={{ flex: 1, paddingHorizontal: 4 }} />)}
              </View>
            ) : <View style={{ minHeight: 48 }} />}
          </>
        ) : !start.isLoading && !start.isError ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Text style={{ fontSize: 64, color: colors.primary, fontFamily: fonts.hanzi }}>{done ? '完' : '空'}</Text>
            <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '700', color: colors.text }}>{done ? `${done} kartu dinilai` : 'Tidak ada kartu jatuh tempo'}</Text>
            <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{done ? 'Kartu yang kamu nilai akan muncul lagi sesuai jadwal SM-2.' : 'Semua kartu lagu ini sudah dijadwalkan. Kembali lagi nanti.'}</Text>
            <View style={{ alignSelf: 'stretch', gap: 8 }}>
              {done ? <Button title="Lanjut kartu berikutnya" variant="ghost" onPress={() => void more()} /> : null}
              <Button title="Selesai" onPress={goBack} />
            </View>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
