// 여러 지역 여행 단위 테스트. 저장소 루트에서:  node --test tests/regions.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { regionsOf, hasRegion, withRegions, tripLabel, matchingRegionNames, tripPhoto, photoAt } from '../js/data/regions.js';
import { regionCounts, progress, entriesForRegion, homeSplit, timelineGroups } from '../js/data/store.js';
import { rowToEntry } from '../js/data/api.js';
import { createEvaluator } from '../js/data/achievements.js';

const json = (file) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const world = json('world-map.json');
const kr = json('kr-map.json');
const countryById = new Map(world.map((r) => [r.id, r.kind === 'state' ? r.country : r.name]));
// 진행률 · 나라 판정에 필요한 만큼만 흉내 낸 지도
const maps = {
  countryOf: (id) => countryById.get(id) || null,
  totals: { domestic: kr.length, world: new Set(countryById.values()).size },
  label: (scope, id, raw) => ({ name: raw, parent: '', full: raw }),
};

const R = (scope, regionId, regionName = regionId, visitDate = null) => ({ scope, regionId, regionName, visitDate });
const trip = (id, regions, status = 'visited', startDate = '2025-04-03') => withRegions({
  id, status, startDate, endDate: startDate, companion: '', place: '', note: '', costs: {},
}, regions);

const KANSAI = trip('t1', [R('world', 'jpn-1852', '오사카부'), R('world', 'jpn-1850', '교토부'), R('world', 'jpn-1851', '나라현')]);
const JEJU_OSAKA = trip('t2', [R('domestic', '50110', '제주시'), R('world', 'jpn-1852', '오사카부')], 'visited', '2025-08-01');
const OLD = { id: 't3', scope: 'domestic', regionId: '26500', regionName: '수영구', status: 'visited', startDate: '2024-01-01', costs: {} };

test('regionsOf: 지역 목록이 없으면 첫 지역 하나뿐인 여행', () => {
  assert.deepEqual(regionsOf(OLD), [R('domestic', '26500', '수영구')]);
  assert.equal(regionsOf(KANSAI).length, 3);
  assert.deepEqual(regionsOf(null), []);
});

test('withRegions: 첫 지역이 여행의 지역 칸이 된다 (업데이트 전 앱 · entries 칸과 맞춤)', () => {
  const t = withRegions({ id: 'x', scope: 'domestic', regionId: 'old', regionName: 'old' }, [R('world', 'jpn-1850', '교토부'), R('world', 'jpn-1852', '오사카부')]);
  assert.equal(t.scope, 'world');
  assert.equal(t.regionId, 'jpn-1850');
  assert.equal(t.regionName, '교토부');
});

test('지도 칠하기: 여행의 모든 지역을 세고, 범위(국내/해외)별로 나눈다', () => {
  const w = regionCounts([KANSAI, JEJU_OSAKA], 'world');
  assert.equal(w.get('jpn-1852').visited, 2);        // 두 여행 모두 오사카
  assert.equal(w.get('jpn-1850').visited, 1);
  assert.equal(w.get('jpn-1851').visited, 1);
  const d = regionCounts([KANSAI, JEJU_OSAKA, OLD], 'domestic');
  assert.equal(d.get('50110').visited, 1);           // 섞인 여행의 국내 지역도 국내 지도에
  assert.equal(d.get('26500').visited, 1);
});

test('진행률은 중복 없이: 해외는 나라 단위, 국내는 시·군·구 단위', () => {
  assert.equal(progress([KANSAI, JEJU_OSAKA], 'world', maps).done, 1);        // 일본 하나
  assert.equal(progress([KANSAI, JEJU_OSAKA, OLD], 'domestic', maps).done, 2); // 제주시 · 수영구
  // 가고 싶어요 · 계획 중은 세지 않는다
  assert.equal(progress([trip('w', [R('world', 'jpn-1850')], 'wishlist')], 'world', maps).done, 0);
});

test('지역의 기록 목록: 그 지역을 지난 여행 모두 (최신순)', () => {
  assert.deepEqual(entriesForRegion([KANSAI, JEJU_OSAKA, OLD], 'world', 'jpn-1852').map((e) => e.id), ['t2', 't1']);
  assert.deepEqual(entriesForRegion([KANSAI, JEJU_OSAKA], 'world', 'jpn-1851').map((e) => e.id), ['t1']);
  assert.ok(hasRegion(JEJU_OSAKA, 'domestic', '50110'));
  assert.ok(!hasRegion(JEJU_OSAKA, 'world', '50110'));
});

test('국내/해외 가르기: 여행은 첫 지역으로, 지역은 하나씩 (한국 거주)', () => {
  const split = homeSplit(maps, { kr: true, iso: 'KR', name: '대한민국' });
  assert.equal(split.isDomestic(JEJU_OSAKA), true);              // 제주에서 시작 → 국내 여행
  assert.equal(split.isDomestic(KANSAI), false);
  assert.equal(split.isDomesticStop(R('world', 'jpn-1852')), false);
  assert.equal(split.countryOf(R('domestic', '50110')), '대한민국');
});

