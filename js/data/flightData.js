// 비행 기록용 정적 데이터(공항 · 항공사)와 계산. 모두 브라우저 안에서 한다.
//   data/airports.json : OurAirports 에서 추린 공항 (scripts/build-airports.mjs 가 만든다). 큰 공항이 앞에 온다.
//   data/airlines.json : 주요 항공사 100곳
// 공항 목록은 520KB라 앱을 열 때가 아니라 비행 탭이 필요로 할 때 한 번만 불러온다.

const BASE = new URL('../../data/', import.meta.url);

let cache = null;
let pending = null;

async function getJson(file) {
  const res = await fetch(new URL(file, BASE));
  if (!res.ok) throw new Error(`${file} 을(를) 불러오지 못했어요 (${res.status})`);
  return res.json();
}

/** 공항 · 항공사 목록을 불러온다 (한 번만). 실패하면 다음에 다시 시도한다. */
export function loadFlightData() {
  if (cache) return Promise.resolve(cache);
  pending ||= Promise.all([getJson('airports.json'), getJson('airlines.json')])
    .then(([airports, airlines]) => { cache = build(airports, airlines); return cache; })
    .catch((err) => { pending = null; throw err; });
  return pending;
}

/** 이미 불러왔으면 데이터, 아니면 null (화면은 코드만으로 먼저 그린다) */
export const flightData = () => cache;

// ---------------------------------------------------------------- 나라 이름 · 국기
// 지도 데이터는 ISO 코드 없이 한글 나라 이름으로 구분한다. 브라우저의 한글 지역명(Intl)을 쓰되,
// 지도와 표기가 다른 곳만 여기서 맞춘다.
const COUNTRY_KO = {
  AU: '호주', ZA: '남아프리카공화국', CD: '콩고민주공화국', CG: '콩고공화국', NC: '누벨칼레도니',
  ER: '에리트레아', PS: '팔레스타인', TR: '튀르키예', HK: '홍콩', MO: '마카오', MP: '북마리아나 제도',
};
let regionNames = null;
export function countryKo(iso) {
  if (!iso) return '';
  if (COUNTRY_KO[iso]) return COUNTRY_KO[iso];
  try {
    regionNames ||= new Intl.DisplayNames(['ko'], { type: 'region' });
    return regionNames.of(iso) || iso;
  } catch { return iso; }
}

/** ISO 두 글자 → 국기 이모지 (이미지 없이). 'JP' → 🇯🇵 */
export function flagEmoji(iso) {
  if (!/^[A-Z]{2}$/.test(iso || '')) return '';
  return String.fromCodePoint(...[...iso].map((c) => 0x1F1E6 + c.charCodeAt(0) - 65));
}

// ---------------------------------------------------------------- 색인 · 검색
const squash = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');

function build(airports, airlines) {
  const airportBy = new Map();
  airports.forEach((a, i) => {
    a.rank = i;                                   // 파일 순서 = 큰 공항 먼저
    a.countryKo = countryKo(a.country);
    a.keys = { iata: a.iata.toLowerCase(), ko: squash(a.name_ko), city: squash(a.city), name: squash(a.name), country: squash(a.countryKo) };
    airportBy.set(a.iata, a);
  });
  const airlineBy = new Map();
  airlines.forEach((l, i) => {
    l.rank = i;
    l.keys = { iata: l.iata.toLowerCase(), ko: squash(l.name_ko), en: squash(l.name_en) };
    airlineBy.set(l.iata, l);
  });
  return { airports, airlines, airport: (code) => airportBy.get(code) || null, airline: (code) => airlineBy.get(code) || null };
}

const ranked = (list, limit) => list.sort((a, b) => a[0] - b[0] || a[1].rank - b[1].rank).slice(0, limit).map((x) => x[1]);

/** 공항 찾기: 코드(ICN) · 한글(인천, 일본) · 영문(Incheon, Seoul). 코드가 맞는 것 → 한글 이름 → 도시 → 영문 이름 → 나라 순 */
export function searchAirports(query, limit = 8) {
  const t = squash(query);
  if (!cache || !t) return [];
  const hits = [];
  for (const a of cache.airports) {
    const k = a.keys;
    const score = k.iata === t ? 0 : k.iata.startsWith(t) ? 1 : (k.ko && k.ko.includes(t)) ? 2
      : k.city.startsWith(t) ? 3 : (k.name.includes(t) || k.city.includes(t)) ? 4 : k.country.includes(t) ? 5 : -1;
    if (score >= 0) hits.push([score, a]);
  }
  return ranked(hits, limit);
}

/** 항공사 찾기: 코드(KE) · 한글(대한항공) · 영문(Korean Air) */
export function searchAirlines(query, limit = 6) {
  const t = squash(query);
  if (!cache || !t) return [];
  const hits = [];
  for (const l of cache.airlines) {
    const k = l.keys;
    const score = k.iata === t ? 0 : k.iata.startsWith(t) ? 1 : k.ko.includes(t) ? 2 : k.en.includes(t) ? 3 : -1;
    if (score >= 0) hits.push([score, l]);
  }
  return ranked(hits, limit);
}

/** 공항을 한 줄로: 이름(한글 우선)과 '도시, 나라' */
export function airportLabel(a) {
  return { title: a.name_ko || a.name, sub: [a.name_ko ? a.city : a.city && a.city !== a.name ? a.city : null, a.countryKo].filter(Boolean).join(', ') };
}

