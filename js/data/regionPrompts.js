// 기록할 때 보여 줄 질문 한 줄. 국내는 시·군·구마다(data/region-prompts.json), 해외는 도시마다(data/city-prompts.json).
// 두 파일은 scripts/build-region-prompts.mjs 가 data/research 의 표로 만든다.
// 기록에는 아무것도 저장하지 않는다. 메모 칸에 띄워 주는 말일 뿐이다. 못 불러오면 그냥 안 보인다.
import { placeNames } from './stamps.js';

let loading = null;
let prompts = null;
let cities = null;

const getJson = (file, empty) => fetch(new URL(`../../data/${file}`, import.meta.url))
  .then((res) => (res.ok ? res.json() : empty))
  .catch(() => empty);

export function loadRegionPrompts() {
  loading ||= Promise.all([getJson('region-prompts.json', {}), getJson('city-prompts.json', [])]).then(([kr, world]) => {
    prompts = kr && typeof kr === 'object' ? kr : {};
    cities = Array.isArray(world) ? world : [];
    return prompts;
  });
  return loading;
}

/**
 * 지역 목록에서 고른 질문 (아직 못 불러왔거나 없으면 '').
 * 해외 지도의 지역은 도시보다 넓은 곳이 많다 (홋카이도 ⊃ 삿포로 · 오타루). 그래서
 *   1) '세부 장소'에 도시 이름을 적었으면 그 도시의 질문
 *   2) 아니면 목록 순서대로: 국내 지역의 질문, 또는 지역이 곧 그 도시인 해외 지역(도쿄도 · 프라하 …, byRegion)의 질문
 */
export function promptFor(regions, data = prompts, { place = '', world = cities } = {}) {
  const list = regions || [];
  const inRegion = (r) => (r.scope === 'world' ? (world || []).filter((c) => c.ids.includes(r.regionId)) : []);
  if (place) {
    for (const r of list) {
      const named = inRegion(r).find((c) => placeNames(place, c));
      if (named) return named.q;
    }
  }
  for (const r of list) {
    const q = r.scope === 'domestic' ? data?.[r.regionId] : inRegion(r).find((c) => c.byRegion)?.q;
    if (q) return q;
  }
  return '';
}
