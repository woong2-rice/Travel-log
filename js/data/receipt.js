// 한 해 여행 영수증에 찍히는 줄. 저장하지 않고 그 해의 '다녀왔어요' 기록에서 계산한다 (그리기는 js/lib/recapCard.js).
// 브라우저 API 없이 쓰는 순수 함수 (tests/receipt.test.mjs).
import { regionsOf } from './regions.js';
import { stampsOf, collectStamps } from './stamps.js';
import { homeInfo } from './home.js';
import { haversineKm } from './flightData.js';
import { daysOf, fmtInt } from '../lib/format.js';

const SEOUL = { lat: 37.5663, lon: 126.9779 };

/** 거리를 재는 출발점. 사는 도시는 적지 않으므로 한국이면 서울, 다른 나라면 그 나라 지역들의 가운데 */
function startPoint(maps, homeIso) {
  const home = homeInfo(homeIso, maps);
  if (home.kr) return SEOUL;
  const pts = maps.world.filter((r) => maps.countryOf(r.id) === home.name).map((r) => maps.lonLat('world', r.id));
  const mean = (k) => pts.reduce((sum, p) => sum + p[k], 0) / pts.length;
  return pts.length ? { lat: mean('lat'), lon: mean('lon') } : SEOUL;
}

/** 들른 곳 이름. 해외는 도장이 찍힌 도시면 도시 이름으로 ('홋카이도' → '삿포로') */
function stopName(entry, r, maps) {
  const city = r.scope === 'world' && stampsOf({ ...entry, regions: [r] })[0];
  return city ? city.name : maps.label(r.scope, r.regionId, r.regionName).name;
}

/** visited: 그 해에 다녀온 기록. 돌려주는 것: { rows: [[이름, 값]], stamps } */
export function receiptData(visited, maps, homeIso) {
  const recent = [...visited].sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));   // 같으면 최근 여행
  const stops = recent.flatMap((e) => regionsOf(e).map((r) => ({ e, r })));
  const stamps = collectStamps(visited).map((s) => s.stamp);

  const from = startPoint(maps, homeIso);
  let far = null;
  for (const s of stops) {
    const at = maps.lonLat(s.r.scope, s.r.regionId);
    const km = at ? haversineKm(from, at) : -1;
    if (at && (!far || km > far.km)) far = { ...s, km };
  }
  const long = recent.reduce((best, e) => (!best || daysOf(e) > daysOf(best) ? e : best), null);
  const longStops = long ? regionsOf(long) : [];

  const rows = [['다녀온 곳', `${fmtInt(new Set(stops.map(({ r }) => `${r.scope}:${r.regionId}`)).size)}곳`]];
  if (far) rows.push(['가장 멀리 간 곳', stopName(far.e, far.r, maps)]);
  if (long) rows.push(['가장 오래 머문 곳', `${stopName(long, longStops[0], maps)}${longStops.length > 1 ? ` 외 ${longStops.length - 1}곳` : ''} ${daysOf(long)}일`]);
  rows.push(stamps.length ? ['찍은 도장', `${stamps.length}개`] : ['여행한 날', `${fmtInt(visited.reduce((sum, e) => sum + daysOf(e), 0))}일`]);
  rows.push(['남은 그리움', '많음']);
  return { rows, stamps };
}
