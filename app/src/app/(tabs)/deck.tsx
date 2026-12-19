import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { decksApi } from '@/api/decks';
import { songsApi } from '@/api/songs';
import { Button, ErrorBox, TextField } from '@/components/ui';
import { colors } from '@/theme/colors';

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
      <View style={{ padding: 16, gap: 12, flex: 1, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>Deck</Text>
        <TextField label="Deck baru" value={name} onChangeText={setName} placeholder="Nama deck" />
        <Button title="Buat deck" onPress={() => create.mutate()} loading={create.isPending} disabled={!name.trim()} />
        {err ? <ErrorBox message={errorMessage(err)} /> : null}
        <FlatList
          data={decks.data ?? []}
          keyExtractor={(d) => d.id}
          contentContainerStyle={{ gap: 10 }}
          ListEmptyComponent={<Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 24 }}>Belum ada deck.</Text>}
          renderItem={({ item: d }) => (
            <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{d.name}</Text>
              <Text style={{ color: colors.textMuted }}>{d.total_songs} lagu{d.songs.length ? ` · ${d.songs.map((s) => s.title).join(', ')}` : ''}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Belajar" style={{ flex: 1 }} disabled={!d.total_songs} onPress={() => router.push({ pathname: '/study/[id]', params: { id: d.id, kind: 'deck' } })} />
                <Button title="+ Lagu" variant="ghost" style={{ flex: 1 }} onPress={() => setPickFor(pickFor === d.id ? null : d.id)} />
                <Button title="Hapus" variant="danger" onPress={() => remove.mutate(d.id)} />
              </View>
              {pickFor === d.id ? (
                <View style={{ gap: 6 }}>
                  {(songs.data ?? []).filter((s) => s.status === 'ready').map((s) => (
                    <Pressable key={s.id} accessibilityRole="button" onPress={() => add.mutate({ d: d.id, s: s.id })} style={{ padding: 10, borderRadius: 10, backgroundColor: colors.tint }}>
                      <Text style={{ color: colors.text }}>{s.title}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          )}
        />
      </View>
    </SafeAreaView>
  );
}
