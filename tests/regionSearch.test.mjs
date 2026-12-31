// 해외 지역 이름: 서로 겹치지 않고, 그 자리의 도시와 맞고, 검색으로 따로 찾을 수 있는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchRegions } from '../js/data/regionSearch.js';

const world = JSON.parse(readFileSync(new URL('../data/world-map.json', import.meta.url), 'utf8'));
const byId = new Map(world.map((r) => [r.id, r]));
const maps = {
  kr: [],
  world,
  label(_scope, id) {
    const [name, parent = ''] = byId.get(id).name.split('·').map((part) => part.trim());
    return { name, parent, full: `${parent} ${name}`.trim() };
  },
};

// 도시와 그 둘레 주가 따로 있는 곳, 한자만 다른 곳은 이름으로 구별된다
const pairs = [
  ['산시성', { 'chn-1804': '산시성(시안)', 'chn-1805': '산시성(타이위안)' }, '중국'],
  ['모스크바', { 'rus-2364': '모스크바주', 'rus-2365': '모스크바' }, '러시아'],
  ['자그레브', { 'hrv-1588': '자그레브주', 'hrv-1589': '자그레브' }, '크로아티아'],
  ['키예프', { 'ukr-321': '키이우주(키예프주)', 'ukr-4826': '키이우(키예프)' }, '우크라이나'],
];

for (const [query, expected, parent] of pairs) {
  test(`지역 검색: "${query}"로 두 지역이 서로 다른 이름으로 나온다`, () => {
    const matches = searchRegions(maps, query).filter((r) => r.scope === 'world');
    assert.deepEqual(Object.fromEntries(matches.map((r) => [r.id, r.name])), expected);
    assert.ok(matches.every((r) => r.parent === parent));
  });
}

test('해외 지도: 같은 이름을 가진 지역이 없고, 이름 뒤에는 나라가 온다', () => {
  const seen = new Map();
  for (const r of world) {
    assert.ok(!seen.has(r.name), `${r.name}: ${seen.get(r.name)} · ${r.id}`);
    seen.set(r.name, r.id);
    // 화면은 이름을 '지역 · 나라'로 나눠 보여 준다. 이름 안에 점이 더 있으면 나라 자리에 엉뚱한 말이 나온다
    if (r.kind === 'state') assert.deepEqual(r.name.split('·').map((t) => t.trim()).slice(1), [r.country], r.id);
  }
});

// 지도 조각이 실제로 덮는 도시로 이름을 확인한다 (조각의 id 와 이름이 어긋났던 곳)
test('해외 지도: 어긋났던 지역의 이름이 그 자리의 도시와 맞는다', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({ ok: true, json: async () => JSON.parse(readFileSync(url, 'utf8')) });
  try {
    const { loadMaps } = await import('../js/data/maps.js');
    const { createLocator } = await import('../js/data/photoLocate.js');
    const locate = createLocator(await loadMaps());
    for (const [city, lat, lon, name] of [
      ['에든버러', 55.95, -3.2, '스코틀랜드 동부'],
      ['글래스고', 55.86, -4.25, '스코틀랜드 남서부'],
      ['애버딘', 57.15, -2.1, '스코틀랜드 북동부'],
      ['케임브리지', 52.2, 0.12, '이스트 오브 잉글랜드'],
      ['카디프', 51.48, -3.18, '동웨일스'],
      ['스완지', 51.62, -3.94, '웨스트웨일스'],
      ['바르나울', 53.35, 83.76, '알타이 지방'],
      ['고르노알타이스크', 51.96, 85.96, '알타이 공화국'],
      ['카리에스', 40.257, 24.245, '아토스산'],
    ]) assert.equal(locate(lat, lon)?.regionName.split(' · ')[0], name, city);
  } finally { globalThis.fetch = realFetch; }
});
