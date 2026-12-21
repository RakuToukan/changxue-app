import { api } from './client';

export type Rating = 'again' | 'hard' | 'good' | 'easy';
export type StudyCard = {
  card_id: string; hanzi: string; pinyin: string; meaning_id: string | null; hsk_level: number | null;
  line_text: string; line_tokens: { hanzi: string; pinyin: string }[]; line_translation: string | null; audio: { url: string; start: number; end: number; offset: number } | null; song_id: string; song_title: string;
};
export type Session = { session_id: string; cards: StudyCard[] };

export const studyApi = {
  async start(scope: { song_id?: string; deck_id?: string; session_id?: string }): Promise<Session> {
    return (await api.post('/study/session', { ...scope, limit: 20 })).data.data;
  },
  async review(sessionId: string, cardId: string, rating: Rating) {
    return (await api.post('/study/review', { session_id: sessionId, card_id: cardId, rating })).data.data as { interval_days: number };
  },
};
