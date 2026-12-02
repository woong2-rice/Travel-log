// 업적 판정 엔진. 브라우저 API를 쓰지 않는 순수 함수만 둔다 (tests/achievements.test.mjs 가 node 로 돌린다).
// 정의는 data/achievements.json · data/country_groups.json, 불러오기와 저장은 achievementSync.js 가 맡는다.
// 비행 업적(category: flight)은 flights 테이블 기록으로 센다: 횟수 · 거리(km) · 시간(분) · 공항 · 항공사 · 항공 동맹.
// 여행 습관 · 모양 · 사람 · 기록(category: travel)과 비행 노선 수치는 achievementMeasures.js 가 계산한다.
import { estimateMin } from './flightData.js';
import { regionsOf } from './regions.js';
import { TRAVEL_NUMERIC_UNITS, travelMeasures, flightMeasures } from './achievementMeasures.js';

/** 숫자로 세는 단위 (목록이 없다): 비행 횟수 · 거리 · 시간 + 여행 습관 · 노선 수치 */
export const NUMERIC_UNITS = new Set(['flight', 'flight_km', 'flight_min', ...TRAVEL_NUMERIC_UNITS]);

/** 단일 업적(단계 없음)을 달성했을 때의 tier 값 */
export const SINGLE_TIER = 'complete';

/** 구로 나뉜 시를 하나로: '수원시팔달구' → '수원시' */
const municipalityOf = (name) => { const m = name.match(/^(.+?시)(.+구)$/); return m ? m[1] : name; };

/**
 * 판정기를 만든다. 지도와 정의를 한 번만 색인해 두고, 돌려준 함수는 기록만 받는다.
 *   defs: achievements.json, groups: country_groups.json
 *   kr: kr-map.json 의 지역 배열, world: world-map.json 의 지역 배열
 *   airlines: airlines.json 배열 (항공 동맹 판정용, 없으면 동맹 업적은 0)
 *   home: 거주 국가 { iso, name } (없거나 KR 이면 지금까지와 같다). 다른 나라면
 *         - 국내(category: domestic) 업적은 한국 지도 기준이라 빼고
 *         - 그 나라 지역 기록은 '국내'라 나라 수에서 빼고, 국내 지도(한국) 기록은 '대한민국' 방문으로 센다
 */
