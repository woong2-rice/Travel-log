// 다녀온 도시에 찍히는 도장. 저장하지 않고 기록에서 그때그때 계산한다 (기록 형식은 그대로).
// 틀린 도장이 나오지 않게 두 가지로 나눈다:
//   whole: 지도 지역이 곧 그 도시 (서울의 구, 제주시 …) → 그 지역을 다녀왔으면 찍는다
//   그 밖: 지도 지역이 도시보다 넓다 (홋카이도 ⊃ 삿포로) → '세부 장소'에 도시 이름을 적었을 때만 찍는다
// 도시와 지역을 잇는 표는 stampTable.js, 그림이 있는 도장의 목록은 stampFiles.js 에 나눠 둔다. 그림이 없는 도시는 도장이 없다.
// 브라우저 API 없이 쓰는 순수 함수 (tests/stamps.test.mjs).
import { regionsOf } from './regions.js';
import { STAMP_FILES } from './stampFiles.js';
import { STAMP_TABLE } from './stampTable.js';

/** 그림이 있는 도장만. 표의 차례(국내, 해외)를 따른다 */
const files = new Set(STAMP_FILES);
export const STAMPS = STAMP_TABLE.filter((st) => files.has(st.key));

export const stampSrc = (stamp) => `img/stamps/${stamp.key}.webp`;

const inRegion = (st, r) => r.scope === st.scope && st.ids.includes(r.regionId);

/**
 * 세부 장소에 그 도시를 적었는가. 쉼표 등으로 나눈 칸이 도시 이름으로 시작할 때만:
 * '삿포로, 오타루' · '오사카 난바' · '교토역' 은 맞고, '신타이베이' · '파리바게뜨' · '뉴욕주' · '파리 근교' 는 아니다.
 */
export function placeNames(place, st) {
  return String(place || '').normalize('NFC').split(/[,،、·/→>+&|;~()\n-]+/).some((part) => {
    const words = part.trim().split(/\s+/);
    if (/^(근교|외곽|주|현|부|경유|제외)$/.test(words[1] || '')) return false;
    return [st.name, ...(st.also || [])].some((n) => words[0].startsWith(n) && /^(시|시내|역)?$/.test(words[0].slice(n.length)));
  });
}

/** 이 여행에서 찍힌 도장들 (들른 순서). '다녀왔어요' 기록만 */
export function stampsOf(entry, stamps = STAMPS) {
  if (entry?.status !== 'visited') return [];
  const out = [];
  for (const r of regionsOf(entry)) {
    for (const st of stamps) {
      if (inRegion(st, r) && (st.whole || placeNames(entry.place, st)) && !out.includes(st)) out.push(st);
    }
  }
  return out;
}

/** 모은 도장: 가장 최근에 다녀온 곳부터, 같은 도장은 한 번. [{ stamp, count }] — count 는 여행 수 */
export function collectStamps(entries) {
  const got = new Map();
  [...entries].sort((a, b) => (b.startDate || '').localeCompare(a.startDate || '')).forEach((e) => {
    stampsOf(e).forEach((stamp) => {
      if (got.has(stamp.key)) got.get(stamp.key).count += 1;
      else got.set(stamp.key, { stamp, count: 1 });
    });
  });
  return [...got.values()];
}
