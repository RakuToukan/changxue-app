import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Image, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { decksApi } from '@/api/decks';
import { songsApi, type Category, type Song } from '@/api/songs';
import { Badge, Button, ErrorBox, Loading } from '@/components/ui';
import { colors, fonts } from '@/theme/colors';

const FILTERS: { key: Category | null; label: string }[] = [
  { key: null, label: 'Semua' },
  { key: 'mudah', label: 'Mudah' },
  { key: 'sedang', label: 'Sedang' },
  { key: 'sulit', label: 'Sulit' },
];

function SongRow({ song, onMenu }: { song: Song; onMenu: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'stretch', backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${song.title}, ${song.artist}`}
        onPress={() => router.push({ pathname: '/song/[id]', params: { id: song.id } })}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', gap: 12, padding: 12, borderTopLeftRadius: 12, borderBottomLeftRadius: 12, backgroundColor: pressed ? colors.muted : 'transparent' })}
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Menu untuk ${song.title}`}
        hitSlop={4}
        onPress={onMenu}
        style={({ pressed }) => ({ width: 48, alignItems: 'center', justifyContent: 'center', borderTopRightRadius: 12, borderBottomRightRadius: 12, backgroundColor: pressed ? colors.muted : 'transparent' })}
      >
        <Ionicons name="ellipsis-vertical" size={22} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

type Step = 'menu' | 'deck' | 'delete';

function MenuItem({ icon, label, onPress, disabled, danger, hint }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean; danger?: boolean; hint?: string }) {
  const fg = danger ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? colors.muted : 'transparent', opacity: disabled ? 0.45 : 1 })}
    >
      <Ionicons name={icon} size={22} color={fg} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, fontWeight: '600', color: fg }}>{label}</Text>
        {hint ? <Text style={{ fontSize: 13, color: colors.textMuted }}>{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

function SongMenu({ song, onClose, onNotice }: { song: Song; onClose: () => void; onNotice: (m: string) => void }) {
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>('menu');
  const ready = song.status === 'ready';
  const processing = song.status === 'processing';
  const decks = useQuery({ queryKey: ['decks'], queryFn: decksApi.list, enabled: step === 'deck' });

  const retranslate = useMutation({
    mutationFn: () => songsApi.retranslate(song.id),
    onSuccess: () => { onNotice(`Terjemah ulang "${song.title}" berjalan di latar. Buka lagunya beberapa saat lagi.`); onClose(); },
  });
  const fetchAudio = useMutation({
    mutationFn: () => songsApi.fetchAudio(song.id),
    onSuccess: () => {
      onNotice(`Unduh audio "${song.title}" berjalan di latar. Muat ulang daftar beberapa saat lagi.`);
      setTimeout(() => void qc.invalidateQueries({ queryKey: ['songs'] }), 15000);
      onClose();
    },
  });
  const addToDeck = useMutation({
    mutationFn: (d: { id: string; name: string }) => decksApi.addSong(d.id, song.id).then(() => d.name),
    onSuccess: (name) => { void qc.invalidateQueries({ queryKey: ['decks'] }); onNotice(`"${song.title}" dimasukkan ke deck ${name}.`); onClose(); },
  });
  const remove = useMutation({
    mutationFn: () => songsApi.remove(song.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['songs'] });
      void qc.invalidateQueries({ queryKey: ['decks'] });
      onNotice(`"${song.title}" dihapus.`);
      onClose();
    },
  });
  const err = retranslate.error ?? fetchAudio.error ?? addToDeck.error ?? remove.error ?? (step === 'deck' ? decks.error : null);

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable accessibilityLabel="Tutup menu" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(30,25,21,0.45)', justifyContent: 'center', padding: 20 }}>
        <Pressable accessible={false} onPress={() => undefined} style={{ alignSelf: 'center', width: '100%', maxWidth: 420, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingVertical: 8 }}>
          <Text numberOfLines={1} accessibilityRole="header" style={{ paddingHorizontal: 16, paddingVertical: 10, fontWeight: '700', color: colors.text }}>{song.title}</Text>
          {err ? <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}><ErrorBox message={errorMessage(err)} /></View> : null}

          {step === 'menu' ? (
            <>
              <MenuItem icon="albums-outline" label="Masukkan ke deck" disabled={!ready} hint={ready ? undefined : 'Tersedia setelah lagu selesai diimpor'} onPress={() => setStep('deck')} />
              <MenuItem icon="language-outline" label={retranslate.isPending ? 'Memulai...' : 'Terjemahkan ulang'} disabled={!ready || retranslate.isPending} hint={ready ? undefined : 'Tersedia setelah lagu selesai diimpor'} onPress={() => retranslate.mutate()} />
              {ready && !song.has_audio ? (
                <MenuItem icon="musical-notes-outline" label={fetchAudio.isPending ? 'Memulai...' : song.audio_status === 'failed' ? 'Coba unduh audio lagi' : 'Unduh audio'} disabled={fetchAudio.isPending} hint="Untuk memutar klip per baris lirik" onPress={() => fetchAudio.mutate()} />
              ) : null}
              <MenuItem icon="trash-outline" label="Hapus" danger disabled={processing} hint={processing ? 'Tunggu sampai proses impor selesai' : undefined} onPress={() => setStep('delete')} />
            </>
          ) : null}

          {step === 'deck' ? (
            <View>
              <Text style={{ paddingHorizontal: 16, paddingBottom: 6, color: colors.textMuted }}>Pilih deck</Text>
              {decks.isLoading ? <Loading label="Memuat deck" /> : (decks.data ?? []).length === 0 ? (
                <Text style={{ paddingHorizontal: 16, paddingVertical: 10, color: colors.textMuted }}>Belum ada deck. Buat dulu di tab Deck.</Text>
              ) : (decks.data ?? []).map((d) => {
                const already = d.songs.some((x) => x.id === song.id);
                return <MenuItem key={d.id} icon={already ? 'checkmark-circle' : 'albums-outline'} label={d.name} hint={already ? 'Sudah ada di deck ini' : `${d.total_songs} lagu`} disabled={already || addToDeck.isPending} onPress={() => addToDeck.mutate({ id: d.id, name: d.name })} />;
              })}
              <MenuItem icon="chevron-back" label="Kembali" onPress={() => setStep('menu')} />
            </View>
          ) : null}

          {step === 'delete' ? (
            <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 12 }}>
              <Text style={{ color: colors.text, lineHeight: 21 }}>Hapus lagu ini? Kartu belajar dan keanggotaannya di deck ikut terhapus. Tindakan ini tidak bisa dibatalkan.</Text>
              <Button title="Hapus lagu" variant="danger" icon="trash-outline" loading={remove.isPending} onPress={() => remove.mutate()} />
              <Button title="Batal" variant="ghost" onPress={() => setStep('menu')} />
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export default function Songs() {
  const [category, setCategory] = useState<Category | null>(null);
  const [menuFor, setMenuFor] = useState<Song | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
        {notice ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Tutup pemberitahuan" onPress={() => setNotice(null)} style={{ backgroundColor: colors.successSoft, borderRadius: 8, padding: 12 }}>
            <Text style={{ color: colors.success, fontWeight: '600' }}>{notice}</Text>
          </Pressable>
        ) : null}
        {q.isError ? <ErrorBox message={errorMessage(q.error)} /> : null}
        {q.isLoading ? <Loading label="Memuat lagu" /> : (
          <FlatList
            data={q.data ?? []}
            keyExtractor={(s) => s.id}
            contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
            renderItem={({ item }) => <SongRow song={item} onMenu={() => setMenuFor(item)} />}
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
      {menuFor ? <SongMenu song={menuFor} onClose={() => setMenuFor(null)} onNotice={setNotice} /> : null}
    </SafeAreaView>
  );
}
