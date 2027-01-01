// 도장 ↔ 지역 연결 테스트. 저장소 루트에서:  node --test tests/stamps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(new URL(url), 'utf8')) });
const { loadMaps } = await import('../js/data/maps.js');
const { createLocator } = await import('../js/data/photoLocate.js');
const { STAMPS, stampsOf, collectStamps, stampSrc } = await import('../js/data/stamps.js');
const { STAMP_FILES } = await import('../js/data/stampFiles.js');
const { STAMP_TABLE } = await import('../js/data/stampTable.js');
const { tableText } = await import('../scripts/build-stamp-table.mjs');
const { SAMPLE_ENTRIES } = await import('../js/data/sample.js');

const maps = await loadMaps();
const locate = createLocator(maps);
const trip = (scope, regionId, place = '', extra = {}) => ({ scope, regionId, regionName: '', status: 'visited', startDate: '2026-01-01', place, ...extra });
const keys = (e) => stampsOf(e).map((s) => s.key);

// 도시 한가운데 좌표 → 앱이 고르는 지역에 그 도시의 도장이 이어져 있어야 한다.
// 그림이 아직 없는 도시까지 표(stampTable.js) 전체를 본다. 그림을 넣을 때 이 파일을 고칠 일이 없다.
const CENTER = {
  seoul: [37.5663, 126.9779], busan: [35.1796, 129.0756], jeju: [33.4996, 126.5312], gyeongju: [35.8562, 129.2247],
  jeonju: [35.8242, 127.1480], gangneung: [37.7519, 128.8761], incheon: [37.4563, 126.7052], daegu: [35.8714, 128.6014],
  daejeon: [36.3504, 127.3845], gwangju: [35.1595, 126.8526], ulsan: [35.5384, 129.3114], sejong: [36.4800, 127.2890],
  suwon: [37.2636, 127.0286], chuncheon: [37.8813, 127.7298], sokcho: [38.2070, 128.5918], cheongju: [36.6424, 127.4890],
  chungju: [36.9910, 127.9259], gongju: [36.4465, 127.1190], gunsan: [35.9677, 126.7366], suncheon: [34.9506, 127.4872],
  yeosu: [34.7604, 127.6622], andong: [36.5684, 128.7294], tongyeong: [34.8544, 128.4331],
  tokyo: [35.6895, 139.6917], london: [51.5074, -0.1278], osaka: [34.6937, 135.5023], kyoto: [35.0116, 135.7681],
  fukuoka: [33.5902, 130.4017], sapporo: [43.0618, 141.3545], taipei: [25.0330, 121.5654], bangkok: [13.7563, 100.5018],
  chiangmai: [18.7883, 98.9853], hanoi: [21.0278, 105.8342], danang: [16.0544, 108.2022], paris: [48.8566, 2.3522],
  rome: [41.9028, 12.4964], barcelona: [41.3874, 2.1686], newyork: [40.7128, -74.0060], sydney: [-33.8688, 151.2093],
  nagoya: [35.1815, 136.9066], hiroshima: [34.3853, 132.4553], kanazawa: [36.5613, 136.6562], naha: [26.2124, 127.6809],
  saga: [33.2635, 130.3009], matsuyama: [33.8392, 132.7657], kaohsiung: [22.6273, 120.3014], tainan: [22.9999, 120.2270],
  shanghai: [31.2304, 121.4737], hochiminh: [10.7769, 106.7009], nhatrang: [12.2388, 109.1967], kualalumpur: [3.1390, 101.6869],
  bali: [-8.5069, 115.2625], cebu: [10.3157, 123.8854], prague: [50.0755, 14.4378], vienna: [48.2082, 16.3738],
  istanbul: [41.0082, 28.9784], lisbon: [38.7223, -9.1393], beijing: [39.9042, 116.4074], berlin: [52.5200, 13.4050],
  brussels: [50.8467, 4.3525],
};

