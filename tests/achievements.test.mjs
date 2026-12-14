// 업적 엔진 단위 테스트. 저장소 루트에서:  node --test tests/achievements.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createEvaluator, evaluateAchievements, unlockedPairs, SINGLE_TIER, nearFirst, fmtUnlocked, NUMERIC_UNITS,
} from '../js/data/achievements.js';
import { travelMeasures, flightMeasures, seasonOf } from '../js/data/achievementMeasures.js';
import { fact } from '../js/data/flightFacts.js';

const json = (file) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const data = {
  defs: json('achievements.json'), groups: json('country_groups.json'), kr: json('kr-map.json'), world: json('world-map.json'),
  airlines: json('airlines.json'),
};
const evaluate = createEvaluator(data);

const countryOf = (r) => (r.kind === 'state' ? r.country : r.name);
const mapCountries = new Set(data.world.map(countryOf));
const krIds = new Set(data.kr.map((r) => r.id));
// 나라 이름 → 그 나라의 지역 id 하나
const worldId = new Map();
data.world.forEach((r) => { if (!worldId.has(countryOf(r))) worldId.set(countryOf(r), r.id); });

let seq = 0;
const visit = (scope, regionId, status = 'visited') => ({ id: `t${seq += 1}`, scope, regionId, regionName: '', status, startDate: '2026-01-01' });
const kr = (...ids) => ids.map((id) => visit('domestic', id));
const abroad = (...names) => names.map((n) => {
  assert.ok(worldId.has(n), `지도에 없는 나라: ${n}`);
  return visit('world', worldId.get(n));
});
const result = (entries, id, flights = []) => evaluate(entries, flights).find((r) => r.id === id);

// 날짜 · 지역 · 동행을 정해 다녀온 여행 하나 (여러 지역이면 regions)
const tripOn = (startDate, endDate, over = {}) => ({
  id: `h${seq += 1}`, scope: 'domestic', regionId: '11140', regionName: '중구', status: 'visited',
  startDate, endDate: endDate || startDate, companion: '', place: '', note: '', costs: { food: 10000 }, photo: 'x.jpg', ...over,
});
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** 여행 습관 · 모양 · 사람 · 기록 업적을 모두 채우는 기록 */
function habitTrips() {
  const list = [];
  for (let m = 1; m <= 12; m += 1) list.push(tripOn(`2022-${String(m).padStart(2, '0')}-10`));        // 열두 달 · 사계절 · 한 해 12번
  for (let y = 2010; y <= 2021; y += 1) list.push(tripOn(`${y}-05-05`));                              // 2010~2022 연속
  for (let k = 0; k < 20; k += 1) { const sat = addDays('2023-01-07', 7 * k); list.push(tripOn(sat, addDays(sat, 1))); }   // 토 → 일
  for (let k = 0; k < 26; k += 1) list.push(tripOn(addDays('2024-02-01', k)));                        // 당일치기 더
  list.push(tripOn('2024-12-30', '2025-01-02'));                                                      // 새해를 여행지에서
  // 30일 · 10곳 · 4개국 · 국내와 해외 섞기
  const stops = [['domestic', '50110'], ['world', worldId.get('일본')], ['world', worldId.get('중국')], ['world', worldId.get('대만')],
    ...['11110', '11140', '11170', '11200', '11215', '11230'].map((id) => ['domestic', id])];
  list.push(tripOn('2025-03-01', '2025-03-30', {
    regions: stops.map(([scope, regionId]) => ({ scope, regionId, regionName: regionId, visitDate: null })),
  }));
  list.forEach((t, i) => { t.companion = i < 10 ? '혼자' : `친구, 동행${i}`; });                       // 혼자 10 · 서로 다른 동행 · 단짝 '친구'
  for (let k = 0; k < 20; k += 1) list.push({ ...tripOn(null), id: `w${k}`, status: 'wishlist', startDate: null, endDate: null });
  return list;
}
// 비행 기록 하나 (flights 테이블 행을 앱이 바꾼 모양)
const fly = (over = {}) => ({ id: `f${seq += 1}`, date: '2026-01-01', dep: 'ICN', arr: 'NRT', airline: '', flightNo: '', durationMin: null, distanceKm: 1000, ...over });
const provIds = (prov) => data.kr.filter((r) => r.prov === prov).map((r) => r.id);

// ---------------------------------------------------------------- 정의 파일 검증
test('나라 묶음의 members 는 모두 지도에 있고, missing 은 지도에 없다', () => {
  for (const [id, g] of Object.entries({ ...data.groups.groups, ...data.groups.continents })) {
    assert.ok(g.members.length > 0, `${id}: 비어 있음`);
    assert.equal(new Set(g.members).size, g.members.length, `${id}: 중복`);
    g.members.forEach((n) => assert.ok(mapCountries.has(n), `${id}: 지도에 없는 나라 '${n}'`));
    (g.missing || []).forEach((n) => assert.ok(!mapCountries.has(n), `${id}: '${n}' 은(는) 지도에 있으니 members 로`));
  }
});

