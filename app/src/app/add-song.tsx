import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage, errorStatus } from '@/api/client';
import { songsApi, type JobStatus } from '@/api/songs';
import { Button, ErrorBox, TextField } from '@/components/ui';
import { POLL_MS } from '@/lib/config';
import { colors } from '@/theme/colors';

const STAGES: { key: JobStatus; label: string }[] = [
  { key: 'fetching', label: 'Mengambil lirik' },
  { key: 'analyzing', label: 'Menganalisis kata dan level HSK' },
  { key: 'translating', label: 'Menerjemahkan' },
  { key: 'done', label: 'Selesai' },
];

const ERROR_TEXT: Record<string, string> = {
  LYRICS_NOT_FOUND: 'Lirik bersinkron untuk lagu ini tidak ditemukan di LRCLIB. Coba lagu lain.',
  NLP_TIMEOUT: 'Layanan terjemahan terlalu lama menjawab. Coba lagi nanti.',
  NLP_UNREACHABLE: 'Layanan terjemahan tidak terjangkau. Coba lagi nanti.',
};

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
  const status = job.data?.status ?? (jobId ? 'queued' : null);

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

  const idx = status ? STAGES.findIndex((s) => s.key === status) : -1;

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>Tambah lagu</Text>
        {!jobId ? (
          <>
            <TextField label="Tautan YouTube" placeholder="https://www.youtube.com/watch?v=…" value={url} onChangeText={setUrl} keyboardType="url" />
            {error ? <ErrorBox message={error} /> : null}
            <Button title="Impor" onPress={submit} loading={busy} disabled={!url.trim()} />
          </>
        ) : (
          <View style={{ gap: 10 }}>
            {STAGES.map((s, i) => {
              const failedHere = status === 'failed';
              const done = status === 'done' || (idx > i);
              const active = !failedHere && idx === i && status !== 'done';
              return (
                <View key={s.key} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <Text style={{ width: 24, fontSize: 18 }}>{done ? '✓' : active ? '…' : '○'}</Text>
                  <Text style={{ color: done || active ? colors.text : colors.textMuted, fontWeight: active ? '700' : '400' }}>{s.label}</Text>
                </View>
              );
            })}
            {status === 'queued' ? <Text style={{ color: colors.textMuted }}>Dalam antrean…</Text> : null}
            {status === 'failed' ? <ErrorBox message={ERROR_TEXT[job.data?.error_code ?? ''] ?? `Impor gagal (${job.data?.error_code ?? 'tidak diketahui'}).`} /> : null}
            {job.isError ? <ErrorBox message={errorMessage(job.error)} /> : null}
            {status === 'done' && songId ? (
              <Button title="Buka lagu" onPress={() => router.replace({ pathname: '/song/[id]', params: { id: songId } })} />
            ) : null}
            {status === 'failed' ? <Button title="Coba tautan lain" variant="ghost" onPress={() => { setJobId(null); setSongId(null); }} /> : null}
          </View>
        )}
        <Button title="Tutup" variant="ghost" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
