// 다녀온 도시에 찍히는 도장. 저장하지 않고 기록에서 그때그때 계산한다 (기록 형식은 그대로).
// 틀린 도장이 나오지 않게 두 가지로 나눈다:
//   whole: 지도 지역이 곧 그 도시 (서울의 구, 제주시 …) → 그 지역을 다녀왔으면 찍는다
//   그 밖: 지도 지역이 도시보다 넓다 (홋카이도 ⊃ 삿포로) → '세부 장소'에 도시 이름을 적었을 때만 찍는다
// 그림이 없는 지역은 도장이 없다. 싱가포르 · 홍콩은 지도에 없는 지역이라 넣지 않았다.
// 브라우저 API 없이 쓰는 순수 함수 (tests/stamps.test.mjs).
import { regionsOf } from './regions.js';

const kr = (...ids) => ({ scope: 'domestic', ids, whole: true });
const city = (id) => ({ scope: 'world', ids: [id], whole: true });
const within = (...ids) => ({ scope: 'world', ids, whole: false });

// 하노이 · 다낭은 이 지도에서 이웃 구역과 경계가 어긋나 있어, 고를 만한 두 구역을 모두 받는다 (도시 이름이 있어야 찍힌다)
export const STAMPS = [
  { key: 'seoul', name: '서울', scope: 'domestic', prefix: '11', whole: true },     // 25개 구
  { key: 'busan', name: '부산', scope: 'domestic', prefix: '26', whole: true },     // 16개 구·군
  { key: 'jeju', name: '제주', ...kr('50110', '50130') },
  { key: 'gyeongju', name: '경주', ...kr('47130') },
  { key: 'jeonju', name: '전주', ...kr('52111', '52113') },
  { key: 'gangneung', name: '강릉', ...kr('51150') },
  { key: 'tokyo', name: '도쿄', ...city('jpn-1860') },
  { key: 'london', name: '런던', ...city('unitedkingdom-greaterlondon') },
  { key: 'osaka', name: '오사카', ...within('jpn-1852') },
  { key: 'kyoto', name: '교토', ...within('jpn-1850') },
  { key: 'fukuoka', name: '후쿠오카', ...within('jpn-1829') },
  { key: 'sapporo', name: '삿포로', ...within('jpn-1847') },
  { key: 'taipei', name: '타이베이', also: ['타이페이'], ...within('taiwan') },
  { key: 'bangkok', name: '방콕', ...within('thailand-central') },
  { key: 'chiangmai', name: '치앙마이', ...within('thailand-northern') },
  { key: 'hanoi', name: '하노이', ...within('vietnam-ngbc', 'vietnam-ngbngsnghng') },
  { key: 'danang', name: '다낭', ...within('vietnam-namtrungb', 'vietnam-qungnam') },
  { key: 'paris', name: '파리', ...within('france-ledefrance') },
  { key: 'rome', name: '로마', ...within('italy-lazio') },
  { key: 'barcelona', name: '바르셀로나', ...within('spain-catalua') },
  { key: 'newyork', name: '뉴욕', ...within('usa-3559') },
  { key: 'sydney', name: '시드니', ...within('aus-2654') },
];

export const stampSrc = (stamp) => `img/stamps/${stamp.key}.webp`;

const inRegion = (st, r) => r.scope === st.scope
  && (st.prefix ? String(r.regionId).startsWith(st.prefix) : st.ids.includes(r.regionId));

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
export function stampsOf(entry) {
  if (entry?.status !== 'visited') return [];
  const out = [];
  for (const r of regionsOf(entry)) {
    for (const st of STAMPS) {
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
