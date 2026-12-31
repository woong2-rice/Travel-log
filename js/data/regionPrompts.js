// 국내 시·군·구마다 기록할 때 보여 줄 질문 한 줄 (data/region-prompts.json, scripts/build-region-prompts.mjs 가 만든다).
// 기록에는 아무것도 저장하지 않는다. 메모 칸에 띄워 주는 말일 뿐이다. 못 불러오면 그냥 안 보인다.
let loading = null;
let prompts = null;

export function loadRegionPrompts() {
  loading ||= fetch(new URL('../../data/region-prompts.json', import.meta.url))
    .then((res) => (res.ok ? res.json() : {}))
    .catch(() => ({}))
    .then((data) => { prompts = data && typeof data === 'object' ? data : {}; return prompts; });
  return loading;
}

/** 지역 목록에서 처음 나오는 국내 지역의 질문 (아직 못 불러왔거나 없으면 '') */
export function promptFor(regions, data = prompts) {
  if (!data) return '';
  const first = (regions || []).find((r) => r.scope === 'domestic' && data[r.regionId]);
  return first ? data[first.regionId] : '';
}
