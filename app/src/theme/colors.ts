/** Kertas dan tinta: latar krem, teks tinta, satu aksen scarlet. */
export const colors = {
  primary: '#D91E0F',      // scarlet; teks putih di atasnya 5.1:1
  primaryText: '#FFFFFF',
  primaryPressed: '#B4160A',
  background: '#F6F0E4',
  surface: '#FFFCF5',
  muted: '#EDE4D3',
  text: '#1E1915',
  textMuted: '#6A5E52',    // 5.2:1 di atas background
  border: '#DDD0BA',
  danger: '#A81C10',
  dangerSoft: '#F7DEDA',
  success: '#2F6B4F',
  successSoft: '#DCEBDD',
  track: '#E4D8C2',
  tint: '#FBE3DF',
};

/** Badge kategori kesulitan; pasangan teks/latar masing-masing ≥ 4.5:1. */
export const categoryColor: Record<string, { bg: string; fg: string }> = {
  mudah: { bg: '#DCEBDD', fg: '#1F4A35' },
  sedang: { bg: '#F6E3B0', fg: '#5C3E00' },
  sulit: { bg: '#F7DEDA', fg: '#7A1F17' },
};

/** Level HSK 1-6: satu ramp hangat dari terang ke gelap, level makin tinggi makin pekat. */
export const hskColor = ['#E6D2AE', '#DDB88A', '#D19868', '#C0744C', '#A94E38', '#862A22'];

export const fonts = {
  /** Hanzi memakai serif agar goresan terbaca; Noto Serif SC bila ada, jika tidak serif sistem. */
  hanzi: '"Noto Serif SC", "Songti SC", "SimSun", serif',
};
