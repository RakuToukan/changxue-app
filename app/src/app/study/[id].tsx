import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { studyApi, type Rating, type StudyCard } from '@/api/study';
import { Button, ErrorBox } from '@/components/ui';
import { colors, hskColor } from '@/theme/colors';

const RATINGS: { r: Rating; label: string }[] = [
  { r: 'again', label: 'Lagi' },
  { r: 'hard', label: 'Sulit' },
  { r: 'good', label: 'Baik' },
  { r: 'easy', label: 'Mudah' },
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

  if (start.isLoading) return <SafeAreaView style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></SafeAreaView>;

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={{ flex: 1, padding: 20, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={{ color: colors.primary, fontWeight: '700' }}>✕ Tutup</Text></Pressable>
          <Text style={{ color: colors.textMuted }}>{done} dinilai · {queue.length} tersisa</Text>
        </View>
        {start.isError ? <ErrorBox message={errorMessage(start.error)} /> : null}
        {error ? <ErrorBox message={error} /> : null}

        {card ? (
          <Pressable accessibilityRole="button" onPress={() => setRevealed(true)} style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            {card.hsk_level ? <View style={{ backgroundColor: hskColor[card.hsk_level - 1], borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}><Text style={{ fontWeight: '700', color: '#222' }}>HSK {card.hsk_level}</Text></View> : null}
            <Text style={{ fontSize: 72, color: colors.text }}>{card.hanzi}</Text>
            {revealed ? (
              <>
                <Text style={{ fontSize: 28, color: colors.primary }}>{card.pinyin}</Text>
                <Text style={{ fontSize: 22, color: colors.text, textAlign: 'center' }}>{card.meaning_id ?? '—'}</Text>
                <View style={{ height: 1, alignSelf: 'stretch', backgroundColor: colors.border }} />
                <Text style={{ fontSize: 16, color: colors.textMuted, textAlign: 'center' }}>{card.line_text}</Text>
                {card.line_translation ? <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{card.line_translation}</Text> : null}
              </>
            ) : <Text style={{ color: colors.textMuted }}>Ketuk untuk melihat jawaban</Text>}
          </Pressable>
        ) : !start.isError ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{done ? 'Sesi selesai 🎉' : 'Tidak ada kartu jatuh tempo'}</Text>
            {done ? <Button title="Lanjut kartu berikutnya" variant="ghost" onPress={() => void more()} /> : null}
            <Button title="Kembali" onPress={() => router.back()} />
          </View>
        ) : <View style={{ flex: 1 }} />}

        {card && revealed ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {RATINGS.map(({ r, label }) => <Button key={r} title={label} onPress={() => void rate(r)} disabled={busy} variant={r === 'again' ? 'danger' : 'primary'} style={{ flex: 1 }} />)}
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