test('지도의 모든 나라는 대륙 하나에만 속한다 (no_continent 제외)', () => {
  const seen = new Map();
  for (const [id, c] of Object.entries(data.groups.continents)) {
    c.members.forEach((n) => { assert.ok(!seen.has(n), `'${n}' 이(가) ${seen.get(n)} 와 ${id} 양쪽에 있음`); seen.set(n, id); });
  }
  data.groups.no_continent.forEach((n) => { assert.ok(mapCountries.has(n)); assert.ok(!seen.has(n)); });
  const unassigned = [...mapCountries].filter((n) => !seen.has(n) && !data.groups.no_continent.includes(n));
  assert.deepEqual(unassigned, []);
});

test('업적 정의: id 가 겹치지 않고 필드와 규칙이 올바르다', () => {
  const ids = data.defs.achievements.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  const known = { ...data.groups.groups, ...data.groups.continents };
  for (const a of data.defs.achievements) {
    for (const key of ['id', 'name', 'description', 'category', 'family', 'rule']) assert.ok(a[key], `${a.id}: ${key} 없음`);
    assert.ok('tiers' in a, `${a.id}: tiers 없음`);
    assert.ok(['count', 'set_all', 'set_n_of', 'reach'].includes(a.rule.type), `${a.id}: rule.type`);
    assert.ok([
      'country', 'continent', 'region', 'province', 'metro', 'municipality',
      'flight', 'flight_km', 'flight_min', 'airport', 'airline', 'alliance', 'month', 'country_home',
    ].includes(a.rule.unit) || NUMERIC_UNITS.has(a.rule.unit), `${a.id}: rule.unit`);
    assert.ok(['world', 'domestic', 'flight', 'travel'].includes(a.category), `${a.id}: category`);
    if (a.rule.type === 'reach') assert.ok(a.rule.n > 0 && !a.tiers, `${a.id}: reach 는 n 이 있는 단일 업적`);
    if (a.rule.alliance) {
      const members = data.airlines.filter((l) => l.alliance === a.rule.alliance).length;
      assert.ok(members > 0, `${a.id}: 동맹 ${a.rule.alliance} 항공사가 airlines.json 에 없음`);
      a.tiers.forEach((t) => assert.ok(t.at <= members, `${a.id}: ${t.tier} 기준 ${t.at} > 동맹 항공사 ${members}곳`));
    }
    if (a.rule.group) assert.ok(known[a.rule.group], `${a.id}: 묶음 ${a.rule.group} 없음`);
    if (a.rule.type === 'count') assert.ok(a.tiers?.length, `${a.id}: count 규칙은 단계가 있어야 함`);
    if (a.rule.type === 'set_n_of') assert.ok(a.rule.n > 0, `${a.id}: n 없음`);
    if (a.tiers) {
      a.tiers.forEach((t, i) => {
        assert.ok(data.defs.tierOrder.includes(t.tier), `${a.id}: 모르는 단계 ${t.tier}`);
        if (i) assert.ok(t.at > a.tiers[i - 1].at, `${a.id}: 단계 기준이 오름차순이 아님`);
      });
    }
    if (a.rule.unit === 'region') {
      const lists = a.rule.any_of ? Object.values(a.rule.any_of) : [a.rule.list || []];
      lists.flat(2).forEach((id) => assert.ok(krIds.has(id), `${a.id}: 없는 지역 코드 ${id}`));
    }
  }
});

test('동명이구 목록은 지도에서 이름이 정확히 그 구인 곳 전부다', () => {
  const rule = data.defs.achievements.find((a) => a.id === 'kr_same_name_gu').rule;
  for (const [name, ids] of Object.entries(rule.any_of)) {
    const expected = data.kr.filter((r) => r.name === name).map((r) => r.id).sort();
    assert.deepEqual([...ids].sort(), expected, name);
    assert.ok(ids.length >= rule.n);
  }
});

