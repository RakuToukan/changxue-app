import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { songsApi, type Category, type Song } from '@/api/songs';
import { Badge, Button, ErrorBox, Loading } from '@/components/ui';
import { colors, fonts } from '@/theme/colors';

const FILTERS: { key: Category | null; label: string }[] = [
  { key: null, label: 'Semua' },
  { key: 'mudah', label: 'Mudah' },
  { key: 'sedang', label: 'Sedang' },
  { key: 'sulit', label: 'Sulit' },
];

function SongRow({ song }: { song: Song }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${song.title}, ${song.artist}`}
      onPress={() => router.push({ pathname: '/song/[id]', params: { id: song.id } })}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, backgroundColor: pressed ? colors.muted : colors.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: colors.border })}
    >
      {song.thumbnail_url ? <Image source={{ uri: song.thumbnail_url }} accessibilityIgnoresInvertColors style={{ width: 72, height: 72, borderRadius: 8, backgroundColor: colors.muted }} /> : <View style={{ width: 72, height: 72, borderRadius: 8, backgroundColor: colors.muted }} />}
      <View style={{ flex: 1, gap: 4, justifyContent: 'center' }}>
        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{song.title}</Text>
        <Text numberOfLines={1} style={{ color: colors.textMuted }}>{song.artist || 'Artis tidak diketahui'}</Text>
        {song.status === 'processing' ? <Text style={{ color: colors.primary, fontWeight: '600' }}>Sedang diproses</Text>
          : song.status === 'failed' ? <Text style={{ color: colors.danger, fontWeight: '600' }}>Impor gagal</Text>
          : <Badge category={song.category} level={song.song_level} />}
      </View>
    </Pressable>
  );
}

export default function Songs() {
  const [category, setCategory] = useState<Category | null>(null);
  const q = useQuery({
    queryKey: ['songs', category],
    queryFn: () => songsApi.list(category),
    // Lagu yang masih diproses: muat ulang berkala sampai statusnya berubah.
    refetchInterval: (query) => (query.state.data?.some((s) => s.status === 'processing') ? 3000 : false),
  });

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={{ padding: 16, gap: 14, flex: 1, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
          <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: '700', color: colors.text }}>Lagu</Text>
          <Text aria-hidden style={{ fontSize: 20, color: colors.primary, fontFamily: fonts.hanzi }}>唱学</Text>
        </View>
        <Button title="Tambah lagu" icon="add" onPress={() => router.push('/add-song')} />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {FILTERS.map((f) => {
            const on = category === f.key;
            return (
              <Pressable
                key={f.label}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setCategory(f.key)}
                style={{ minHeight: 40, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 8, backgroundColor: on ? colors.text : colors.surface, borderWidth: 1, borderColor: on ? colors.text : colors.border }}
              >
                <Text style={{ fontWeight: '600', color: on ? colors.surface : colors.text }}>{f.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {q.isError ? <ErrorBox message={errorMessage(q.error)} /> : null}
        {q.isLoading ? <Loading label="Memuat lagu" /> : (
          <FlatList
            data={q.data ?? []}
            keyExtractor={(s) => s.id}
            contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
            renderItem={({ item }) => <SongRow song={item} />}
            ListEmptyComponent={
              category ? (
                <View style={{ alignItems: 'center', gap: 6, marginTop: 40 }}>
                  <Text style={{ fontWeight: '700', color: colors.text }}>Belum ada lagu {category}</Text>
                  <Text style={{ color: colors.textMuted, textAlign: 'center' }}>Pilih "Semua" untuk melihat seluruh lagu.</Text>
                </View>
              ) : (
                <View style={{ alignItems: 'center', gap: 6, marginTop: 40 }}>
                  <Text style={{ fontSize: 48, color: colors.border, fontFamily: fonts.hanzi }}>歌</Text>
                  <Text style={{ fontWeight: '700', color: colors.text }}>Perpustakaanmu masih kosong</Text>
                  <Text style={{ color: colors.textMuted, textAlign: 'center' }}>Tempel tautan YouTube lagu Mandarin lewat tombol Tambah lagu.</Text>
                </View>
              )
            }
            refreshing={q.isRefetching}
            onRefresh={() => void q.refetch()}
          />
        )}
      </View>
    </SafeAreaView>
  );
}
