// Tiruan nlp-service (milik Fajar) hanya untuk pengembangan lokal dan uji kontrak /v1.
// Kamus kecil + segmentasi maksimum-maju; terjemahan = gabungan arti kata, bukan terjemahan sungguhan.
const http = require('node:http');

const D = {
  我: ['wǒ', 1, 'aku'], 你: ['nǐ', 1, 'kamu'], 他: ['tā', 1, 'dia'], 她: ['tā', 1, 'dia'], 的: ['de', 1, 'partikel kepemilikan'],
  爱: ['ài', 1, 'cinta'], 不: ['bù', 1, 'tidak'], 是: ['shì', 1, 'adalah'], 在: ['zài', 1, 'di'], 有: ['yǒu', 1, 'punya'],
  了: ['le', 1, 'partikel selesai'], 想: ['xiǎng', 1, 'ingin'], 看: ['kàn', 1, 'melihat'], 心: ['xīn', 2, 'hati'], 天: ['tiān', 1, 'langit'],
  月亮: ['yuè liang', 2, 'bulan'], 代表: ['dài biǎo', 4, 'mewakili'], 我的心: ['wǒ de xīn', 3, 'hatiku'], 思念: ['sī niàn', 4, 'merindukan'],
  时间: ['shí jiān', 2, 'waktu'], 世界: ['shì jiè', 3, 'dunia'], 永远: ['yǒng yuǎn', 4, 'selamanya'], 梦: ['mèng', 3, 'mimpi'],
  微笑: ['wēi xiào', 5, 'senyum'], 回忆: ['huí yì', 5, 'kenangan'], 孤单: ['gū dān', 6, 'kesepian'], 温柔: ['wēn róu', 6, 'lembut'],
  一个: ['yí gè', 1, 'satu'], 没有: ['méi yǒu', 1, 'tidak ada'], 知道: ['zhī dào', 2, 'tahu'], 喜欢: ['xǐ huan', 1, 'suka'],
  朋友: ['péng you', 2, 'teman'], 今天: ['jīn tiān', 1, 'hari ini'], 明天: ['míng tiān', 1, 'besok'], 等: ['děng', 2, 'menunggu'],
  风: ['fēng', 3, 'angin'], 雨: ['yǔ', 2, 'hujan'], 夜: ['yè', 3, 'malam'], 花: ['huā', 2, 'bunga'], 走: ['zǒu', 2, 'pergi'],
};
const KEYS = Object.keys(D).sort((a, b) => b.length - a.length);
const HAN = /[\u3400-\u9fff]/;

function segment(line) {
  const out = [];
  for (let i = 0; i < line.length; ) {
    if (!HAN.test(line[i])) { i++; continue; }
    const w = KEYS.find((k) => line.startsWith(k, i)) ?? line[i];
    const e = D[w];
    out.push({ hanzi: w, pinyin: e ? e[0] : '?', hsk_level: e ? e[1] : 6, meaning_id: e ? e[2] : null });
    i += w.length;
  }
  return out;
}

function analyze(lines) {
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const out = lines.map((l) => ({ tokens: segment(String(l)) }));
  let n = 0, sum = 0;
  for (const l of out) for (const t of l.tokens) { dist[t.hsk_level]++; n++; sum += t.hsk_level; }
  const avg = n ? sum / n : 1;
  const song_level = Math.min(6, Math.max(1, Math.round(avg)));
  return { lines: out, song_level, category: song_level <= 2 ? 'mudah' : song_level <= 4 ? 'sedang' : 'sulit', level_distribution: dist };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const burn = (ms) => { const t = Date.now(); while (Date.now() - t < ms); };

async function translate(lines) {
  const meanings = {};
  const translations = lines.map((l) => {
    const t = segment(String(l));
    for (const x of t) if (x.meaning_id) meanings[x.hanzi] = x.meaning_id;
    const words = t.map((x) => x.meaning_id).filter(Boolean);
    return words.length ? words.join(' ') : null;
  });
  // MOCK_TRANSLATE_MS mensimulasikan inferensi LLM; MOCK_BURN_MS membakar CPU agar CFS throttling terlihat.
  await sleep(Number(process.env.MOCK_TRANSLATE_MS ?? 50) * lines.length);
  burn(Number(process.env.MOCK_BURN_MS ?? 0) * lines.length);
  return { translations, meanings };
}

const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };

http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/healthz' || req.url === '/readyz')) return send(res, 200, { status: 'ok' });
  if (req.method !== 'POST') return send(res, 404, { error: 'not_found' });
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', async () => {
    let body;
    try { body = JSON.parse(raw || '{}'); } catch { return send(res, 400, { error: 'bad_json' }); }
    if (!Array.isArray(body.lines) || body.lines.some((l) => typeof l !== 'string')) return send(res, 400, { error: 'lines_required' });
    if (req.url === '/v1/analyze') return send(res, 200, analyze(body.lines));
    if (req.url === '/v1/translate') return send(res, 200, await translate(body.lines));
    send(res, 404, { error: 'not_found' });
  });
}).listen(Number(process.env.PORT ?? 8000), () => console.log('nlp-mock on', process.env.PORT ?? 8000));