export function createEvaluator({ defs, groups, kr, world, home = null, airlines = [] }) {
  const allianceOf = new Map(airlines.filter((a) => a.alliance).map((a) => [a.iata, a.alliance]));
  const homeKR = !home || home.iso === 'KR';
  // 해외: 지역 id → 나라 (주/현으로 나뉜 나라도 하나로). maps.countryOf 와 같은 기준.
  const countryById = new Map(world.map((r) => [r.id, r.kind === 'state' ? r.country : r.name]));
  const continentByCountry = new Map();
  for (const [id, c] of Object.entries(groups.continents)) c.members.forEach((n) => continentByCountry.set(n, id));

  // 국내: 지역 id → 단위별 이름
  const krById = new Map(kr.map((r) => [r.id, {
    region: r.id,
    province: r.prov,
    metro: r.city || (r.prov === '세종' ? '세종시' : ''),
    municipality: `${r.prov} ${municipalityOf(r.name)}`,
    prov: r.prov,
  }]));

  const memberLists = { ...groups.groups, ...groups.continents };

  /** 규칙이 가리키는 목록. 나라 수처럼 목록 없이 세는 규칙이면 null */
  function universe(rule) {
    if (rule.list) return rule.list;
    if (rule.group) {
      const g = memberLists[rule.group];
      if (!g) throw new Error(`업적 규칙의 묶음을 찾을 수 없어요: ${rule.group}`);
      return g.members;
    }
    if (rule.alliance) return airlines.filter((a) => a.alliance === rule.alliance).map((a) => a.iata);
    if (rule.unit === 'continent') return Object.keys(groups.continents);
    if (['country', 'country_home', 'airport', 'airline', 'month'].includes(rule.unit) || NUMERIC_UNITS.has(rule.unit)) return null;
    const units = [...krById.values()].filter((u) => !rule.province || u.prov === rule.province).map((u) => u[rule.unit]).filter(Boolean);
    return [...new Set(units)];
  }

  const plans = defs.achievements.filter((a) => a.available !== false && (homeKR || a.category !== 'domestic')).map((a) => ({
    def: a,
    lists: a.rule.any_of ? Object.values(a.rule.any_of) : [universe(a.rule)],
  }));

  /** 다녀온 곳(과 비행)을 단위별 집합 · 숫자로 */
  function visitedSets(entries, flights = []) {
    const sets = {
      country: new Set(), continent: new Set(), region: new Set(), province: new Set(), metro: new Set(), municipality: new Set(),
      airport: new Set(), airline: new Set(), alliance: new Set(), flight: 0, flight_km: 0, flight_min: 0,
    };
    for (const f of flights || []) {
      const km = Number(f.distanceKm) || 0;
      sets.flight += 1;
      sets.flight_km += km;
      sets.flight_min += Number(f.durationMin) || estimateMin(km);     // 시간을 안 적었으면 거리로 추정 (비행 통계와 같은 기준)
      if (f.dep) sets.airport.add(f.dep);
      if (f.arr) sets.airport.add(f.arr);
      if (f.airline) {
        sets.airline.add(f.airline);
        if (allianceOf.has(f.airline)) sets.alliance.add(allianceOf.get(f.airline));
      }
    }
    // 여행 하나에 지역이 여럿이면(오사카 → 교토 → 나라) 지역마다 센다. 집합이라 같은 곳은 한 번만.
    for (const e of entries) {
      if (e.status !== 'visited') continue;
      for (const r of regionsOf(e)) {
        if (r.scope === 'world' || (r.scope === 'domestic' && !homeKR)) {
          const country = r.scope === 'domestic' ? '대한민국' : countryById.get(r.regionId) || r.regionName;
          if (!country || (!homeKR && country === home.name)) continue;     // 거주국 여행은 '국내'
          sets.country.add(country);
          const continent = continentByCountry.get(country);
          if (continent) sets.continent.add(continent);
        } else if (r.scope === 'domestic') {
          const u = krById.get(r.regionId);
          if (!u) continue;
          sets.region.add(u.region);
          sets.province.add(u.province);
          sets.municipality.add(u.municipality);
          if (u.metro) sets.metro.add(u.metro);
        }
      }
    }
    // 여행 습관 · 모양 · 사람 · 기록 · 비행 노선 (숫자), 떠난 달(집합)
    const countryOfStop = (r) => (r.scope === 'domestic' ? '대한민국' : countryById.get(r.regionId) || r.regionName);
    Object.assign(sets, travelMeasures(entries, countryOfStop), flightMeasures(flights));
    // 거주국까지 넣은 나라 집합 (한·중·일처럼 '우리나라'가 들어가는 묶음용): 거주국을 다녀온 기록이 있으면 더한다
    sets.country_home = new Set(sets.country);
    const homeName = homeKR ? '대한민국' : home.name;
    if (entries.some((e) => e.status === 'visited' && regionsOf(e).some((r) => countryOfStop(r) === homeName))) sets.country_home.add(homeName);
    return sets;
  }

  // 목록 항목이 배열이면 '그중 어디든 한 곳'
  const hit = (set, item) => (Array.isArray(item) ? item.some((x) => set.has(x)) : set.has(item));
  const countHits = (set, list) => list.reduce((n, item) => n + (hit(set, item) ? 1 : 0), 0);

  /**
   * 기록 → 업적별 결과 [{ id, tier, progress, total, tiers, next }]
   *   tier: 지금 달성한 가장 높은 단계 (없으면 null, 단일 업적은 'complete')
   *   progress / total: 채운 수 / 끝까지 채우는 데 필요한 수
   *   tiers: 달성한 단계 전부 (낮은 것부터), next: 다음 단계에 필요한 수 (없으면 null)
   */
  /**
   * 업적 하나의 체크리스트(도감의 '목록 보기'): { label, items: [{ key, done }] }
   *   key 는 규칙 목록의 항목 그대로(문자열, 또는 '그중 한 곳'인 배열). 나라 수처럼 목록이 없으면 다녀온 곳만.
   *   any_of 규칙은 가장 많이 채운 목록 하나와 그 이름(label, 예: '중구').
   */
  evaluate.items = (entries, id, flights = []) => {
    const plan = plans.find((p) => p.def.id === id);
    if (!plan) return null;
    if (NUMERIC_UNITS.has(plan.def.rule.unit)) return { label: null, items: [], numeric: true };   // 거리 · 시간 · 횟수는 목록이 없다
    const set = visitedSets(entries || [], flights)[plan.def.rule.unit];
    if (!plan.lists[0]) return { label: null, items: [...set].sort((a, b) => a.localeCompare(b, 'ko')).map((key) => ({ key, done: true })) };
    let best = 0;
    plan.lists.forEach((list, i) => { if (countHits(set, list) > countHits(set, plan.lists[best])) best = i; });
    const labels = plan.def.rule.any_of ? Object.keys(plan.def.rule.any_of) : [null];
    return { label: labels[best], items: plan.lists[best].map((key) => ({ key, done: hit(set, key) })) };
  };
  return evaluate;

  function evaluate(entries, flights = []) {
    const sets = visitedSets(entries || [], flights);
    return plans.map(({ def, lists }) => {
      const { rule } = def;
      const set = sets[rule.unit];
      if (set === undefined) throw new Error(`알 수 없는 업적 단위: ${rule.unit} (${def.id})`);
      const raw = NUMERIC_UNITS.has(rule.unit) ? Math.floor(set)
        : Math.max(...lists.map((list) => (list ? countHits(set, list) : set.size)));

      if (def.tiers?.length) {
        const reached = def.tiers.filter((t) => raw >= t.at);
        const total = def.tiers[def.tiers.length - 1].at;
        return {
          id: def.id, tier: reached.length ? reached[reached.length - 1].tier : null,
          progress: Math.min(raw, total), total,
          tiers: reached.map((t) => t.tier), next: def.tiers[reached.length]?.at ?? null,
        };
      }
      const total = rule.type === 'set_n_of' || rule.type === 'reach' ? rule.n : Math.max(...lists.map((list) => list.length));
      const done = total > 0 && raw >= total;
      return {
        id: def.id, tier: done ? SINGLE_TIER : null,
        progress: Math.min(raw, total), total,
        tiers: done ? [SINGLE_TIER] : [], next: done ? null : total,
      };
    });
  }
}

