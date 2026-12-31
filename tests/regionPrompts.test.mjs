// 시·군·구 질문 256곳: 지도와 같은 id인지, 표와 파일이 같은지, 고르는 규칙
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCities, buildPrompts, parseCsv } from '../scripts/build-region-prompts.mjs';
import { promptFor } from '../js/data/regionPrompts.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const csv = read('data/research/korea_regions.csv');
const prompts = JSON.parse(read('data/region-prompts.json'));
const mapIds = JSON.parse(read('data/kr-map.json')).map((r) => r.id);

test('지도의 256곳마다 질문이 하나씩 있다', () => {
  assert.equal(mapIds.length, 256);
  assert.deepEqual(Object.keys(prompts).sort(), [...mapIds].sort());
});

test('질문 파일은 표에서 그대로 만든 것이다', () => {
  assert.deepEqual(prompts, buildPrompts(csv));
});

test('표의 칸이 비지 않고 질문은 짧은 한 문장이다', () => {
  const rows = parseCsv(csv);
  assert.equal(rows.length, 256);
  for (const r of rows) {
    for (const k of ['region_id', 'name', 'object_1', 'object_2', 'landscape', 'season_best', 'question_ko', 'source_url', 'checked_on', 'status']) {
      assert.ok(r[k], `${r.region_id} ${k}`);
    }
    assert.ok(r.question_ko.endsWith('?') && r.question_ko.length <= 30, r.region_id);
  }
});

test('목록에서 처음 나오는 국내 지역의 질문을 고른다', () => {
  const data = { 11110: '종로 질문?', 26110: '부산 중구 질문?' };
  assert.equal(promptFor([{ scope: 'world', regionId: 'JP' }, { scope: 'domestic', regionId: '26110' }, { scope: 'domestic', regionId: '11110' }], data), '부산 중구 질문?');
  assert.equal(promptFor([{ scope: 'world', regionId: 'JP' }], data), '');
  assert.equal(promptFor([{ scope: 'domestic', regionId: '11110' }], null), '');
});

// ---------------------------------------------------------------- 해외 도시 120곳
const cityCsv = read('data/research/world_cities.csv');
const cities = JSON.parse(read('data/city-prompts.json'));
const world = new Map(JSON.parse(read('data/world-map.json')).map((r) => [r.id, r]));
const W = (id, regionName = '') => ({ scope: 'world', regionId: id, regionName });
const ask = (regions, place = '') => promptFor(regions, prompts, { place, world: cities });
const qOf = (name) => cities.find((c) => c.name === name).q;

test('해외 도시 120곳: 표에서 그대로 만들었고 지도에 있는 지역만 가리킨다', () => {
  assert.equal(cities.length, 120);
  assert.deepEqual(cities, buildCities(cityCsv));
  for (const c of cities) {
    assert.ok(c.ids.length, c.name);
    c.ids.forEach((id) => assert.ok(world.has(id), `${c.name} ${id}`));
    assert.ok(c.q.endsWith('?') && c.q.length <= 30, `${c.name} ${c.q}`);
  }
  assert.equal(new Set(cities.map((c) => c.q)).size, 120, '같은 질문이 없다');
});

test('해외 표: 빈칸이 없고 나라 · 시간대 · 출처가 쓸 수 있는 값이다', () => {
  const rows = parseCsv(cityCsv);
  assert.equal(new Set(rows.map((r) => r.city_id)).size, 120);
  for (const r of rows) {
    for (const k of ['city_id', 'name', 'region_id', 'country', 'timezone', 'object_1', 'question_ko', 'source_url', 'basis', 'checked_on', 'status']) {
      assert.ok(r[k], `${r.city_id} ${k}`);
    }
    assert.match(r.country, /^[A-Z]{2}$/, r.city_id);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('ko', { timeZone: r.timezone }), r.timezone);
    assert.equal(new URL(r.source_url).protocol, 'https:', r.city_id);
    assert.doesNotMatch(r.source_url, /wikipedia|namu\.wiki|tripadvisor/, r.city_id);   // 공식 1차 출처만
  }
});

test('한 이름은 한 지역에서 한 도시만, 지역 질문도 지역마다 하나만', () => {
  const names = new Set(); const byRegion = new Set();
  for (const c of cities) {
    for (const id of c.ids) {
      [c.name, ...(c.also || [])].forEach((n) => { assert.ok(!names.has(`${id} ${n}`), n); names.add(`${id} ${n}`); });
      if (c.byRegion) { assert.ok(!byRegion.has(id), id); byRegion.add(id); }
    }
  }
});

test('지역이 곧 도시면 바로, 넓은 지역이면 세부 장소에 도시를 적었을 때 묻는다', () => {
  assert.equal(ask([W('jpn-1860')]), qOf('도쿄'));
  assert.equal(ask([W('jpn-1847')]), '');                                    // 홋카이도만으로는 모른다
  assert.equal(ask([W('jpn-1847')], '삿포로, 오타루'), qOf('삿포로'));
  assert.equal(ask([W('jpn-1847')], '오타루 운하'), qOf('오타루'));
  assert.equal(ask([W('taiwan')], '타이난'), qOf('타이난'));
  assert.equal(ask([W('taiwan')], '신타이베이'), '');
  assert.equal(ask([W('usa-3521')], 'LA'), qOf('로스앤젤레스'));
  assert.equal(ask([W('che-3424')], '인터라켄'), qOf('인터라켄'));               // 베른주: 적은 도시가 먼저
  assert.equal(ask([W('jpn-1860')], '하코네'), qOf('도쿄'));                    // 모르는 이름이면 지역 질문
  assert.equal(ask([W('usa-3521')], '파리'), '');                             // 그 지역에 없는 도시는 안 맞춘다
});

test('여러 지역: 적은 도시가 먼저, 아니면 목록 순서대로 (국내와 섞여도)', () => {
  assert.equal(ask([W('jpn-1852'), W('jpn-1850')]), qOf('오사카'));
  assert.equal(ask([W('jpn-1852'), W('jpn-1850')], '교토'), qOf('교토'));
  assert.equal(ask([W('jpn-1847'), { scope: 'domestic', regionId: '26110' }]), prompts['26110']);
  assert.equal(ask([{ scope: 'domestic', regionId: '26110' }, W('jpn-1860')]), prompts['26110']);
});

test('해외 자료를 못 불러와도 국내 질문은 나온다', () => {
  assert.equal(promptFor([{ scope: 'domestic', regionId: '26110' }], prompts, { place: '파리', world: null }), prompts['26110']);
  assert.equal(promptFor([W('jpn-1860')], prompts, { world: null }), '');
});
