import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sm2 } from '../src/lib/sm2';
import { parseLrc, parseYoutubeId, splitTitle } from '../src/lib/lyrics';

test('sm2: again mengulang dari awal, good menaikkan interval 1 → 6 → ×ease', () => {
  let s = { ease: 2.5, interval: 0, repetitions: 0 };
  s = sm2(s, 'good'); assert.equal(s.interval, 1);
  s = sm2(s, 'good'); assert.equal(s.interval, 6);
  s = sm2(s, 'good'); assert.equal(s.interval, Math.round(6 * s.ease));
  const r = sm2(s, 'again'); assert.deepEqual([r.interval, r.repetitions], [1, 0]);
  assert.ok(r.ease >= 1.3);
});

test('parseYoutubeId', () => {
  assert.equal(parseYoutubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1'), 'dQw4w9WgXcQ');
  assert.equal(parseYoutubeId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseYoutubeId('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parseYoutubeId(42), null);
});

test('parseLrc: banyak tag waktu, urut, buang baris kosong', () => {
  const l = parseLrc('[00:12.50]你好\n[00:05.00][00:30.00]月亮\n[00:40.00]\n[ar:x]');
  assert.deepEqual(l.map((x) => [x.time, x.text]), [[5, '月亮'], [12.5, '你好'], [30, '月亮']]);
});

test('splitTitle', () => {
  assert.deepEqual(splitTitle('邓丽君 - 月亮代表我的心 (Official MV)', 'x'), { artist: '邓丽君', title: '月亮代表我的心' });
});