test('모든 것을 다녀오고 모든 항공사를 타면 reachable:false 단계만 빼고 전부 달성된다', () => {
  const everything = [...data.kr.map((r) => visit('domestic', r.id)), ...data.world.map((r) => visit('world', r.id)), ...habitTrips()];
  // 모든 항공사를 타고(260회), 공항도 비행마다 다르게, 거리 · 시간은 넉넉히
  const allFlights = [
    ...Array.from({ length: 260 }, (_, i) => fly({
      airline: data.airlines[i % data.airlines.length].iata, dep: `D${i}`, arr: `A${i}`, distanceKm: 100000, durationMin: 2000,
    })),
    // 같은 날 인천 ↔ 나리타 왕복 6번: 단골 노선 12 · 당일치기 비행
    ...Array.from({ length: 12 }, (_, i) => fly({ date: '2026-02-02', dep: i % 2 ? 'NRT' : 'ICN', arr: i % 2 ? 'ICN' : 'NRT' })),
  ];
  const got = new Set(unlockedPairs(evaluate(everything, allFlights)).map((p) => `${p.id}|${p.tier}`));
  const missing = [];
  for (const a of data.defs.achievements) {
    if (a.available === false) { assert.ok(!evaluate(everything).some((r) => r.id === a.id)); continue; }
    for (const t of a.tiers || [{ tier: SINGLE_TIER }]) {
      if (got.has(`${a.id}|${t.tier}`) === (t.reachable === false)) missing.push(`${a.id}|${t.tier}`);
    }
  }
  assert.deepEqual(missing, []);
});

// ---------------------------------------------------------------- 판정
test('기록이 없으면 아무것도 달성하지 않고, 꺼 둔 업적은 결과에 없다', () => {
  const out = evaluate([]);
  assert.equal(out.length, data.defs.achievements.filter((a) => a.available !== false).length);
  out.forEach((r) => { assert.equal(r.tier, null); assert.equal(r.progress, 0); assert.ok(r.total > 0); assert.deepEqual(r.tiers, []); });
  assert.ok(!out.some((r) => r.id === 'european_microstates'));
  assert.deepEqual(evaluate(null).map((r) => r.tier), out.map((r) => r.tier));
});

