import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { songsApi, type Category, type Song } from '@/api/songs';
import { useAuth } from '@/auth/AuthProvider';
import { Badge, Button, ErrorBox } from '@/components/ui';
import { colors } from '@/theme/colors';

const FILTERS: { key: Category | null; label: string }[] = [
  { key: null, label: 'Semua' },
  { key: 'mudah', label: 'Mudah' },
  { key: 'sedang', label: 'Sedang' },
  { key: 'sulit', label: 'Sulit' },
];

function SongRow({ song }: { song: Song }) {
  const processing = song.status === 'processing';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/song/[id]', params: { id: song.id } })}
      style={{ flexDirection: 'row', gap: 12, backgroundColor: colors.surface, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: colors.border }}
    >
      {song.thumbnail_url ? <Image source={{ uri: song.thumbnail_url }} style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: colors.muted }} /> : <View style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: colors.muted }} />}
      <View style={{ flex: 1, gap: 4, justifyContent: 'center' }}>
        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{song.title}</Text>
        <Text numberOfLines={1} style={{ color: colors.textMuted }}>{song.artist || '—'}</Text>
        {processing ? <Text style={{ color: colors.primary, fontWeight: '600' }}>Sedang diproses…</Text>
          : song.status === 'failed' ? <Text style={{ color: colors.danger, fontWeight: '600' }}>Impor gagal</Text>
          : <Badge category={song.category} level={song.song_level} />}
      </View>
    </Pressable>
  );
}

export default function Songs() {
  const { logout } = useAuth();
  const [category, setCategory] = useState<Category | null>(null);
  const q = useQuery({
    queryKey: ['songs', category],
    queryFn: () => songsApi.list(category),
    // Lagu yang masih diproses: muat ulang berkala sampai statusnya berubah.
    refetchInterval: (query) => (query.state.data?.some((s) => s.status === 'processing') ? 3000 : false),
  });

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={{ padding: 16, gap: 12, flex: 1, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>Lagu</Text>
          <Pressable accessibilityRole="button" onPress={() => void logout()}><Text style={{ color: colors.textMuted }}>Keluar</Text></Pressable>
        </View>
        <Button title="+ Tambah lagu" onPress={() => router.push('/add-song')} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {FILTERS.map((f) => (
            <Pressable
              key={f.label}
              accessibilityRole="button"
              accessibilityState={{ selected: category === f.key }}
              onPress={() => setCategory(f.key)}
              style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: category === f.key ? colors.primary : colors.surface, borderWidth: 1, borderColor: colors.border }}
            >
              <Text style={{ fontWeight: '600', color: category === f.key ? colors.primaryText : colors.text }}>{f.label}</Text>
            </Pressable>
          ))}
        </View>
        {q.isError ? <ErrorBox message={errorMessage(q.error)} /> : null}
        {q.isLoading ? <ActivityIndicator color={colors.primary} /> : (
          <FlatList
            data={q.data ?? []}
            keyExtractor={(s) => s.id}
            contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
            renderItem={({ item }) => <SongRow song={item} />}
            ListEmptyComponent={<Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 32 }}>{category ? 'Tidak ada lagu di kategori ini.' : 'Belum ada lagu. Tempel tautan YouTube untuk mulai.'}</Text>}
            refreshing={q.isRefetching}
            onRefresh={() => void q.refetch()}
          />
        )}
      </View>
    </SafeAreaView>
  );
}
