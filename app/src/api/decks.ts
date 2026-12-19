import { api } from './client';

export type Deck = { id: string; name: string; description: string | null; total_songs: number; thumbnails: string[]; songs: { id: string; title: string; artist: string }[] };

export const decksApi = {
  async list(): Promise<Deck[]> { return (await api.get('/decks')).data.data; },
  async create(name: string): Promise<Deck> { return (await api.post('/decks', { name })).data.data; },
  async remove(id: string): Promise<void> { await api.delete(`/decks/${id}`); },
  async addSong(deckId: string, songId: string): Promise<Deck> { return (await api.post(`/decks/${deckId}/songs`, { song_id: songId })).data.data; },
};