test('나라 수 단계형: 1/5/10/20/50/100/193', () => {
  const names = [...mapCountries];
  const at = (n) => result(abroad(...names.slice(0, n)), 'world_countries');
  assert.deepEqual(at(0), { id: 'world_countries', tier: null, progress: 0, total: 193, tiers: [], next: 1 });
  assert.equal(at(1).tier, 'bronze');
  assert.equal(at(4).tier, 'bronze');
  assert.equal(at(5).tier, 'silver');
  assert.equal(at(10).tier, 'gold');
  assert.equal(at(20).tier, 'platinum');
  assert.equal(at(50).tier, 'diamond');
  const r100 = at(100);
  assert.equal(r100.tier, 'master');
  assert.deepEqual(r100.tiers, ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master']);
  assert.equal(r100.next, 193);
  assert.equal(at(names.length).tier, 'master');   // 지도에는 179곳뿐
});

test('같은 나라의 여러 주·현, 여러 번 방문은 한 나라로 센다', () => {
  const japan = data.world.filter((r) => r.country === '일본').slice(0, 3).map((r) => visit('world', r.id));
  const r = result([...japan, ...japan], 'world_countries');
  assert.equal(r.progress, 1);
});

test('다녀온(visited) 기록만 센다', () => {
  const entries = [visit('world', worldId.get('일본'), 'planned'), visit('world', worldId.get('몽골'), 'wishlist'), visit('domestic', '51820', 'planned'), visit('domestic', '48820')];
  assert.equal(result(entries, 'world_countries').progress, 0);
  assert.equal(result(entries, 'kr_goseong_twins').progress, 1);
});

test('지도에 없는 지역 id 는 region_name 을 나라로 본다 (앱의 진행률과 같은 기준)', () => {
  const r = result([{ scope: 'world', regionId: 'unknown-x', regionName: '일본', status: 'visited' }], 'northeast_asia');
  assert.equal(r.progress, 1);
});

test('set_all: 발트 3국', () => {
  assert.deepEqual(result(abroad('에스토니아', '라트비아'), 'baltic'), { id: 'baltic', tier: null, progress: 2, total: 3, tiers: [], next: 3 });
  assert.deepEqual(result(abroad('에스토니아', '라트비아', '리투아니아'), 'baltic'), { id: 'baltic', tier: SINGLE_TIER, progress: 3, total: 3, tiers: [SINGLE_TIER], next: null });
});

test('묶음 안 단계형: 구소련 5/10/15', () => {
  const m = data.groups.groups.ex_ussr.members;
  assert.equal(m.length, 15);
  assert.equal(result(abroad(...m.slice(0, 4), '일본'), 'ex_ussr').tier, null);
  assert.equal(result(abroad(...m.slice(0, 5)), 'ex_ussr').tier, 'bronze');
  assert.equal(result(abroad(...m.slice(0, 10)), 'ex_ussr').tier, 'silver');
  assert.equal(result(abroad(...m), 'ex_ussr').tier, 'gold');
});

test('set_n_of: 실크로드 8곳 중 5곳', () => {
  const m = data.groups.groups.silk_road.members;
  assert.equal(result(abroad(...m.slice(0, 4)), 'silk_road').tier, null);
  assert.equal(result(abroad(...m.slice(2, 7)), 'silk_road').tier, SINGLE_TIER);
  assert.equal(result(abroad(...m), 'silk_road').progress, 5);   // n 을 넘지 않는다
});

test('대륙 수', () => {
  assert.equal(result(abroad('일본', '중국'), 'continents').progress, 1);
  const r = result(abroad('일본', '프랑스', '이집트', '미국', '브라질', '호주'), 'continents');
  assert.equal(r.progress, 6);
  assert.equal(r.tier, 'gold');
  assert.equal(result(abroad('일본', '태국'), 'continent_asia').progress, 2);
});

test('국내: 모든 시·도', () => {
  const provs = [...new Set(data.kr.map((r) => r.prov))];
  const one = provs.map((p) => provIds(p)[0]);
  assert.equal(result(kr(...one), 'kr_all_provinces').tier, SINGLE_TIER);
  const r = result(kr(...one.slice(1)), 'kr_all_provinces');
  assert.equal(r.tier, null);
  assert.equal(r.progress, provs.length - 1);
  assert.equal(r.total, provs.length);
});

test('국내: 서울·세종과 6대 광역시 (광주는 광주특별시의 구 어디든)', () => {
  const ids = ['11110', '36110', '26110', '27110', '28710', '30110', '31110'];
  assert.equal(result(kr(...ids), 'kr_metro_cities').progress, 7);
  assert.equal(result(kr(...ids, '12110'), 'kr_metro_cities').tier, null);            // 목포는 광주가 아니다
  assert.equal(result(kr(...ids, '12330'), 'kr_metro_cities').tier, SINGLE_TIER);     // 광산구
});

test('국내: 서울 25구 · 부산 16구군', () => {
  const seoul = provIds('서울'); const busan = provIds('부산');
  assert.equal(seoul.length, 25); assert.equal(busan.length, 16);
  assert.equal(result(kr(...seoul), 'kr_seoul_all').tier, SINGLE_TIER);
  assert.equal(result(kr(...seoul.slice(1)), 'kr_seoul_all').progress, 24);
  assert.equal(result(kr(...busan), 'kr_busan_all').tier, SINGLE_TIER);
  assert.equal(result(kr(...seoul), 'kr_busan_all').progress, 0);
});

test('국내: 경기 시·군은 구로 나뉜 시를 하나로 세고 5/15/31 단계', () => {
  assert.equal(result(kr('41111', '41113', '41115', '41117'), 'kr_gyeonggi').progress, 1);    // 수원 4개 구
  const firstOfEach = new Map();
  data.kr.filter((r) => r.prov === '경기').forEach((r) => {
    const key = r.name.replace(/^(.+?시).+구$/, '$1');
    if (!firstOfEach.has(key)) firstOfEach.set(key, r.id);
  });
  const ids = [...firstOfEach.values()];
  assert.equal(ids.length, 31);
  assert.equal(result(kr(...ids.slice(0, 5)), 'kr_gyeonggi').tier, 'bronze');
  assert.equal(result(kr(...ids.slice(0, 15)), 'kr_gyeonggi').tier, 'silver');
  assert.equal(result(kr(...ids.slice(0, 30)), 'kr_gyeonggi').tier, 'silver');
  assert.equal(result(kr(...ids), 'kr_gyeonggi').tier, 'gold');
  assert.equal(result(kr('51820', '12210'), 'kr_gyeonggi').progress, 0);                     // 경기 밖은 세지 않는다
});

test('국내: 섬 지역 5곳 중 3곳 (제주시·서귀포시는 제주 한 곳)', () => {
  assert.equal(result(kr('50110', '50130', '47940'), 'kr_islands').progress, 2);
  assert.equal(result(kr('50130', '47940', '12850'), 'kr_islands').tier, SINGLE_TIER);
});

test('국내: 동명이구는 같은 이름으로 3곳이어야 한다', () => {
  assert.equal(result(kr('11140', '26170', '27170'), 'kr_same_name_gu').progress, 1);         // 중구·동구·서구 하나씩
  assert.equal(result(kr('11140', '26110'), 'kr_same_name_gu').progress, 2);
  assert.equal(result(kr('11140', '26110', '30140'), 'kr_same_name_gu').tier, SINGLE_TIER);   // 중구 3곳
});

test('국내: 고성 쌍둥이 · 광주 쌍둥이', () => {
  assert.equal(result(kr('51820'), 'kr_goseong_twins').tier, null);
  assert.equal(result(kr('51820', '48820'), 'kr_goseong_twins').tier, SINGLE_TIER);
  assert.equal(result(kr('41610'), 'kr_gwangju_twins').progress, 1);
  assert.equal(result(kr('12210', '12240'), 'kr_gwangju_twins').progress, 1);                 // 광주 구 둘은 한 곳
  assert.equal(result(kr('41610', '12300'), 'kr_gwangju_twins').tier, SINGLE_TIER);
});

test('evaluateAchievements 는 순수 함수다: 같은 입력에 같은 결과, 입력을 바꾸지 않는다', () => {
  const entries = Object.freeze([...abroad('일본', '대만'), ...kr('51820', '48820')].map(Object.freeze));
  const a = evaluateAchievements(entries, data);
  assert.deepEqual(a, evaluateAchievements(entries, data));
  assert.deepEqual(a, evaluate(entries));
});

test('unlockedPairs: 달성한 단계마다 (id, tier) 한 쌍', () => {
  const pairs = unlockedPairs(evaluate(abroad('에스토니아', '라트비아', '리투아니아', '일본', '대만')));
  const keys = pairs.map((p) => `${p.id}|${p.tier}`);
  assert.ok(keys.includes('baltic|complete'));
  assert.ok(keys.includes('world_countries|bronze'));
  assert.ok(keys.includes('world_countries|silver'));
  assert.ok(!keys.includes('world_countries|gold'));
});

// ---------------------------------------------------------------- 체크리스트 (evaluate.items)
const ruleOf = (id) => data.defs.achievements.find((a) => a.id === id).rule;
const doneKeys = (out) => out.items.filter((i) => i.done).map((i) => i.key);

test('items: 없는 업적(꺼 둔 업적 포함)은 null', () => {
  assert.equal(evaluate.items([], 'no_such_achievement'), null);
  assert.equal(evaluate.items([], 'european_microstates'), null);           // available: false
});

test('items: any_of 는 가장 많이 채운 목록과 그 이름을 고른다', () => {
  const out = evaluate.items(kr('12210', '26170', '11140'), 'kr_same_name_gu');   // 동구 2곳, 중구 1곳
  assert.equal(out.label, '동구');
  assert.deepEqual(out.items.map((i) => i.key), ruleOf('kr_same_name_gu').any_of['동구']);
  assert.deepEqual(doneKeys(out).sort(), ['12210', '26170']);
});

test('items: any_of 가 동점이면 정의에서 앞선 목록, 아무 데도 안 갔으면 첫 목록', () => {
  const tie = evaluate.items(kr('11140', '12210'), 'kr_same_name_gu');        // 중구 1 · 동구 1
  assert.equal(tie.label, '중구');
  const none = evaluate.items([], 'kr_same_name_gu');
  assert.equal(none.label, Object.keys(ruleOf('kr_same_name_gu').any_of)[0]);
  assert.ok(none.items.length > 0 && none.items.every((i) => !i.done));
});

test('items: any_of 의 고른 목록은 evaluate 의 진행 수와 같다', () => {
  const entries = kr('12210', '26170', '27140', '11140');
  assert.equal(doneKeys(evaluate.items(entries, 'kr_same_name_gu')).length, result(entries, 'kr_same_name_gu').progress);
});

test('items: 목록 없는 나라 수는 다녀온 나라만 가나다순, 여러 지역·여러 번은 한 나라', () => {
  const ausStates = data.world.filter((r) => r.country === '호주').slice(0, 2).map((r) => visit('world', r.id));
  const entries = [...abroad('일본', '대만', '일본'), ...ausStates, visit('world', worldId.get('독일'), 'planned')];
  const out = evaluate.items(entries, 'world_countries');
  assert.equal(out.label, null);
  assert.deepEqual(out.items.map((i) => i.key), ['대만', '일본', '호주']);   // 계획 중인 독일은 빠진다
  assert.ok(out.items.every((i) => i.done));
  assert.equal(out.items.length, result(entries, 'world_countries').progress);
});

test('items: 목록 없는 나라 수 — 기록이 없거나 null 이면 빈 목록', () => {
  assert.deepEqual(evaluate.items([], 'world_countries'), { label: null, items: [] });
  assert.deepEqual(evaluate.items(null, 'world_countries'), { label: null, items: [] });
});

test('items: 목록 규칙은 목록 순서 그대로, 다녀온 곳만 done (발트 3국)', () => {
  const out = evaluate.items(abroad('리투아니아'), 'baltic');
  assert.equal(out.label, null);
  assert.deepEqual(out.items, data.groups.groups.baltic.members.map((key) => ({ key, done: key === '리투아니아' })));
});

test('items: 배열 항목(그중 한 곳)은 하나만 다녀와도 done', () => {
  const out = evaluate.items(kr('12240'), 'kr_gwangju_twins');                // 광주 서구
  const arrayItem = out.items.find((i) => Array.isArray(i.key));
  assert.ok(arrayItem.done);
  assert.ok(!out.items.find((i) => i.key === '41610').done);
});

// ---------------------------------------------------------------- 거주 국가
test('거주 국가가 KR 이면(또는 없으면) 지금까지와 같다', () => {
  const entries = [...abroad('일본', '대만'), ...kr('11140', '51820', '48820')];
  const krEval = createEvaluator({ ...data, home: { iso: 'KR', name: '대한민국' } });
  assert.deepEqual(krEval(entries), evaluate(entries));
});

test('거주 국가가 다른 나라면: 국내 업적 제외 · 거주국은 나라 수에서 빼고 · 한국 지도 기록은 대한민국으로', () => {
  const jp = createEvaluator({ ...data, home: { iso: 'JP', name: '일본' } });
  const entries = [...abroad('일본', '대만'), ...kr('11140', '26110')];
  const out = jp(entries);
  const category = (id) => data.defs.achievements.find((a) => a.id === id).category;
  assert.ok(out.length > 0 && out.every((r) => category(r.id) !== 'domestic'));
  assert.equal(out.find((r) => r.id === 'world_countries').progress, 2);      // 대만 · 대한민국
  assert.deepEqual(jp.items(entries, 'world_countries').items.map((i) => i.key), ['대만', '대한민국']);
  assert.equal(jp.items(entries, 'kr_same_name_gu'), null);
});

// ---------------------------------------------------------------- 화면용 도우미
test('nearFirst: 다음 목표 비율이 높은 순, 같으면 남은 수가 적은 순, 끝까지 달성은 맨 뒤', () => {
  const r = (id, progress, total, next, tier = null) => ({ id, progress, total, next, tier });
  const rows = [
    r('finished', 6, 6, null, 'gold'),
    r('half', 1, 2, 2),
    r('almost', 9, 10, 10, 'bronze'),
    r('none', 0, 5, 5),
    r('half-big', 5, 10, 10),
  ];
  assert.deepEqual([...rows].sort(nearFirst).map((x) => x.id), ['almost', 'half', 'half-big', 'none', 'finished']);
});

test('fmtUnlocked: YYYY.MM.DD 달성, 시각이 없거나 잘못되면 null', () => {
  assert.equal(fmtUnlocked('2026-11-16T03:00:00'), '2026.11.16 달성');       // 시간대 표기 없음 = 기기 시간
  assert.equal(fmtUnlocked(null), null);
  assert.equal(fmtUnlocked('not a date'), null);
});

// ---------------------------------------------------------------- 비행 업적
test('비행: 기록이 없으면 비행 업적은 모두 0', () => {
  const flightIds = data.defs.achievements.filter((a) => a.category === 'flight').map((a) => a.id);
  assert.ok(flightIds.length >= 10);
  evaluate([]).filter((r) => flightIds.includes(r.id)).forEach((r) => { assert.equal(r.progress, 0); assert.equal(r.tier, null); });
});

test('비행: 횟수 · 거리 단계 (지구 둘레 40,075km)', () => {
  const flights = [fly({ distanceKm: 20000 }), fly({ distanceKm: 20074 })];
  assert.equal(result([], 'flights_total', flights).progress, 2);
  assert.equal(result([], 'fly_earth', flights).tier, null);                        // 40,074km — 1km 모자람
  assert.equal(result([], 'fly_earth', [...flights, fly({ distanceKm: 1 })]).tier, 'bronze');
});

test('비행: 시간은 적은 값, 없으면 거리로 추정해서 더한다 (비행 통계와 같은 기준)', () => {
  // 800km/h + 이착륙 30분: 800km → 90분
  assert.equal(result([], 'fly_hours', [fly({ durationMin: 500 }), fly({ distanceKm: 800, durationMin: null })]).progress, 590);
  assert.equal(result([], 'fly_hours', [fly({ durationMin: 600 })]).tier, 'bronze');                // 10시간
});

test('비행: reach 단일 업적 — 아폴로 11호 75시간 50분(4,550분)', () => {
  assert.equal(result([], 'apollo11', [fly({ durationMin: 4549 })]).tier, null);
  const r = result([], 'apollo11', [fly({ durationMin: 4000 }), fly({ durationMin: 550 })]);
  assert.equal(r.tier, SINGLE_TIER);
  assert.equal(r.total, 4550);
  assert.equal(r.progress, 4550);
});

test('비행: 공항 · 항공사는 서로 다른 것만 센다', () => {
  const flights = [fly({ dep: 'ICN', arr: 'NRT', airline: 'KE' }), fly({ dep: 'NRT', arr: 'ICN', airline: 'KE' }), fly({ dep: 'ICN', arr: 'HND', airline: 'OZ' })];
  assert.equal(result([], 'airports_count', flights).progress, 3);
  assert.equal(result([], 'airlines_count', flights).progress, 2);
  const items = evaluate.items([], 'airlines_count', flights).items.map((i) => i.key).sort();
  assert.deepEqual(items, ['KE', 'OZ']);
});

test('비행: 동맹 업적은 그 동맹 항공사만, 목록 보기는 동맹 전체 중 탄 곳 표시', () => {
  const skyteam = data.airlines.filter((l) => l.alliance === 'SkyTeam').map((l) => l.iata);
  const star = data.airlines.find((l) => l.alliance === 'Star Alliance').iata;
  const flights = [fly({ airline: skyteam[0] }), fly({ airline: skyteam[1] }), fly({ airline: star })];
  assert.equal(result([], 'alliance_skyteam', flights).progress, 2);
  const out = evaluate.items([], 'alliance_skyteam', flights);
  assert.deepEqual(out.items.map((i) => i.key), skyteam);
  assert.equal(out.items.filter((i) => i.done).length, 2);
});

test('비행: 3대 동맹은 동맹마다 한 곳이면 달성, 동맹 없는 항공사는 세지 않는다', () => {
  const pick = (al) => data.airlines.find((l) => l.alliance === al).iata;
  const none = data.airlines.find((l) => !l.alliance).iata;
  assert.equal(result([], 'all_alliances', [fly({ airline: pick('SkyTeam') }), fly({ airline: none })]).progress, 1);
  const all = ['SkyTeam', 'Star Alliance', 'oneworld'].map((al) => fly({ airline: pick(al) }));
  assert.equal(result([], 'all_alliances', all).tier, SINGLE_TIER);
});

test('비행: 숫자 단위(횟수 · 거리 · 시간)는 목록이 없다고 알린다', () => {
  ['flights_total', 'fly_moon', 'iss_day'].forEach((id) => assert.deepEqual(evaluate.items([], id, [fly()]), { label: null, items: [], numeric: true }));
});

test('비행 업적은 거주 국가와 상관없이 같다', () => {
  const jp = createEvaluator({ ...data, home: { iso: 'JP', name: '일본' } });
  const flights = [fly({ airline: 'KE', distanceKm: 50000 })];
  const pickFlight = (rows) => rows.filter((r) => data.defs.achievements.find((a) => a.id === r.id).category === 'flight');
  assert.deepEqual(pickFlight(jp([], flights)), pickFlight(evaluate([], flights)));
});

// ---------------------------------------------------------------- 여행 습관 · 모양 · 사람 · 기록 · 노선
const countryOfStop = (r) => (r.scope === 'domestic' ? '대한민국' : countryOf(data.world.find((w) => w.id === r.regionId)) || r.regionName);

test('계절: 3~5 봄 · 6~8 여름 · 9~11 가을 · 12~2 겨울', () => {
  assert.deepEqual(['2025-03-01', '2025-05-31', '2025-06-01', '2025-11-30', '2025-12-01', '2025-02-28'].map(seasonOf),
    ['spring', 'spring', 'summer', 'autumn', 'winter', 'winter']);
});

test('사계절 여행자: 같은 해 네 계절 (다른 해에 나뉘면 안 된다)', () => {
  const split = [tripOn('2024-04-01'), tripOn('2024-07-01'), tripOn('2024-10-01'), tripOn('2025-01-05')];
  assert.equal(result(split, 'four_seasons').tier, null);                  // 2024년은 세 계절
  assert.equal(result([...split, tripOn('2024-12-20')], 'four_seasons').tier, SINGLE_TIER);
});

test('연속 햇수 · 한 해 최다 · 열두 달', () => {
  const m = travelMeasures([tripOn('2020-01-01'), tripOn('2021-02-01'), tripOn('2023-03-01'), tripOn('2023-04-01'), tripOn('2023-05-01')], countryOfStop);
  assert.equal(m.streak_years, 2);           // 2020 · 2021 (2022 쉼) · 2023
  assert.equal(m.trips_in_year, 3);
  assert.deepEqual([...m.month].sort((a, b) => a - b), ['1', '2', '3', '4', '5']);
  const items = evaluate.items([tripOn('2020-01-01'), tripOn('2020-12-01')], 'twelve_months');
  assert.equal(items.items.filter((i) => i.done).length, 2);
});

test('긴 여행 · 당일치기 · 주말 · 새해', () => {
  const m = travelMeasures([
    tripOn('2025-01-04', '2025-01-05'),      // 토 → 일: 주말
    tripOn('2025-01-08'),                    // 당일치기
    tripOn('2025-02-01', '2025-02-14'),      // 14일
    tripOn('2025-12-31', '2026-01-02'),      // 새해
  ], countryOfStop);
  assert.equal(m.weekend_trips, 1);
  assert.equal(m.day_trips, 1);
  assert.equal(m.trip_days_max, 14);
  assert.equal(m.new_year_trips, 1);
});

test('한 여행의 지역 수 · 나라 수 · 국내와 해외 섞기 · 단골', () => {
  const kansai = tripOn('2025-04-03', '2025-04-07', { regions: [
    { scope: 'world', regionId: 'jpn-1852', regionName: '오사카부' }, { scope: 'world', regionId: 'jpn-1850', regionName: '교토부' },
  ] });
  const jejuOsaka = tripOn('2025-08-01', '2025-08-03', { regions: [
    { scope: 'domestic', regionId: '50110', regionName: '제주시' }, { scope: 'world', regionId: 'jpn-1852', regionName: '오사카부' },
  ] });
  const m = travelMeasures([kansai, jejuOsaka, tripOn('2025-09-01', null, { regionId: '50110' })], countryOfStop);
  assert.equal(m.trip_regions_max, 2);
  assert.equal(m.trip_countries_max, 2);    // 제주(대한민국) + 일본
  assert.equal(m.mixed_trips, 1);
  assert.equal(m.region_repeat_max, 2);     // 오사카 2번, 제주시 2번
});

test('동행: 서로 다른 사람 · 단짝 · 혼자', () => {
  const m = travelMeasures([
    tripOn('2025-01-01', null, { companion: '민수, 지윤' }), tripOn('2025-02-01', null, { companion: '민수' }),
    tripOn('2025-03-01', null, { companion: '혼자' }),
  ], countryOfStop);
  assert.equal(m.companions_distinct, 2);    // '혼자'는 사람으로 세지 않는다
  assert.equal(m.companion_max, 2);
  assert.equal(m.solo_trips, 1);
});

test('기록: 비용 · 사진 · 가고 싶어요 (계획 중은 세지 않는다)', () => {
  const m = travelMeasures([
    tripOn('2025-01-01'), tripOn('2025-02-01', null, { costs: {}, photo: null }),
    { ...tripOn(null), status: 'wishlist' }, { ...tripOn('2026-05-01'), status: 'planned' },
  ], countryOfStop);
  assert.equal(m.costed_trips, 1);
  assert.equal(m.photo_trips, 1);
  assert.equal(m.wishlist_count, 1);
});

test('동북아 3국: 한국 기록(국내) + 중국 + 일본', () => {
  assert.equal(result(abroad('중국', '일본'), 'northeast_three').progress, 2);
  assert.equal(result([...abroad('중국', '일본'), ...kr('11140')], 'northeast_three').tier, SINGLE_TIER);
});

test('비행 노선: 장거리 · 하루 두 번 · 단골 노선(왕복은 같은 노선) · 당일 왕복 · 한 해 거리 · 한 달 시간', () => {
  const m = flightMeasures([
    fly({ date: '2025-01-01', dep: 'ICN', arr: 'NRT', distanceKm: 1200, durationMin: 140 }),
    fly({ date: '2025-01-01', dep: 'NRT', arr: 'ICN', distanceKm: 1200, durationMin: 150 }),
    fly({ date: '2025-03-01', dep: 'ICN', arr: 'JFK', distanceKm: 11000, durationMin: 840 }),
    fly({ date: '2026-01-01', dep: 'ICN', arr: 'NRT', distanceKm: 1200, durationMin: null }),
  ]);
  assert.equal(m.long_flight_max, 11000);
  assert.equal(m.same_day_flights_max, 2);
  assert.equal(m.route_repeat_max, 3);       // ICN-NRT 가는 편 2 + 오는 편 1
  assert.equal(m.day_return_flights, 1);
  assert.equal(m.flight_km_year_max, 13400);
  assert.equal(m.flight_min_month_max, 840);
});

test('기장처럼 한 달: 한 달 비행시간으로 25 · 50 · 75시간 단계', () => {
  const month = (min) => [fly({ date: '2025-05-01', durationMin: min }), fly({ date: '2025-06-01', durationMin: 60 })];
  assert.equal(result([], 'pilot_month', month(1499)).tier, null);
  assert.equal(result([], 'pilot_month', month(3000)).tier, 'silver');
  assert.equal(result([], 'pilot_month', month(4500)).tier, 'gold');
});

test('기장이 되는 길: 누적 비행시간으로 FAA 자가용 40 · 사업용 250 · 운송용 1,500시간 단계', () => {
  const hours = (h) => [fly({ date: '2025-05-01', durationMin: h * 60 - 60 }), fly({ date: '2026-06-01', durationMin: 60 })];
  assert.equal(result([], 'pilot_path', hours(39)).tier, null);
  assert.equal(result([], 'pilot_path', hours(40)).tier, 'bronze');
  assert.equal(result([], 'pilot_path', hours(250)).tier, 'silver');
  assert.equal(result([], 'pilot_path', hours(1500)).tier, 'gold');
});

test('기장이 되는 길: 단계 숫자는 flightFacts 의 확인된 공식 수치와 같다', () => {
  const def = data.defs.achievements.find((d) => d.id === 'pilot_path');
  assert.deepEqual(def.tiers.map((t) => t.at), ['pilotPrivate', 'pilotCommercial', 'pilotAirline'].map((id) => fact(id).value));
});
