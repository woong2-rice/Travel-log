// 중복 해외 지명도 검색 결과에서 각각의 지도 지역을 계속 가리키는지 확인한다.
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

const duplicates = [
  ['산시성', ['chn-1804', 'chn-1805'], '중국'],
  ['모스크바', ['rus-2364', 'rus-2365'], '러시아'],
  ['자그레브', ['hrv-1588', 'hrv-1589'], '크로아티아'],
];

for (const [query, expectedIds, parent] of duplicates) {
  test(`지역 검색: "${query}"의 같은 이름 결과도 각각 별도 지도 지역이다`, () => {
    const matches = searchRegions(maps, query).filter((r) => r.scope === 'world');
    assert.deepEqual(matches.map((r) => r.id).sort(), expectedIds);
    assert.ok(matches.every((r) => r.name === query && r.parent === parent));
    assert.notEqual(byId.get(expectedIds[0]).d, byId.get(expectedIds[1]).d);
  });
}
