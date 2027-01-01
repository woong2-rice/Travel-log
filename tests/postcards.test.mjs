import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';

globalThis.window ??= { localStorage: { getItem: () => null, setItem() {} } };
globalThis.localStorage ??= window.localStorage;
const { postcardTrips, postcardText, postcardSrc, monthOf, monthOrder, LINE_MAX } = await import('../js/data/postcards.js');
const { POSTCARD_MONTHS } = await import('../js/data/postcardFiles.js');
const { RECAP_CARDS } = await import('../js/lib/recapCard.js');
const { SAMPLE_ENTRIES } = await import('../js/data/sample.js');

const YEAR = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const maps = { label: (scope, id, raw) => { const [name, parent = ''] = raw.split(' · '); return { name, parent, full: raw }; } };

test('여행한 달의 바탕이 먼저, 다음은 가까운 달부터 (해를 넘어서도)', () => {
  assert.deepEqual(monthOrder(1, YEAR).slice(0, 5), [1, 2, 12, 3, 11]);
  assert.deepEqual(monthOrder(12, YEAR).slice(0, 3), [12, 1, 11]);
  assert.deepEqual(monthOrder(7, YEAR).slice(0, 3), [7, 8, 6]);
  assert.deepEqual([...monthOrder(5, YEAR)].sort((a, b) => a - b), YEAR);
  assert.equal(monthOrder(6, [1, 7])[0], 7);           // 그 달 그림이 없으면 가장 가까운 달
});

test('날짜가 있는 다녀온 여행만, 최근 여행부터', () => {
  const got = postcardTrips(SAMPLE_ENTRIES);
  assert.ok(got.every((e) => e.status === 'visited' && e.startDate));
  assert.equal(got[0].startDate, '2026-09-26');
  assert.equal(monthOf(got[0]), 9);
  assert.deepEqual(postcardTrips([{ status: 'visited', startDate: null }]), []);
});

test('엽서 글에 메모 · 동행 · 비용 · 세부 장소가 들어가지 않는다', () => {
  for (const e of postcardTrips(SAMPLE_ENTRIES)) {
    const { place, when, line } = postcardText(e, maps);
    const all = [place, when, line].join(' ');
    for (const secret of [e.note, e.companion, e.place].filter(Boolean)) assert.ok(!all.includes(secret), `${e.id} ${secret}`);
    assert.equal(line, '');
  }
  const saga = SAMPLE_ENTRIES.find((e) => e.regionId === 'jpn-1827');
  assert.deepEqual(postcardText(saga, maps, '  따뜻한   물 '), { place: '사가현, 일본', when: '2025.02.08 – 02.10  ·  2박 3일', line: '따뜻한 물', photo: null });
  assert.equal(postcardText(saga, maps, '가'.repeat(99)).line.length, LINE_MAX);
});

test('바탕 목록과 그림 파일이 같고, 그림이 없으면 엽서 카드가 나오지 않는다', () => {
  const dir = new URL('../img/postcards/', import.meta.url);
  const files = existsSync(dir) ? readdirSync(dir).map((f) => `img/postcards/${f}`).sort() : [];
  assert.deepEqual(POSTCARD_MONTHS.map(postcardSrc), files);
  assert.equal(RECAP_CARDS.some((c) => c.id === 'postcard'), POSTCARD_MONTHS.length > 0);
});
