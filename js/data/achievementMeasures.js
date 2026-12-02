// 업적용 '여행 습관' · '여행 모양' · '사람' · '기록' · '비행 노선' 수치. 브라우저 API 없는 순수 함수 (테스트가 node 로 돌린다).
// achievements.js 가 단위(rule.unit)마다 여기서 계산한 값으로 판정한다. 모두 '다녀왔어요' 기록만 센다(꿈의 목록 제외).
import { daysOf, costTotal, companionsOf } from '../lib/format.js';
import { estimateMin } from './flightData.js';
import { regionsOf } from './regions.js';

/** 숫자 단위: 목록 없이 값 하나로 판정 (업적 화면에서 '목록 보기'가 없다) */
export const TRAVEL_NUMERIC_UNITS = new Set([
  'season_year', 'streak_years', 'trips_in_year', 'trip_days_max', 'day_trips', 'weekend_trips',
  'trip_regions_max', 'trip_countries_max', 'mixed_trips', 'region_repeat_max', 'new_year_trips',
  'companions_distinct', 'companion_max', 'solo_trips', 'costed_trips', 'photo_trips', 'wishlist_count',
  'long_flight_max', 'same_day_flights_max', 'route_repeat_max', 'day_return_flights', 'flight_min_month_max', 'flight_km_year_max',
]);

/** 3~5월 봄 · 6~8월 여름 · 9~11월 가을 · 12~2월 겨울 (떠난 날 기준, 그 해의 계절) */
export function seasonOf(iso) {
  const m = Number(iso.slice(5, 7));
  return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
}

const weekday = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();     // 0 일 … 6 토
const maxOf = (map) => Math.max(0, ...map.values());
const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);

/**
 * 여행 기록 → 습관 · 모양 · 사람 · 기록 수치.
 * countryOf(r): 지역 하나의 나라 이름 (국내 지도 지역은 '대한민국')
 */
export function travelMeasures(entries, countryOf) {
  const visited = (entries || []).filter((e) => e.status === 'visited' && e.startDate);
  const out = {
    season_year: 0, streak_years: 0, trips_in_year: 0, trip_days_max: 0, day_trips: 0, weekend_trips: 0,
    trip_regions_max: 0, trip_countries_max: 0, mixed_trips: 0, region_repeat_max: 0, new_year_trips: 0,
    companions_distinct: 0, companion_max: 0, solo_trips: 0, costed_trips: 0, photo_trips: 0,
    wishlist_count: (entries || []).filter((e) => e.status === 'wishlist').length,
    month: new Set(),                // 떠난 달 (1~12, 연도 무관) — '열두 달 여행자'
  };
  const seasonsByYear = new Map(); const tripsByYear = new Map(); const regionTrips = new Map();
  const companionTrips = new Map();
  for (const e of visited) {
    const year = e.startDate.slice(0, 4);
    const end = e.endDate || e.startDate;
    const days = daysOf(e);
    if (!seasonsByYear.has(year)) seasonsByYear.set(year, new Set());
    seasonsByYear.get(year).add(seasonOf(e.startDate));
    bump(tripsByYear, year);
    out.month.add(String(Number(e.startDate.slice(5, 7))));
    out.trip_days_max = Math.max(out.trip_days_max, days);
    if (days === 1) out.day_trips += 1;
    if (weekday(e.startDate) === 6 && days <= 2) out.weekend_trips += 1;       // 토요일에 떠나 일요일까지
    if (end.slice(0, 4) > year || e.startDate.slice(5) === '01-01') out.new_year_trips += 1;   // 새해를 여행지에서

    const stops = regionsOf(e);
    out.trip_regions_max = Math.max(out.trip_regions_max, stops.length);
    out.trip_countries_max = Math.max(out.trip_countries_max, new Set(stops.map(countryOf)).size);
    if (stops.some((r) => r.scope === 'domestic') && stops.some((r) => r.scope === 'world')) out.mixed_trips += 1;
    stops.forEach((r) => bump(regionTrips, `${r.scope}:${r.regionId}`));

    const people = companionsOf(e);
    if (people.includes('혼자')) out.solo_trips += 1;
    people.filter((p) => p !== '혼자').forEach((p) => bump(companionTrips, p));
    if (costTotal(e) > 0) out.costed_trips += 1;
    if (e.photo || stops.some((r) => r.photo)) out.photo_trips += 1;     // 대표 사진이나 지역 사진
  }
  out.season_year = Math.max(0, ...[...seasonsByYear.values()].map((s) => s.size));
  out.trips_in_year = maxOf(tripsByYear);
  out.region_repeat_max = maxOf(regionTrips);
  out.companions_distinct = companionTrips.size;
  out.companion_max = maxOf(companionTrips);
  // 연속으로 여행한 해: 2021 · 2022 · 2023 → 3
  const years = [...tripsByYear.keys()].map(Number).sort((a, b) => a - b);
  let run = 0;
  years.forEach((y, i) => { run = i && y === years[i - 1] + 1 ? run + 1 : 1; out.streak_years = Math.max(out.streak_years, run); });
  return out;
}

/** 비행 기록 → 노선 · 하루 · 한 달 수치 */
export function flightMeasures(flights) {
  const out = { long_flight_max: 0, same_day_flights_max: 0, route_repeat_max: 0, day_return_flights: 0, flight_min_month_max: 0, flight_km_year_max: 0 };
  const byDay = new Map(); const routes = new Map(); const minutesByMonth = new Map(); const kmByYear = new Map();
  for (const f of flights || []) {
    const km = Number(f.distanceKm) || 0;
    out.long_flight_max = Math.max(out.long_flight_max, km);
    if (f.date) {
      if (!byDay.has(f.date)) byDay.set(f.date, []);
      byDay.get(f.date).push(f);
      const month = f.date.slice(0, 7);
      minutesByMonth.set(month, (minutesByMonth.get(month) || 0) + (Number(f.durationMin) || estimateMin(km)));
      kmByYear.set(f.date.slice(0, 4), (kmByYear.get(f.date.slice(0, 4)) || 0) + km);
    }
    if (f.dep && f.arr) bump(routes, [f.dep, f.arr].sort().join('-'));      // 가는 편 · 오는 편은 같은 노선
  }
  for (const list of byDay.values()) {
    out.same_day_flights_max = Math.max(out.same_day_flights_max, list.length);
    if (list.some((a) => list.some((b) => b !== a && b.dep === a.arr && b.arr === a.dep))) out.day_return_flights += 1;
  }
  out.route_repeat_max = maxOf(routes);
  out.flight_min_month_max = maxOf(minutesByMonth);
  out.flight_km_year_max = maxOf(kmByYear);
  return out;
}