// ---------------------------------------------------------------- 거리 · 시간
const RAD = Math.PI / 180;
const EARTH_R = 6371;                 // km
export const EARTH_ROUND = 40075;     // 지구 한 바퀴(적도 둘레), km
const CRUISE = 800;                   // 추정에 쓰는 평균 속도, km/h
const GROUND = 30;                    // 이륙 · 착륙에 더하는 시간, 분

/** 하버사인 대권 거리(km, 반올림) */
export function haversineKm(a, b) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s))));
}

/** 비행시간을 적지 않았을 때의 추정(분): 거리 ÷ 800km/h + 30분 */
export const estimateMin = (km) => Math.round((km / CRUISE) * 60 + GROUND);

/** 비행 목록 → 구간(방향 무관, 같은 구간은 한 번)과 지난 공항. 목록에 없는 공항 코드는 건너뛴다. */
export function routeSummary(flights, data) {
  const routes = new Map();
  const airports = new Map();
  for (const f of flights) {
    const a = data.airport(f.dep); const b = data.airport(f.arr);
    if (!a || !b) continue;
    const key = [a.iata, b.iata].sort().join('-');
    const r = routes.get(key) || { key, a, b, count: 0 };
    r.count += 1;
    routes.set(key, r);
    [a, b].forEach((p) => airports.set(p.iata, { airport: p, count: (airports.get(p.iata)?.count || 0) + 1 }));
  }
  return { routes: [...routes.values()].sort((x, y) => y.count - x.count), airports: [...airports.values()].sort((x, y) => y.count - x.count) };
}

/**
 * 두 공항을 잇는 호. 떠올랐다 내려앉는 비행처럼, 두 점을 잇는 직선에서 위쪽으로 부푼 2차 베지어 곡선이다.
 * 세계지도 좌표의 [{ x0, y0, cx, cy, x1, y1 }] 를 돌려준다. 태평양을 건너는 구간은 날짜변경선 쪽 짧은 길로 잇고,
 * 지도 양 끝에 모두 보이도록 가로로 한 장(지도 폭) 옮긴 것까지 두 개를 돌려준다. wrapped 로 알 수 있다.
 */
export function routeArcs(a, b, maps) {
  const width = Number(maps.viewBox.world.split(' ')[2]);
  const [x0, y0] = maps.projectWorld(a.lon, a.lat);
  let [x1, y1] = maps.projectWorld(b.lon, b.lat);
  let wrapped = 0;
  if (x1 - x0 > width / 2) { x1 -= width; wrapped = 1; } else if (x1 - x0 < -width / 2) { x1 += width; wrapped = -1; }
  const dx = x1 - x0; const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const peak = Math.min(len * 0.2, 46);                 // 가장 높이 뜨는 정도 (긴 구간도 지나치게 솟지 않게)
  let nx = dy / len; let ny = -dx / len;                // 직선에 수직인 방향 중 화면 위쪽
  if (ny > 0 || (ny === 0 && nx > 0)) { nx = -nx; ny = -ny; }
  const arc = { x0, y0, cx: (x0 + x1) / 2 + nx * peak * 2, cy: (y0 + y1) / 2 + ny * peak * 2, x1, y1, wrapped: Boolean(wrapped) };
  if (!wrapped) return [arc];
  const shift = wrapped * width;                        // 반대쪽 끝에도 같은 호
  return [arc, { ...arc, x0: x0 + shift, cx: arc.cx + shift, x1: x1 + shift }];
}

/** 호를 SVG path d 로 */
export const arcPath = (c) => `M ${c.x0.toFixed(2)},${c.y0.toFixed(2)} Q ${c.cx.toFixed(2)},${c.cy.toFixed(2)} ${c.x1.toFixed(2)},${c.y1.toFixed(2)}`;

// ---------------------------------------------------------------- 공항 → 지도 지역
/** path d(절대좌표 M/L/Z) 안에 점이 있는가 — 홀짝 규칙 */
function pathContains(d, px, py) {
  let inside = false;
  for (const sub of d.split('M')) {
    const nums = sub.match(/-?\d+\.?\d*/g);
    if (!nums || nums.length < 6) continue;
    for (let i = 0, j = nums.length - 2; i < nums.length; j = i, i += 2) {
      const xi = +nums[i]; const yi = +nums[i + 1]; const xj = +nums[j]; const yj = +nums[j + 1];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/**
 * 공항이 있는 해외 지도 지역. 주/현으로 나뉜 나라는 공항 좌표가 들어 있는 곳(없으면 가장 가까운 곳)을 고른다.
 * 지도에 없는 나라(홍콩, 괌 등)와 한국(국내 지도는 시·군·구 체계)은 null.
 */
export function regionForAirport(airport, maps) {
  if (!airport || airport.country === 'KR') return null;
  const want = squash(airport.countryKo || countryKo(airport.country));
  const regions = maps.world.filter((r) => squash(maps.countryOf(r.id)) === want);
  if (!regions.length) return null;
  const [x, y] = maps.projectWorld(airport.lon, airport.lat);
  const region = regions.find((r) => pathContains(r.d, x, y))
    || regions.reduce((best, r) => (Math.hypot(r.cx - x, r.cy - y) < Math.hypot(best.cx - x, best.cy - y) ? r : best));
  return { region, country: maps.countryOf(region.id) };
}
