import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= { localStorage: { getItem: () => null, setItem() {} } };
globalThis.localStorage ??= window.localStorage;
const { recapData } = await import('../js/lib/recapCard.js');

const maps = {
  kr: [{ id: 'a', prov: 'P' }, { id: 'b', prov: 'P' }], world: [{ id: 'jp1' }], totals: { domestic: 2, world: 10 },
  countryOf: () => '일본', provinceOf: () => 'P', label: (s, id) => ({ name: id }),
};
const trip = (startDate, status, scope, regionId) => ({ startDate, endDate: startDate, status, scope, regionId, regionName: regionId, costs: {}, companions: '' });
const Y = new Date().getFullYear();

test('올해 결산은 올해 다녀온 여행만 센다', () => {
  const d = recapData('year', { maps, home: 'KR', entries: [trip(`${Y}-01-02`, 'visited', 'domestic', 'a'), trip(`${Y}-01-03`, 'planned', 'domestic', 'b'), trip(`${Y - 1}-05-01`, 'visited', 'world', 'jp1')] });
  assert.equal(d.year, String(Y));
  assert.equal(d.stats.tripCount, 1);
  assert.equal(d.months[0], 1);
  assert.equal(d.world.done, 0);
});
test('올해 여행이 없으면 가장 최근 해로 만든다', () => {
  const d = recapData('year', { maps, home: 'KR', entries: [trip(`${Y - 1}-05-01`, 'visited', 'world', 'jp1')] });
  assert.equal(d.year, String(Y - 1));
  assert.equal(d.world.done, 1);
});
test('국내 · 세계 카드의 자주 간 곳은 그 지도 안에서만 고른다', () => {
  const entries = [trip(`${Y}-01-02`, 'visited', 'domestic', 'a'), trip(`${Y}-01-05`, 'visited', 'world', 'jp1')];
  assert.deepEqual(recapData('domestic', { maps, home: 'KR', entries }).top.map((r) => r.name), ['a']);
  assert.deepEqual(recapData('world', { maps, home: 'KR', entries }).top.map((r) => r.name), ['jp1']);
});