test('도시 좌표가 든 지역에 그 도시의 도장만 이어진다 (표 전체에서)', () => {
  const table = new Map(STAMP_TABLE.map((s) => [s.key, s]));
  for (const [key, at] of Object.entries(CENTER)) {
    const st = table.get(key);
    assert.ok(st, key);
    const r = locate(...at);
    assert.deepEqual(stampsOf(trip(r.scope, r.regionId, st.name), STAMP_TABLE).map((s) => s.key), [key], `${st.name} → ${r.regionName} ${r.regionId}`);
  }
});

test('도장 표: 원본에서 그대로 만들었고, 이름이 겹치지 않고, 지도에 있는 지역만 가리킨다', () => {
  assert.equal(readFileSync(new URL('../js/data/stampTable.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), tableText());
  assert.equal(new Set(STAMP_TABLE.map((s) => s.key)).size, STAMP_TABLE.length);
  const ids = { domestic: new Set(maps.kr.map((r) => r.id)), world: new Set(maps.world.map((r) => r.id)) };
  for (const s of STAMP_TABLE) {
    assert.match(s.key, /^[a-z_]+$/);
    assert.ok(s.ids.length, s.name);
    for (const id of s.ids) assert.ok(ids[s.scope].has(id), `${s.name} ${id}`);
  }
});

test('국내는 시·군·구 256곳이 저마다 도장 하나에 이어진다', () => {
  const at = new Map();
  for (const r of maps.kr) {
    const got = stampsOf(trip('domestic', r.id), STAMP_TABLE);
    assert.equal(got.length, 1, `${r.prov} ${r.name}: ${got.map((s) => s.name)}`);
    at.set(got[0].key, [...(at.get(got[0].key) || []), r]);
  }
  assert.ok(at.get('seoul').length === 25 && at.get('seoul').every((r) => r.prov === '서울'));
  assert.ok(at.get('busan').length === 16 && at.get('busan').every((r) => r.prov === '부산'));
  assert.deepEqual(at.get('jeju').map((r) => r.name), ['제주시', '서귀포시']);
  assert.equal(at.get('jeonju').length, 2);
  assert.ok(at.get('gwangju').length === 5 && at.get('gwangju_gyeonggi').length === 1);
  assert.deepEqual([at.get('goseong_gangwon')[0].prov, at.get('goseong_gyeongnam')[0].prov], ['강원', '경남']);
});

test('해외는 지역이 곧 그 도시인 곳만 이름 없이 찍힌다', () => {
  const got = new Set(maps.world.flatMap((r) => stampsOf(trip('world', r.id), STAMP_TABLE).map((s) => s.key)));
  assert.deepEqual([...got].sort(), ['bali', 'beijing', 'berlin', 'brussels', 'kualalumpur', 'london', 'prague', 'shanghai', 'tokyo', 'vienna']);
});

test('그림이 없는 도시는 도장이 없다', () => {
  const missing = STAMP_TABLE.find((s) => s.scope === 'domestic' && !STAMPS.includes(s));
  if (missing) assert.deepEqual(keys(trip('domestic', missing.ids[0])), []);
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
  // 도장이 더 들어와도 순서는 같다. 처음부터 있던 도장만 골라 본다.
  const first = ['gangneung', 'sapporo', 'busan', 'danang', 'gyeongju', 'seoul', 'jeju'];
  assert.deepEqual(got.map((x) => x.stamp.key).filter((k) => first.includes(k)), first);
  assert.equal(new Set(got.map((x) => x.stamp.key)).size, got.length);
  assert.equal(got[0].count, 3);
});

test('목록과 그림 파일이 같고, 목록의 도장은 모두 표에 있다', () => {
  const files = readdirSync(new URL('../img/stamps/', import.meta.url)).map((f) => f.replace(/\.webp$/, '')).sort();
  assert.deepEqual([...STAMP_FILES].sort(), files);
  assert.equal(STAMPS.length, STAMP_FILES.length);
  for (const st of STAMPS) assert.ok(existsSync(new URL(`../${stampSrc(st)}`, import.meta.url)), st.key);
});
