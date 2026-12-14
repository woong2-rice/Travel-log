// 비행기 말고 다른 이동수단 기록(기차 · 버스 · 자동차 · 배). supabase/journeys.sql 의 journeys 테이블.
// 비행(flights)과 나눈 이유: 출발 · 도착이 공항 코드가 아니라 역 · 터미널 · 지역 이름이고(정해진 공식 목록이 없어 자유 입력),
// 비행 통계 · 업적(누적 비행시간 등)에 기차 · 버스 시간이 섞이면 안 되기 때문.
// 장소 입력은 공항 검색(flightData.js 의 searchAirports)처럼 후보를 띄우되, 후보는 '전에 적은 장소 이름'에서 찾는다.
// 걸린 시간은 수단마다 속도가 너무 달라 거리로 추정하지 않는다 (적은 것만 합친다).

/** 수단마다 입력칸 이름 · 예시. number 가 null 이면 번호 칸을 숨긴다 */
export const MODES = [
  { value: 'train', label: '기차', icon: 'train', from: '출발역', to: '도착역', fromHint: '예: 서울역', toHint: '예: 부산역',
    operator: '열차 · 회사', operatorHint: '예: KTX, 코레일, JR', number: '열차번호', numberHint: '예: 101' },
  { value: 'bus', label: '버스', icon: 'bus', from: '출발 터미널 · 정류장', to: '도착 터미널 · 정류장', fromHint: '예: 서울고속버스터미널', toHint: '예: 강릉',
    operator: '버스 종류 · 회사', operatorHint: '예: 고속버스, 시외버스', number: '노선번호', numberHint: '예: 6001' },
  { value: 'car', label: '자동차', icon: 'car', from: '출발지', to: '도착지', fromHint: '예: 집', toHint: '예: 속초',
    operator: '차', operatorHint: '예: 렌터카, 내 차', number: null, numberHint: '' },
  { value: 'ferry', label: '배', icon: 'ship', from: '출발 항구', to: '도착 항구', fromHint: '예: 목포항', toHint: '예: 제주항',
    operator: '선사 · 배 이름', operatorHint: '예: 퀸제누비아', number: '항차 · 편', numberHint: '' },
];
export const MODE_VALUES = MODES.map((m) => m.value);
export const modeInfo = (value) => MODES.find((m) => m.value === value) || MODES[0];

const MAX_MIN = 7 * 24 * 60;   // 한 번 이동에 일주일(분)을 넘으면 잘못 적은 것으로 본다
const MAX_KM = 20000;

const norm = (t) => String(t ?? '').trim().replace(/\s+/g, ' ');
const squash = (t) => norm(t).toLowerCase().replace(/\s+/g, '');

/** 같은 수단 · 같은 날 · 같은 출발 · 같은 도착 · 같은 번호면 같은 이동 (띄어쓰기 · 대소문자 무시) */
export const journeyDupKey = (j) => [j.mode, j.date, squash(j.from), squash(j.to), squash(j.serviceNo)].join('|');

/** 폼 값 → { journey } 또는 { error }. 저장 전에 한 번 거른다 */
export function checkJourney(draft) {
  const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; };
  const j = {
    mode: MODE_VALUES.includes(draft.mode) ? draft.mode : '',
    date: String(draft.date || ''),
    from: norm(draft.from), to: norm(draft.to),
    operator: norm(draft.operator), serviceNo: norm(draft.serviceNo).toUpperCase(),
    durationMin: num(draft.durationMin), distanceKm: num(draft.distanceKm),
    note: String(draft.note ?? '').trim(),
  };
  if (!j.mode) return { error: '이동수단을 골라 주세요.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j.date)) return { error: '날짜를 골라 주세요.' };
  if (!j.from) return { error: '어디서 출발했는지 적어 주세요.' };
  if (!j.to) return { error: '어디에 도착했는지 적어 주세요.' };
  if (j.mode !== 'car' && squash(j.from) === squash(j.to)) return { error: '출발과 도착이 같아요.' };
  if (j.durationMin && j.durationMin > MAX_MIN) return { error: '걸린 시간이 너무 길어요. 시간과 분을 확인해 주세요.' };
  if (j.distanceKm && j.distanceKm > MAX_KM) return { error: '거리가 너무 길어요. km 단위로 적어 주세요.' };
  if (modeInfo(j.mode).number === null) j.serviceNo = '';
  return { journey: j };
}

