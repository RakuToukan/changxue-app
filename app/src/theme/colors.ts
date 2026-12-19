export const colors = {
  primary: '#5B5BF0',
  primaryText: '#FFFFFF',
  background: '#F6F4FC',
  surface: '#FFFFFF',
  muted: '#F1F0F6',
  text: '#111111',
  textMuted: '#55556B',
  border: '#E4E3EC',
  danger: '#D93025',
  dangerSoft: '#FFE2E2',
  success: '#16A34A',
  successSoft: '#D1EBD6',
  track: '#DDDCE3',
  tint: '#EFEEFC',
};

/** Warna badge kategori kesulitan. */
export const categoryColor: Record<string, { bg: string; fg: string }> = {
  mudah: { bg: '#D1EBD6', fg: '#14532D' },
  sedang: { bg: '#FFF0C2', fg: '#6B4E00' },
  sulit: { bg: '#FFE2E2', fg: '#8A1C14' },
};

/** Satu warna per level HSK 1-6 untuk bar distribusi. */
export const hskColor = ['#7BC47F', '#A8CF6B', '#E7D04F', '#F2A93B', '#EC7A45', '#D9534F'];
