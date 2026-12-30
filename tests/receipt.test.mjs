// 한 해 여행 영수증 숫자 테스트. 저장소 루트에서:  node --test tests/receipt.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(new URL(url), 'utf8')) });
globalThis.window ??= { localStorage: { getItem: () => null, setItem() {} } };
globalThis.localStorage ??= window.localStorage;
const { loadMaps } = await import('../js/data/maps.js');
const { receiptData } = await import('../js/data/receipt.js');
const { recapData } = await import('../js/lib/recapCard.js');

const maps = await loadMaps();
const trip = (scope, regionId, startDate, endDate = startDate, extra = {}) => ({ scope, regionId, regionName: '', status: 'visited', startDate, endDate, place: '', costs: {}, ...extra });
const rows = (entries, home = 'KR') => Object.fromEntries(receiptData(entries, maps, home).rows);
const near = (at, lat, lon, d) => assert.ok(Math.abs(at.lat - lat) < d && Math.abs(at.lon - lon) < d, JSON.stringify(at));

test('지역 가운데 좌표가 실제 위치와 맞는다', () => {
  near(maps.lonLat('domestic', '50110'), 33.45, 126.5, 0.2);     // 제주시
  near(maps.lonLat('domestic', '51150'), 37.7, 128.85, 0.2);     // 강릉시
  near(maps.lonLat('world', 'jpn-1847'), 43.4, 142.6, 0.3);      // 홋카이도
  near(maps.lonLat('world', 'aus-2654'), -32, 147, 2);           // 뉴사우스웨일스 (남반구)
  assert.equal(maps.lonLat('world', 'nowhere'), null);
});

test('다녀온 곳 · 가장 먼 곳 · 오래 머문 곳 · 도장', () => {
  const got = rows([
    trip('domestic', '51150', '2026-06-06', '2026-06-07'), trip('domestic', '51150', '2026-07-01'),
    trip('world', 'france-ledefrance', '2026-03-01', '2026-03-03', { place: '파리' }),
    trip('world', 'jpn-1850', '2026-04-01', '2026-04-06', { place: '교토' }),
  ]);
  assert.deepEqual(got, { '다녀온 곳': '3곳', '가장 멀리 간 곳': '파리', '가장 오래 머문 곳': '교토 6일', '찍은 도장': '3개', '남은 그리움': '많음' });
});

test('여러 지역 여행은 모두 세고, 머문 곳은 외 N곳으로 적는다', () => {
  const regions = ['jpn-1852', 'jpn-1850'].map((regionId) => ({ scope: 'world', regionId, regionName: '' }));
  const got = rows([trip('world', 'jpn-1852', '2026-04-03', '2026-04-07', { regions })]);
  assert.equal(got['다녀온 곳'], '2곳');
  assert.match(got['가장 오래 머문 곳'], /^오사카\S* 외 1곳 5일$/);
});

test('도장이 없으면 여행한 날을 적고, 기록이 없어도 멈추지 않는다', () => {
  const got = rows([trip('domestic', '48840', '2026-04-11', '2026-04-12')]);
  assert.equal(got['여행한 날'], '2일');
  assert.equal(got['찍은 도장'], undefined);
  assert.equal(got['가장 멀리 간 곳'], '남해군');
  assert.deepEqual(rows([]), { '다녀온 곳': '0곳', '여행한 날': '0일', '남은 그리움': '많음' });
});

test('다른 나라에 살면 그 나라에서 거리를 잰다', () => {
  const entries = [trip('domestic', '11110', '2026-01-01'), trip('world', 'jpn-1829', '2026-02-01')];
  assert.equal(rows(entries, 'KR')['가장 멀리 간 곳'], '후쿠오카현');
  assert.equal(rows(entries, 'JP')['가장 멀리 간 곳'], '서울시 종로구');
});

test('영수증은 한 해 기록만 쓴다', () => {
  const Y = new Date().getFullYear();
  const d = recapData('receipt', { maps, home: 'KR', entries: [trip('domestic', '51150', `${Y}-01-02`), trip('domestic', '47130', `${Y - 1}-01-02`), trip('domestic', '26350', `${Y}-01-03`, `${Y}-01-03`, { status: 'planned' })] });
  assert.equal(d.visited.length, 1);
});
