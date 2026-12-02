// 지역 이름 검색: 지도의 '지역 찾기'와 기록 수정 폼의 '지역 바꾸기'가 같이 쓴다.
// 국내는 '부산시 수영구'처럼 시 이름을 붙인 화면 이름으로 보여주고, 원래 이름 · 시도 약칭으로도 찾게 한다.

const cache = new WeakMap();

/** 지도 데이터 → 검색 색인 (지도마다 한 번만 만든다) */
export function regionIndex(maps) {
  if (cache.has(maps)) return cache.get(maps);
  const index = [
    ...maps.kr.map((r) => {
      const l = maps.label('domestic', r.id);
      // 검색어는 원래 이름·화면 이름·시도 모두에 맞춘다 ('수영구', '부산 수영', '팔달구')
      const prov = r.prov || '';
      const city = r.city ? `${r.city.replace(/(특별)?시$/, '')} ` : '';   // '광주 동구'도 찾게
      return {
        scope: 'domestic', id: r.id, raw: r.name, full: l.full,
        find: `${r.name} | ${l.full} | ${prov} ${r.name} | ${prov} ${l.name} | ${city}${r.name}`, name: l.name, parent: l.parent,
      };
    }),
    ...maps.world.map((r) => {
      const l = maps.label('world', r.id);
      return { scope: 'world', id: r.id, raw: r.name, full: l.full, find: r.name, name: l.name, parent: l.parent || '해외' };
    }),
  ];
  cache.set(maps, index);
  return index;
}

/** 검색어에 맞는 지역 (이름이 검색어로 시작하는 것, 짧은 이름 먼저) */
export function searchRegions(maps, q, limit = 8) {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  return regionIndex(maps)
    .filter((r) => r.find.toLowerCase().includes(t) || r.find.replace(/\s+/g, '').toLowerCase().includes(t.replace(/\s+/g, '')))
    .sort((a, b) => Number(!a.raw.startsWith(t)) - Number(!b.raw.startsWith(t)) || a.name.length - b.name.length)
    .slice(0, limit);
}
