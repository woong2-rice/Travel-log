// 계절 엽서: 여행 하나를 달마다 있는 바탕 그림에 얹는 공유 카드. 저장하지 않고 기록에서 그때그때 만든다.
// 메모 · 동행 · 비용은 읽지 않는다. 그리기는 js/lib/recapCard.js. 브라우저 API 없이 쓰는 순수 함수 (tests/postcards.test.mjs).
import { tripLabel, tripPhoto } from './regions.js';
import { fmtRange, fmtStay } from '../lib/format.js';

export const LINE_MAX = 40;

export const postcardSrc = (month) => `img/postcards/postcard_${String(month).padStart(2, '0')}.webp`;

/** 엽서로 만들 수 있는 여행: 날짜가 있는 '다녀왔어요' 기록, 최근 여행부터 */
export const postcardTrips = (entries) => entries.filter((e) => e.status === 'visited' && e.startDate)
  .sort((a, b) => b.startDate.localeCompare(a.startDate));

export const monthOf = (trip) => Number(trip.startDate.slice(5, 7));

/** 고를 바탕의 차례: 여행한 달이 먼저, 그다음은 가까운 달부터 (12월 다음은 1월) */
export function monthOrder(month, months) {
  const away = (m) => Math.min((m - month + 12) % 12, (month - m + 12) % 12);
  return [...months].sort((a, b) => away(a) - away(b) || (a - month + 12) % 12 - (b - month + 12) % 12);
}

/** 엽서에 적는 글. line: 그 자리에서 적은 한 줄 (저장하지 않는다) */
export function postcardText(trip, maps, line = '') {
  const label = tripLabel(trip, maps.label);
  return {
    place: label.parent ? `${label.name}, ${label.parent}` : label.name,
    when: `${fmtRange(trip)}  ·  ${fmtStay(trip)}`,
    line: line.replace(/\s+/g, ' ').trim().slice(0, LINE_MAX),
    photo: tripPhoto(trip),
  };
}
