import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage, errorStatus } from '@/api/client';
import { songsApi, type JobStatus } from '@/api/songs';
import { Button, ErrorBox, ScreenHeader, TextField } from '@/components/ui';
import { POLL_MS } from '@/lib/config';
import { colors } from '@/theme/colors';

const STAGES: { key: JobStatus; label: string; hint: string }[] = [
  { key: 'queued', label: 'Dalam antrean', hint: 'Menunggu giliran diproses' },
  { key: 'fetching', label: 'Mengambil lirik', hint: 'Metadata YouTube dan lirik bersinkron' },
  { key: 'analyzing', label: 'Menganalisis kata', hint: 'Pinyin dan level HSK tiap kata' },
  { key: 'translating', label: 'Menerjemahkan', hint: 'Terjemahan Indonesia per baris' },
];

const ERROR_TEXT: Record<string, string> = {
  LYRICS_NOT_FOUND: 'Lirik bersinkron berhuruf Mandarin untuk lagu ini tidak ada di LRCLIB. Coba lagu lain.',
  NLP_TIMEOUT: 'Layanan terjemahan terlalu lama menjawab. Coba lagi beberapa menit lagi.',
  NLP_UNREACHABLE: 'Layanan terjemahan tidak terjangkau. Coba lagi nanti.',
};

function Step({ label, hint, state }: { label: string; hint: string; state: 'done' | 'active' | 'todo' }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 44 }}>
      <View style={{ width: 28, alignItems: 'center' }}>
        {state === 'done' ? <Ionicons name="checkmark-circle" size={24} color={colors.success} />
          : state === 'active' ? <ActivityIndicator size="small" color={colors.primary} />
          : <Ionicons name="ellipse-outline" size={22} color={colors.border} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: state === 'active' ? '700' : '500', color: state === 'todo' ? colors.textMuted : colors.text }}>{label}</Text>
        {state === 'active' ? <Text style={{ color: colors.textMuted, fontSize: 13 }}>{hint}</Text> : null}
      </View>
    </View>
  );
}

export default function AddSong() {
  const qc = useQueryClient();
  const [url, setUrl] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [songId, setSongId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const job = useQuery({
    queryKey: ['job', jobId],
    queryFn: () => songsApi.job(jobId!),
    enabled: !!jobId,
    refetchInterval: (q) => (q.state.data && ['done', 'failed'].includes(q.state.data.status) ? false : POLL_MS),
  });
  const status: JobStatus | null = job.data?.status ?? (jobId ? 'queued' : null);

  async function submit() {
    setBusy(true); setError('');
    try {
      const r = await songsApi.import(url.trim());
      setJobId(r.job_id); setSongId(r.song_id);
      void qc.invalidateQueries({ queryKey: ['songs'] });
    } catch (e) {
      setError(errorStatus(e) === 409 ? 'Lagu ini sudah ada di perpustakaanmu.' : errorMessage(e));
    } finally { setBusy(false); }
  }

  const idx = STAGES.findIndex((s) => s.key === status);

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Tambah lagu" closeIcon="close" />
        {!jobId ? (
          <>
            <Text style={{ color: colors.textMuted, lineHeight: 21 }}>Tempel tautan lagu Mandarin dari YouTube. Liriknya diambil dari LRCLIB, jadi lagu harus punya lirik bersinkron.</Text>
            <TextField label="Tautan YouTube" placeholder="https://www.youtube.com/watch?v=…" value={url} onChangeText={setUrl} keyboardType="url" onSubmitEditing={() => url.trim() && void submit()} />
            {error ? <ErrorBox message={error} /> : null}
            <Button title="Impor lagu" onPress={submit} loading={busy} disabled={!url.trim()} />
          </>
        ) : (
          <View style={{ gap: 4 }}>
            <View accessibilityLiveRegion="polite" style={{ gap: 2 }}>
              {STAGES.map((s, i) => (
                <Step key={s.key} label={s.label} hint={s.hint} state={status === 'done' || (status !== 'failed' && idx > i) ? 'done' : status !== 'failed' && idx === i ? 'active' : 'todo'} />
              ))}
              <Step label="Selesai" hint="" state={status === 'done' ? 'done' : 'todo'} />
            </View>
            {status === 'failed' ? <ErrorBox message={ERROR_TEXT[job.data?.error_code ?? ''] ?? `Impor gagal (${job.data?.error_code ?? 'kesalahan tidak dikenal'}).`} /> : null}
            {job.isError ? <ErrorBox message={errorMessage(job.error)} /> : null}
            <View style={{ gap: 10, marginTop: 12 }}>
              {status === 'done' && songId ? <Button title="Buka lagu" onPress={() => router.replace({ pathname: '/song/[id]', params: { id: songId } })} /> : null}
              {status === 'failed' ? <Button title="Coba tautan lain" variant="ghost" onPress={() => { setJobId(null); setSongId(null); }} /> : null}
              {status !== 'done' && status !== 'failed' ? <Text style={{ color: colors.textMuted, fontSize: 13 }}>Boleh ditutup. Lagu terus diproses dan muncul di daftar.</Text> : null}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
