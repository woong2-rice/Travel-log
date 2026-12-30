// 도장 ↔ 지역 연결 테스트. 저장소 루트에서:  node --test tests/stamps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(new URL(url), 'utf8')) });
const { loadMaps } = await import('../js/data/maps.js');
const { createLocator } = await import('../js/data/photoLocate.js');
const { STAMPS, stampsOf, collectStamps, stampSrc } = await import('../js/data/stamps.js');
const { SAMPLE_ENTRIES } = await import('../js/data/sample.js');

const maps = await loadMaps();
const locate = createLocator(maps);
const trip = (scope, regionId, place = '', extra = {}) => ({ scope, regionId, regionName: '', status: 'visited', startDate: '2026-01-01', place, ...extra });
const keys = (e) => stampsOf(e).map((s) => s.key);

// 도시 한가운데 좌표 → 앱이 고르는 지역에 그 도시의 도장이 이어져 있어야 한다
const CENTER = {
  seoul: [37.5663, 126.9779], busan: [35.1796, 129.0756], jeju: [33.4996, 126.5312], gyeongju: [35.8562, 129.2247],
  jeonju: [35.8242, 127.1480], gangneung: [37.7519, 128.8761], tokyo: [35.6895, 139.6917], london: [51.5074, -0.1278],
  osaka: [34.6937, 135.5023], kyoto: [35.0116, 135.7681], fukuoka: [33.5902, 130.4017], sapporo: [43.0618, 141.3545],
  taipei: [25.0330, 121.5654], bangkok: [13.7563, 100.5018], chiangmai: [18.7883, 98.9853], hanoi: [21.0278, 105.8342],
  danang: [16.0544, 108.2022], paris: [48.8566, 2.3522], rome: [41.9028, 12.4964], barcelona: [41.3874, 2.1686],
  newyork: [40.7128, -74.0060], sydney: [-33.8688, 151.2093],
};

test('도시 좌표가 든 지역에 그 도시의 도장만 이어진다', () => {
  assert.deepEqual(Object.keys(CENTER).sort(), STAMPS.map((s) => s.key).sort());
  for (const st of STAMPS) {
    const r = locate(...CENTER[st.key]);
    assert.deepEqual(keys(trip(r.scope, r.regionId, st.name)), [st.key], `${st.name} → ${r.regionName} ${r.regionId}`);
  }
});

test('지도의 모든 지역: 도시와 같은 지역만 이름 없이 찍히고, 나머지는 도장이 없다', () => {
  const got = {};
  for (const r of maps.kr) for (const k of keys(trip('domestic', r.id))) (got[k] ||= []).push(r);
  for (const r of maps.world) for (const k of keys(trip('world', r.id))) (got[k] ||= []).push(r);
  assert.deepEqual(Object.keys(got).sort(), ['busan', 'gangneung', 'gyeongju', 'jeju', 'jeonju', 'london', 'seoul', 'tokyo']);
  assert.ok(got.seoul.length === 25 && got.seoul.every((r) => r.prov === '서울'));
  assert.ok(got.busan.length === 16 && got.busan.every((r) => r.prov === '부산'));
  assert.deepEqual(got.jeju.map((r) => r.name), ['제주시', '서귀포시']);
  assert.equal(got.jeonju.length, 2);
});

test('도시보다 넓은 지역은 세부 장소에 도시를 적었을 때만', () => {
  assert.deepEqual(keys(trip('world', 'jpn-1847')), []);
  assert.deepEqual(keys(trip('world', 'jpn-1847', '오타루')), []);
  assert.deepEqual(keys(trip('world', 'jpn-1847', '오타루, 삿포로')), ['sapporo']);
  assert.deepEqual(keys(trip('world', 'jpn-1852', '오사카 난바')), ['osaka']);
  assert.deepEqual(keys(trip('world', 'jpn-1850', '교토역 · 아라시야마')), ['kyoto']);
  assert.deepEqual(keys(trip('world', 'taiwan', '신타이베이')), []);
  assert.deepEqual(keys(trip('world', 'france-ledefrance', '파리바게뜨')), []);
  assert.deepEqual(keys(trip('world', 'france-ledefrance', '파리 근교')), []);
  assert.deepEqual(keys(trip('world', 'usa-3559', '뉴욕주 버팔로')), []);
  assert.deepEqual(keys(trip('world', 'jpn-1847', '파리')), []);        // 이름만 같고 지역이 다르면 없다
});

test('계획 · 가고 싶은 곳에는 찍지 않는다', () => {
  for (const status of ['planned', 'wishlist']) assert.deepEqual(keys(trip('domestic', '51150', '', { status })), []);
});

test('여러 지역 여행은 들른 순서대로, 모음은 한 번씩만', () => {
  const regions = ['jpn-1850', 'jpn-1852'].map((regionId) => ({ scope: 'world', regionId, regionName: '' }));
  assert.deepEqual(keys(trip('world', 'jpn-1850', '오사카, 교토', { regions })), ['kyoto', 'osaka']);
  const got = collectStamps(SAMPLE_ENTRIES);
  assert.deepEqual(got.map((x) => x.stamp.key), ['gangneung', 'sapporo', 'busan', 'danang', 'gyeongju', 'seoul', 'jeju']);
  assert.equal(got[0].count, 3);
});

test('도장마다 그림이 있고, 안 쓰는 그림은 없다', () => {
  for (const st of STAMPS) assert.ok(existsSync(new URL(`../${stampSrc(st)}`, import.meta.url)), st.key);
  assert.equal(readdirSync(new URL('../img/stamps/', import.meta.url)).length, STAMPS.length);
});
