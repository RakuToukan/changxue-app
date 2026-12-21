import { api } from './client';

export type Category = 'mudah' | 'sedang' | 'sulit';
export type SongStatus = 'processing' | 'ready' | 'failed';
export type Token = { hanzi: string; pinyin: string; hsk_level: number | null; meaning_id: string | null };
export type Line = { index: number; time: number; end: number; text: string; translation_id: string | null; translation_failed: boolean; tokens: Token[] };

export type Song = {
  id: string;
  youtube_id: string;
  title: string;
  artist: string;
  thumbnail_url: string | null;
  status: SongStatus;
  song_level: number | null;
  category: Category | null;
  level_distribution: Record<string, number> | null;
  has_audio: boolean;
  audio_status: 'ready' | 'failed' | null;
  audio_offset: number;
};
export type SongDetail = Song & { lines: Line[]; translation_failed_lines: number };

export type JobStatus = 'queued' | 'fetching' | 'analyzing' | 'translating' | 'done' | 'failed';
export type Job = { id: string; song_id: string; status: JobStatus; error_code: string | null; error_message: string | null; attempts: number; stage_timings: Record<string, number> };

export const songsApi = {
  async list(category?: Category | null, level?: number | null): Promise<Song[]> {
    const r = await api.get('/songs', { params: { limit: 100, ...(category && { category }), ...(level && { level }) } });
    return r.data.data.items;
  },
  async detail(id: string): Promise<SongDetail> {
    return (await api.get(`/songs/${id}`)).data.data;
  },
  async import(url: string): Promise<{ job_id: string; song_id: string }> {
    return (await api.post('/songs/import', { url })).data.data;
  },
  async retranslate(id: string): Promise<{ job_id: string }> {
    return (await api.post(`/songs/${id}/retranslate`)).data.data;
  },
  async fetchAudio(id: string): Promise<{ job_id: string }> {
    return (await api.post(`/songs/${id}/audio`)).data.data;
  },
  async setAudioOffset(id: string, audio_offset: number): Promise<void> {
    await api.patch(`/songs/${id}`, { audio_offset });
  },
  async remove(id: string): Promise<void> {
    await api.delete(`/songs/${id}`);
  },
  async job(id: string): Promise<Job> {
    return (await api.get(`/jobs/${id}`)).data.data;
  },
  async translateLine(line: string): Promise<string | null> {
    return (await api.post('/translate/line', { line })).data.data.translation;
  },
};
