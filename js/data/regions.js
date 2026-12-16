// 여행 하나의 지역 목록 (오사카 → 교토 → 나라). 브라우저 API 없이 쓰는 순수 함수 (업적 엔진 테스트도 쓴다).
// entry.regions: [{ scope, regionId, regionName, visitDate }] — 순서대로. 첫 지역은 entry.scope/regionId/regionName 과 같다.
// regions 가 없으면(예시 기록 · trip_regions 를 아직 만들지 않은 DB) 첫 지역 하나뿐인 여행으로 본다.

export function regionsOf(e) {
  if (!e) return [];
  if (Array.isArray(e.regions) && e.regions.length) return e.regions;
  return [{ scope: e.scope, regionId: e.regionId, regionName: e.regionName, visitDate: null }];
}

/** 그 여행이 이 지역을 지났는가 */
export const hasRegion = (e, scope, regionId) => regionsOf(e).some((r) => r.scope === scope && r.regionId === regionId);

/** 첫 지역을 entry 의 지역 칸에 맞춘다 (저장 전 · 불러온 뒤) */
export function withRegions(entry, regions) {
  const list = regions && regions.length ? regions : regionsOf(entry);
  const [first] = list;
  return { ...entry, regions: list, scope: first.scope, regionId: first.regionId, regionName: first.regionName };
}

/** 여행을 대표하는 사진: 대표 사진, 없으면 첫 지역 사진 (연표 썸네일) */
export const tripPhoto = (e) => e?.photo || regionsOf(e).find((r) => r.photo)?.photo || null;

/** 그 지역에서의 사진: 지역마다 넣은 사진, 없으면 여행 대표 사진 (지도 사진 모드 · 기록 창) */
export function photoAt(e, scope, regionId) {
  const r = regionsOf(e).find((x) => x.scope === scope && x.regionId === regionId);
  return r?.photo || e?.photo || null;
}

/**
 * 화면용 여행 이름: '오사카부' 또는 '오사카부 외 2곳'. label(scope, id, raw) → { name, parent }
 * 돌려주는 것: { name, parent, more, all } — all 은 모든 지역의 전체 이름(검색 · 읽어주기용)
 */
export function tripLabel(e, label) {
  const list = regionsOf(e);
  const first = label(list[0].scope, list[0].regionId, list[0].regionName);
  const more = list.length - 1;
  return {
    name: more ? `${first.name} 외 ${more}곳` : first.name,
    parent: first.parent,
    more,
    all: list.map((r) => label(r.scope, r.regionId, r.regionName).full).join(' → '),
  };
}

/** 연표 검색어와 일치한 세부 지역명 (나라·상위 지역명은 제외) */
export function matchingRegionNames(e, query, label) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const seen = new Set();
  return regionsOf(e).flatMap((r) => {
    const displayed = label(r.scope, r.regionId, r.regionName);
    const raw = r.regionName || '';
    if (![raw, displayed.name].some((name) => name.toLowerCase().includes(q))) return [];
    const name = displayed.name || raw;
    if (seen.has(name)) return [];
    seen.add(name);
    return [name];
  });
}
