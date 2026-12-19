import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { decksApi } from '@/api/decks';
import { songsApi } from '@/api/songs';
import { Button, ErrorBox, Loading, TextField } from '@/components/ui';
import { colors, fonts } from '@/theme/colors';

export default function Decks() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [pickFor, setPickFor] = useState<string | null>(null);
  const decks = useQuery({ queryKey: ['decks'], queryFn: decksApi.list });
  const songs = useQuery({ queryKey: ['songs', null], queryFn: () => songsApi.list(null), enabled: !!pickFor });
  const inval = () => void qc.invalidateQueries({ queryKey: ['decks'] });
  const create = useMutation({ mutationFn: () => decksApi.create(name.trim()), onSuccess: () => { setName(''); inval(); } });
  const remove = useMutation({ mutationFn: decksApi.remove, onSuccess: inval });
  const add = useMutation({ mutationFn: ({ d, s }: { d: string; s: string }) => decksApi.addSong(d, s), onSuccess: () => { setPickFor(null); inval(); } });
  const err = create.error ?? remove.error ?? add.error ?? decks.error;

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={{ padding: 16, gap: 14, flex: 1, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: '700', color: colors.text }}>Deck</Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><TextField label="Deck baru" value={name} onChangeText={setName} placeholder="Mis. Lagu Teresa Teng" onSubmitEditing={() => name.trim() && create.mutate()} /></View>
          <Button title="Buat" onPress={() => create.mutate()} loading={create.isPending} disabled={!name.trim()} />
        </View>
        {err ? <ErrorBox message={errorMessage(err)} /> : null}
        {decks.isLoading ? <Loading label="Memuat deck" /> : (
          <FlatList
            data={decks.data ?? []}
            keyExtractor={(d) => d.id}
            contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
            ListEmptyComponent={
              <View style={{ alignItems: 'center', gap: 6, marginTop: 32 }}>
                <Text style={{ fontSize: 48, color: colors.border, fontFamily: fonts.hanzi }}>卡</Text>
                <Text style={{ fontWeight: '700', color: colors.text }}>Belum ada deck</Text>
                <Text style={{ color: colors.textMuted, textAlign: 'center' }}>Deck mengelompokkan beberapa lagu dalam satu sesi belajar.</Text>
              </View>
            }
            renderItem={({ item: d }) => (
              <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 14, gap: 10, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{d.name}</Text>
                <Text style={{ color: colors.textMuted }}>{d.total_songs ? `${d.total_songs} lagu: ${d.songs.map((s) => s.title).join(', ')}` : 'Belum ada lagu'}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button title="Belajar" style={{ flex: 1 }} disabled={!d.total_songs} onPress={() => router.push({ pathname: '/study/[id]', params: { id: d.id, kind: 'deck' } })} />
                  <Button title="Tambah lagu" variant="ghost" style={{ flex: 1 }} onPress={() => setPickFor(pickFor === d.id ? null : d.id)} />
                  <Button title="Hapus" variant="danger" onPress={() => remove.mutate(d.id)} />
                </View>
                {pickFor === d.id ? (
                  <View style={{ gap: 6 }}>
                    {songs.isLoading ? <Loading label="Memuat lagu" /> : null}
                    {(songs.data ?? []).filter((s) => s.status === 'ready').map((s) => (
                      <Pressable key={s.id} accessibilityRole="button" onPress={() => add.mutate({ d: d.id, s: s.id })} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, backgroundColor: pressed ? colors.border : colors.muted })}>
                        <Text style={{ color: colors.text }}>{s.title}</Text>
                      </Pressable>
                    ))}
                    {songs.data && !songs.data.some((s) => s.status === 'ready') ? <Text style={{ color: colors.textMuted }}>Belum ada lagu yang siap. Impor lagu dulu di tab Lagu.</Text> : null}
                  </View>
                ) : null}
              </View>
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}