/**
 * 출발 · 도착 입력칸 후보: 전에 적은 장소 이름에서 찾는다 (자주 쓴 곳 먼저, 같은 수단으로 간 곳을 더 먼저).
 * query 가 있으면 띄어쓰기 · 대소문자를 무시하고 그 글자가 들어간 이름만.
 */
export function placeSuggestions(journeys, { mode = null, query = '', limit = 8 } = {}) {
  const byName = new Map();
  for (const j of journeys || []) {
    for (const p of [j.from, j.to]) {
      const name = norm(p);
      if (!name) continue;
      const key = squash(name);
      const cur = byName.get(key) || { name, count: 0, sameMode: 0 };
      cur.count += 1;
      if (mode && j.mode === mode) cur.sameMode += 1;
      byName.set(key, cur);
    }
  }
  const q = squash(query);
  return [...byName.entries()]
    .filter(([key]) => !q || key.includes(q))
    .map(([, v]) => v)
    .sort((a, b) => b.sameMode - a.sameMode || b.count - a.count || a.name.localeCompare(b.name, 'ko'))
    .slice(0, limit)
    .map((v) => v.name);
}

const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '');
const sumMin = (list) => list.reduce((s, j) => s + (j.durationMin || 0), 0);
const sumKm = (list) => list.reduce((s, j) => s + (j.distanceKm || 0), 0);

/** 연표용: 연도별(최신부터), 연도마다 횟수 · 적은 시간 합 */
export function journeyGroups(journeys) {
  const groups = new Map();
  [...(journeys || [])].sort(byDateDesc).forEach((j) => {
    const y = (j.date || '').slice(0, 4);
    if (!groups.has(y)) groups.set(y, []);
    groups.get(y).push(j);
  });
  return [...groups.entries()].map(([year, items]) => ({ year, items, count: items.length, min: sumMin(items) }));
}

/**
 * 통계: 전체 · 수단별 횟수, 적은 시간 · 거리 합(적지 않은 건 0으로, timed · measured 로 몇 건이 들어갔는지 알린다),
 * 다녀간 장소 수, 가장 많이 다닌 구간(방향 무관).
 */
export function journeyStats(journeys) {
  const list = journeys || [];
  const byMode = MODES.map((m) => {
    const items = list.filter((j) => j.mode === m.value);
    return { mode: m.value, label: m.label, icon: m.icon, count: items.length, min: sumMin(items), km: sumKm(items) };
  }).filter((x) => x.count);
  const places = new Set();
  const routes = new Map();
  list.forEach((j) => {
    places.add(squash(j.from)); places.add(squash(j.to));
    const [a, b] = [norm(j.from), norm(j.to)].sort((x, y) => squash(x).localeCompare(squash(y)));
    const key = `${j.mode}|${squash(a)}|${squash(b)}`;
    const r = routes.get(key) || { mode: j.mode, a, b, count: 0 };
    r.count += 1;
    routes.set(key, r);
  });
  const topRoute = [...routes.values()].sort((x, y) => y.count - x.count)[0] || null;
  return {
    count: list.length,
    totalMin: sumMin(list), timed: list.filter((j) => j.durationMin).length,
    totalKm: sumKm(list), measured: list.filter((j) => j.distanceKm).length,
    places: places.size,
    byMode,
    topRoute: topRoute && topRoute.count > 1 ? topRoute : null,
  };
}