const evaluators = new WeakMap();
/**
 * 순수 함수: 기록 → [{ id, tier, progress, total, … }].
 * data 는 createEvaluator 에 넘기는 것과 같은 { defs, groups, kr, world } (같은 객체면 색인을 다시 만들지 않는다).
 */
export function evaluateAchievements(entries, data, flights = []) {
  if (!evaluators.has(data)) evaluators.set(data, createEvaluator(data));
  return evaluators.get(data)(entries, flights);
}

/** 결과에서 달성한 것만 (업적 id, 단계) 쌍으로 펼친다 — user_achievements 의 행 하나가 쌍 하나 */
export function unlockedPairs(results) {
  return results.flatMap((r) => r.tiers.map((tier) => ({ id: r.id, tier })));
}

// ---------------------------------------------------------------- 업적 화면용 (순수 함수)
/** 'YYYY.MM.DD 달성' (기기 시간대 기준). 시각을 모르면 null */
export function fmtUnlocked(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())} 달성`;
}

/**
 * 달성 임박순: 다음 목표(다음 단계, 없으면 끝)까지 채운 비율이 높은 순.
 * 끝까지 달성한 업적은 더 다가갈 것이 없으므로 맨 뒤. 같은 비율이면 남은 수가 적은 순.
 */
export function nearFirst(a, b) {
  const finished = (r) => Boolean(r.tier) && r.next == null;
  if (finished(a) !== finished(b)) return finished(a) ? 1 : -1;
  const goal = (r) => r.next ?? r.total;
  const ratio = (r) => (goal(r) ? r.progress / goal(r) : 0);
  return ratio(b) - ratio(a) || (goal(a) - a.progress) - (goal(b) - b.progress);
}