test('여행 이름: "오사카부 외 2곳", 검색은 모든 지역 이름으로', () => {
  const l = tripLabel(KANSAI, maps.label);
  assert.equal(l.name, '오사카부 외 2곳');
  assert.equal(l.more, 2);
  assert.equal(l.all, '오사카부 → 교토부 → 나라현');
  assert.equal(tripLabel(OLD, maps.label).name, '수영구');
  assert.deepEqual(timelineGroups([KANSAI, OLD], '나라').flatMap((g) => g.items).map((e) => e.id), ['t1']);
});

test('연표 검색 결과에는 일치한 세부 지역만 표시하고, 검색이 없으면 숨긴다', () => {
  const japanLabel = (scope, id, raw) => ({ name: raw, parent: '일본', full: `일본 ${raw}` });
  assert.deepEqual(matchingRegionNames(KANSAI, ' 교토 ', japanLabel), ['교토부']);
  assert.deepEqual(matchingRegionNames(KANSAI, '부', japanLabel), ['오사카부', '교토부']);
  assert.deepEqual(matchingRegionNames(KANSAI, '일본', japanLabel), []);
  assert.deepEqual(matchingRegionNames(KANSAI, '', japanLabel), []);
});

test('서버 행 → 여행: trip_regions 를 순서대로, 없으면 entries 의 지역 하나', () => {
  const base = { id: 'a', scope: 'world', region_id: 'jpn-1852', region_name: '오사카부', status: 'visited', start_date: '2025-04-03' };
  const e = rowToEntry({
    ...base,
    trip_regions: [
      { position: 2, scope: 'world', region_id: 'jpn-1851', region_name: '나라현', visit_date: null },
      { position: 0, scope: 'world', region_id: 'jpn-1852', region_name: '오사카부', visit_date: '2025-04-03' },
      { position: 1, scope: 'world', region_id: 'jpn-1850', region_name: '교토부', visit_date: '2025-04-05' },
    ],
  });
  assert.deepEqual(e.regions.map((r) => r.regionId), ['jpn-1852', 'jpn-1850', 'jpn-1851']);
  assert.equal(e.regions[1].visitDate, '2025-04-05');
  const plain = rowToEntry(base);
  assert.equal(plain.regions, undefined);
  assert.deepEqual(regionsOf(plain), [R('world', 'jpn-1852', '오사카부')]);
  // 업데이트 전 앱이 entries 만 바꿨어도 trip_regions 가 있으면 그것이 첫 지역 (DB 트리거가 맞춰 둔다)
  assert.equal(rowToEntry({ ...base, trip_regions: [] }).regionId, 'jpn-1852');
});

test('업적: 한 여행의 여러 지역이 모두 들어가고, 같은 곳은 한 번만', () => {
  const evaluate = createEvaluator({
    defs: json('achievements.json'), groups: json('country_groups.json'), kr, world, airlines: json('airlines.json'),
  });
  const pick = (entries, id) => evaluate(entries).find((r) => r.id === id);
  // 오사카 · 교토 · 나라 여행 + 다시 오사카: 나라 수 1
  assert.equal(pick([KANSAI, JEJU_OSAKA], 'world_countries').progress, 1);
  // 고성 쌍둥이: 한 여행에 강원 고성 · 경남 고성
  const goseong = trip('g', [R('domestic', '51820'), R('domestic', '48820')]);
  assert.equal(pick([goseong], 'kr_goseong_twins').tier, 'complete');
});

test('사진: 지역 사진이 있으면 그 지역에는 그 사진, 나머지 지역 · 연표 썸네일은 대표 사진 → 첫 지역 사진', () => {
  const withBoth = { ...KANSAI, photo: 'trip.jpg', regions: KANSAI.regions.map((r, i) => (i === 1 ? { ...r, photo: 'kyoto.jpg' } : r)) };
  assert.equal(photoAt(withBoth, 'world', 'jpn-1850'), 'kyoto.jpg');     // 교토: 지역 사진
  assert.equal(photoAt(withBoth, 'world', 'jpn-1852'), 'trip.jpg');      // 오사카: 대표 사진
  assert.equal(tripPhoto(withBoth), 'trip.jpg');
  const regionOnly = { ...withBoth, photo: null };
  assert.equal(tripPhoto(regionOnly), 'kyoto.jpg');                      // 대표 사진이 없으면 첫 지역 사진
  assert.equal(photoAt(regionOnly, 'world', 'jpn-1852'), null);
  assert.equal(tripPhoto(OLD), null);
});

test('사진 일기 업적: 대표 사진 없이 지역 사진만 있어도 센다', () => {
  const evaluate = createEvaluator({
    defs: json('achievements.json'), groups: json('country_groups.json'), kr, world, airlines: json('airlines.json'),
  });
  const regionOnly = { ...KANSAI, photo: null, regions: KANSAI.regions.map((r, i) => (i === 0 ? { ...r, photo: 'a.jpg' } : r)) };
  assert.equal(evaluate([regionOnly]).find((r) => r.id === 'photo_diary').progress, 1);
  assert.equal(evaluate([KANSAI]).find((r) => r.id === 'photo_diary').progress, 0);
});
