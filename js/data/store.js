// 앱 상태 한 곳. 화면 컴포넌트는 store.subscribe 로 다시 그리고, 바꿀 때는 아래 action 만 부른다.
// 같은 숫자가 여러 화면에 나오면(진행률, 총 방문 등) 반드시 여기 selector 하나에서 계산한다.

import * as api from './api.js';
import { SAMPLE_ENTRIES, SAMPLE_FLIGHTS, SAMPLE_JOURNEYS } from './sample.js';
import { loadMaps } from './maps.js';
import { estimateMin } from './flightData.js';
import { makeThumbnail } from '../lib/image.js';
import { retryWhenTokenRefused } from '../lib/retry.js';
import { clearPhotoCache } from './photos.js';
import { readHome, writeHome, isValidHome, homeInfo } from './home.js';
import { regionsOf, hasRegion, withRegions } from './regions.js';
import { costTotal, daysOf, companionsOf, COST_KEYS, todayIso } from '../lib/format.js';

const state = {
  mode: 'sample',        // 'sample' | 'cloud'
  backend: false,        // 서버 모듈을 불러왔는가
  user: null,            // { id, email }
  entries: [],
  flights: [],           // 비행 기록 (flights 테이블)
  journeys: [],          // 다른 이동수단 기록 (journeys 테이블: 기차 · 버스 · 자동차 · 배)
  home: readHome(),      // 거주 국가 ISO ('국내'의 기준, 기본 KR) — home.js
  loading: true,
  error: null,
};

const listeners = new Set();
export const store = {
  get: () => state,
  set(patch) { Object.assign(state, patch); listeners.forEach((fn) => fn(state)); },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

// ---------------------------------------------------------------- 시작 · 로그인
export async function boot() {
  const { available, session } = await api.connect();
  store.set({ backend: available });
  if (session) await enterCloud(session);
  else {
    if (available) clearPhotoCache();      // 다른 곳에서 로그아웃했거나 로그인이 만료된 기기
    store.set({ mode: 'sample', entries: structuredClone(SAMPLE_ENTRIES), flights: structuredClone(SAMPLE_FLIGHTS), journeys: structuredClone(SAMPLE_JOURNEYS), loading: false });
  }

  api.onAuthChange(async (event, sess) => {
    if (sess && (!state.user || state.user.id !== sess.user.id)) {
      if (state.user) clearPhotoCache();
      await enterCloud(sess);
    }
    if (event === 'SIGNED_OUT') clearPhotoCache();
    if (event === 'SIGNED_OUT') store.set({ mode: 'sample', user: null, entries: structuredClone(SAMPLE_ENTRIES), flights: structuredClone(SAMPLE_FLIGHTS), journeys: structuredClone(SAMPLE_JOURNEYS) });
  });
}

async function enterCloud(session) {
  // 계정에 저장한 거주 국가가 있으면 그것을 따른다 (다른 기기에서 바꾼 값)
  const savedHome = session.user.user_metadata?.home_country;
  if (isValidHome(savedHome) && savedHome !== state.home) writeHome(savedHome);
  const home = isValidHome(savedHome) ? savedHome : state.home;
  // 예시 기록을 먼저 비운다: 불러오지 못했을 때 예시가 내 기록처럼 보이지 않게
  store.set({ loading: true, error: null, entries: [], user: { id: session.user.id, email: session.user.email || '', provider: session.user.app_metadata?.provider || 'email' }, mode: 'cloud', flights: [], journeys: [], home });
  touchActivityThrottled(session.user.id);
  try {
    // 비행 기록은 따로 받는다: flights 테이블이 아직 없어도 여행 기록은 그대로 열린다
    const flights = retryWhenTokenRefused(() => api.fetchFlights(session.user.id)).catch((err) => {
      console.warn('비행 기록을 불러오지 못했어요. supabase/flights.sql 을 실행했는지 확인하세요.', err);
      return [];
    });
    // 이동 기록도 따로: journeys 테이블(supabase/journeys.sql)이 아직 없어도 나머지는 그대로 열린다
    const journeys = retryWhenTokenRefused(() => api.fetchJourneys(session.user.id)).catch((err) => {
      console.warn('이동 기록을 불러오지 못했어요. supabase/journeys.sql 을 실행했는지 확인하세요.', err);
      return [];
    });
    const entries = await migrateRegions(await retryWhenTokenRefused(() => api.fetchEntries(session.user.id)), session.user.id);
    store.set({ entries, flights: await flights, journeys: await journeys, loading: false, error: null });
  } catch (err) {
    console.error(err);
    store.set({ loading: false, error: '기록을 불러오지 못했어요. 저장된 기록은 그대로 있으니 앱을 다시 열어 주세요.' });
  }
}

// 행정구역이 바뀌어 없어진 지역(예: 인천 중구 → 제물포구·영종구)에 남은 기록을 새 지역으로 옮긴다.
// 화면에는 바로 새 지역으로 보이고, 서버에도 한 번 고쳐 쓴다 (실패하면 다음에 열 때 다시 시도).
async function migrateRegions(entries, userId) {
  let maps;
  try { maps = await loadMaps(); } catch { return entries; }
  const moved = [];
  const out = entries.map((e) => {
    let changed = false;
    const regions = regionsOf(e).map((r) => {
      const m = maps.migrate({ ...e, scope: r.scope, regionId: r.regionId, regionName: r.regionName });
      if (!m) return r;
      changed = true;
      return { ...r, regionId: m.regionId, regionName: m.regionName };
    });
    if (!changed) return e;
    const next = withRegions(e, regions);
    moved.push(next);
    return next;
  });
  if (moved.length) {
    Promise.allSettled(moved.map(async (e) => {
      await api.updateEntry(e.id, e, userId);
      if (e.regions.length > 1) await api.saveTripRegions(e.id, e.regions);
    }))
      .then((rs) => console.info(`[여행 기록장] 행정구역 개편 반영: 기록 ${rs.filter((r) => r.status === 'fulfilled').length}/${moved.length}건 새 지역으로 옮김`));
  }
  return out;
}

// 접속 기록은 12시간에 한 번만 남긴다 (매번 열 때마다 서버에 쓰지 않게)
function touchActivityThrottled(userId) {
  const key = `travel-log-touched-${userId}`;
  try {
    const last = Number(localStorage.getItem(key)) || 0;
    if (Date.now() - last < 12 * 3600 * 1000) return;
    localStorage.setItem(key, String(Date.now()));
  } catch { /* 저장소를 못 쓰면 매번 남긴다 */ }
  api.touchActivity();
}

// ---------------------------------------------------------------- 로그인 확인
// 로그인하지 않은 상태(예시 기록)에서는 아무것도 저장하지 않는다.
// 화면은 ensureLoggedIn() 으로 먼저 묻고, 아니면 로그인 화면을 띄운다.
let loginPrompt = null;
export function setLoginPrompt(fn) { loginPrompt = fn; }
export function ensureLoggedIn(reason) {
  return true;                                   // 화면 확인용 임시 가지
  loginPrompt?.(reason);
  return false;
}
function assertCloud() {
  if (state.mode !== 'cloud') throw new Error('로그인한 뒤에 저장할 수 있어요.');
}

// ---------------------------------------------------------------- 기록 변경
/** 사진 하나 올리기: 지도용 512px 썸네일을 같이 만든다 */
async function uploadWithThumb(blob, uid) {
  const thumb = await makeThumbnail(blob).catch(() => null);
  return api.uploadPhoto(blob, uid, thumb);
}

/**
 * draft: 기록 필드 전체 (draft.regions: 여행의 지역 목록, 없으면 draft 의 지역 하나. 지역마다 photo = 지금 사진 주소 또는 null),
 * photoBlob: 새 대표 사진, removePhoto: 대표 사진 빼기, id: 수정할 기록 id,
 * regionPhotoBlobs: Map('scope:regionId' → 새 지역 사진). 빠지거나 바뀐 지역 사진은 저장한 뒤 저장소에서 지운다.
 */
export async function saveEntry(draft, { photoBlob = null, removePhoto = false, id = null, regionPhotoBlobs = null } = {}) {
  const prev = id ? state.entries.find((x) => x.id === id) : null;
  const entry = withRegions({ ...draft, photo: removePhoto ? null : (prev?.photo || null) }, draft.regions);
  const hasRegionPhotos = entry.regions.some((r) => r.photo) || (regionPhotoBlobs && regionPhotoBlobs.size > 0);
  if ((entry.regions.length > 1 || hasRegionPhotos) && !api.tripRegionsReady()) {
    throw new Error('여러 지역 · 지역 사진을 저장하려면 Supabase 에서 supabase/trip_regions.sql 을 먼저 실행해야 해요.');
  }

  assertCloud();
  const uid = state.user.id;
  if (photoBlob) entry.photo = await uploadWithThumb(photoBlob, uid);       // 지도 사진 모드용 512px 썸네일도 함께
  // 지역마다 사진: 새로 고른 것만 올린다
  if (regionPhotoBlobs?.size) {
    entry.regions = await Promise.all(entry.regions.map(async (r) => {
      const blob = regionPhotoBlobs.get(`${r.scope}:${r.regionId}`);
      return blob ? { ...r, photo: await uploadWithThumb(blob, uid) } : r;
    }));
  }
  const row = id ? await api.updateEntry(id, entry, uid) : await api.insertEntry(entry, uid);
  if (prev?.photo && prev.photo !== row.photo) await api.deletePhoto(prev.photo);
  // 지역 목록: 여행 행을 저장한 뒤 한 번에 (DB 함수 save_trip_regions — 반만 저장되는 일이 없다)
  let saved = withRegions(row, entry.regions);
  if (api.tripRegionsReady()) {
    try {
      await api.saveTripRegions(row.id, entry.regions);
    } catch (err) {
      saved = withRegions(row, [regionsOf(row)[0]]);     // 첫 지역은 여행 행에 저장됐다
      replaceOrAdd(saved, id);
      throw new Error(`여행은 저장했지만 지역 목록을 저장하지 못했어요. 다시 저장해 주세요. (${err.message || err})`);
    }
  }
  replaceOrAdd(saved, id);
  // 더는 쓰지 않는 지역 사진 파일 정리 (빠지거나 바뀐 것). 실패해도 기록은 저장됐다.
  const kept = new Set(regionsOf(saved).map((r) => r.photo).filter(Boolean));
  const dropped = regionsOf(prev).map((r) => r.photo).filter((u) => u && !kept.has(u));
  await Promise.all(dropped.map((u) => api.deletePhoto(u)));
  return saved;
}

function replaceOrAdd(saved, id) {
  const list = id ? state.entries.map((x) => (x.id === id ? saved : x)) : [...state.entries, saved];
  store.set({ entries: list });
}

/** 계획 중 → 다녀왔어요 (기존 앱의 '다녀왔어요로 변경') */
export async function markVisited(id) {
  const entry = state.entries.find((x) => x.id === id);
  if (!entry) return null;
  const { id: _omit, photo: _p, ...draft } = entry;
  return saveEntry({ ...draft, status: 'visited' }, { id });
}

/** CSV 가져오기: 200건씩 나눠 저장한다. 여러 지역 여행은 저장한 뒤 지역 목록을 한 번에 넣는다 */
export async function importEntries(list) {
  assertCloud();
  if (list.some((e) => e.regions?.length > 1) && !api.tripRegionsReady()) {
    throw new Error('여러 지역 여행을 가져오려면 Supabase 에서 supabase/trip_regions.sql 을 먼저 실행해야 해요.');
  }
  const added = [];
  for (let i = 0; i < list.length; i += 200) {
    const chunk = list.slice(i, i + 200);
    const rows = await api.insertEntries(chunk, state.user.id);      // 넣은 순서대로 돌아온다
    for (let k = 0; k < rows.length; k += 1) {
      const regions = chunk[k]?.regions;
      if (regions?.length > 1) await api.saveTripRegions(rows[k].id, regions);
      added.push(regions?.length > 1 ? withRegions(rows[k], regions) : rows[k]);
    }
  }
  store.set({ entries: [...state.entries, ...added] });
  return added.length;
}

export async function removeEntry(id) {
  assertCloud();
  const target = state.entries.find((x) => x.id === id);
  await api.deleteEntry(id);
  if (target?.photo) await api.deletePhoto(target.photo);
  // 지역마다 넣은 사진도 함께 (지역 행은 여행과 함께 DB 에서 지워진다)
  await Promise.all(regionsOf(target).map((r) => r.photo).filter(Boolean).map((u) => api.deletePhoto(u)));
  store.set({ entries: state.entries.filter((x) => x.id !== id) });
}

// ---------------------------------------------------------------- 거주 국가
/** 거주 국가를 바꾼다. 이 기기에는 바로, 로그인했으면 계정에도 남긴다 (실패해도 이 기기 값은 유지). */
export async function setHomeCountry(iso) {
  if (!isValidHome(iso)) return;
  writeHome(iso);
  store.set({ home: iso });
  if (state.mode === 'cloud') {
    try { await api.saveHomeCountry(iso); } catch (err) { console.warn('거주 국가를 계정에 남기지 못했어요(이 기기에는 저장됨)', err); }
  }
}

// ---------------------------------------------------------------- 비행 기록 변경
export async function saveFlight(draft, id = null) {
  assertCloud();
  const saved = id ? await api.updateFlight(id, draft, state.user.id) : await api.insertFlight(draft, state.user.id);
  store.set({ flights: id ? state.flights.map((x) => (x.id === id ? saved : x)) : [...state.flights, saved] });
  return saved;
}

/** 비행 CSV 가져오기: 200건씩 나눠 저장한다 */
export async function importFlights(list) {
  assertCloud();
  const added = [];
  for (let i = 0; i < list.length; i += 200) added.push(...await api.insertFlights(list.slice(i, i + 200), state.user.id));
  store.set({ flights: [...state.flights, ...added] });
  return added.length;
}

export async function removeFlight(id) {
  assertCloud();
  await api.deleteFlight(id);
  store.set({ flights: state.flights.filter((x) => x.id !== id) });
}

// ---------------------------------------------------------------- 다른 이동수단 기록 변경
export async function saveJourney(journey, id = null) {
  assertCloud();
  const saved = id ? await api.updateJourney(id, journey, state.user.id) : await api.insertJourney(journey, state.user.id);
  store.set({ journeys: id ? state.journeys.map((x) => (x.id === id ? saved : x)) : [...state.journeys, saved] });
  return saved;
}

export async function removeJourney(id) {
  assertCloud();
  await api.deleteJourney(id);
  store.set({ journeys: state.journeys.filter((x) => x.id !== id) });
}

// ---------------------------------------------------------------- selector
const byDateDesc = (a, b) => (b.startDate || '').localeCompare(a.startDate || '');

/** 그 범위(국내/해외)의 지역들: [{ e, r }] — 여행마다 들른 지역을 하나씩 (한 여행에 같은 지역은 한 번뿐) */
const stopsIn = (entries, scope) => entries.flatMap((e) => regionsOf(e).filter((r) => r.scope === scope).map((r) => ({ e, r })));

/** 지역별 상태 개수: Map(regionId → { visited, planned, wishlist }). 여러 지역 여행은 지역마다 센다 */
export function regionCounts(entries, scope) {
  const map = new Map();
  for (const { e, r } of stopsIn(entries, scope)) {
    const c = map.get(r.regionId) || { visited: 0, planned: 0, wishlist: 0 };
    c[e.status] = (c[e.status] || 0) + 1;
    map.set(r.regionId, c);
  }
  return map;
}

/** 진행률: 국내는 시/군/구, 해외는 나라 단위 (중복 없이) */
export function progress(entries, scope, maps) {
  const stops = stopsIn(entries.filter((e) => e.status === 'visited'), scope);
  const done = scope === 'world'
    ? new Set(stops.map(({ r }) => maps.countryOf(r.regionId) || r.regionName)).size
    : new Set(stops.map(({ r }) => r.regionId)).size;
  return { done, total: maps.totals[scope] };
}

/** 그 지역을 지난 여행들 (최신순) */
export function entriesForRegion(entries, scope, regionId) {
  return entries.filter((e) => hasRegion(e, scope, regionId)).sort(byDateDesc);
}

/** 이전에 쓴 동행 이름 (자주 쓴 순) — 입력 칩 추천용 */
export function knownCompanions(entries) {
  const counts = new Map();
  entries.forEach((e) => companionsOf(e).forEach((n) => counts.set(n, (counts.get(n) || 0) + 1)));
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

/** 연표용: 다녀온 + 계획 중 기록을 연도별로 (최신 연도부터) */
export function timelineGroups(entries, query = '', labelOf = () => '') {
  const q = query.trim().toLowerCase();
  const list = entries
    .filter((e) => e.status !== 'wishlist' && e.startDate)
    .filter((e) => !q || `${regionsOf(e).map((r) => r.regionName).join(' ')} ${labelOf(e)} ${e.companion} ${e.place}`.toLowerCase().includes(q))
    .sort(byDateDesc);
  const groups = new Map();
  for (const e of list) {
    const y = e.startDate.slice(0, 4);
    if (!groups.has(y)) groups.set(y, []);
    groups.get(y).push(e);
  }
  return [...groups.entries()].map(([year, items]) => ({ year, items }));
}

/**
 * 거주 국가 기준 국내/해외 가르기. home = homeInfo(...)
 *   KR: 국내 = 국내 지도 지역 (지금까지와 같다)   그 밖: 국내 = 세계 지도에서 그 나라 지역
 *   isDomesticStop(r): 지역 하나가 국내인가 · isDomestic(e): 여행이 국내인가 — 여행은 첫 지역으로 가른다(국내 · 해외를 섞은 여행)
 *   countryOf(r): 지역이 가리키는 나라 이름 (국내 지도 지역은 '대한민국')
 */
export function homeSplit(maps, home) {
  const countryOf = (r) => (r.scope === 'domestic' ? '대한민국' : maps.countryOf(r.regionId) || r.regionName);
  const isDomesticStop = home.kr ? (r) => r.scope === 'domestic' : (r) => r.scope === 'world' && countryOf(r) === home.name;
  return { isDomesticStop, isDomestic: (e) => isDomesticStop(regionsOf(e)[0]), countryOf };
}

/** 결산 화면의 모든 숫자. 합계는 항목에서만 계산한다. homeIso: 거주 국가 (기본: 지금 설정) */
export function computeStats(entries, maps, homeIso = state.home) {
  const home = homeInfo(homeIso, maps);
  const split = homeSplit(maps, home);
  const visited = entries.filter((e) => e.status === 'visited');
  const domestic = visited.filter(split.isDomestic);
  const world = visited.filter((e) => !split.isDomestic(e));

  const costs = Object.fromEntries(COST_KEYS.map((k) => [k, 0]));
  visited.forEach((e) => COST_KEYS.forEach((k) => { costs[k] += Number(e.costs?.[k]) || 0; }));
  const totalCost = COST_KEYS.reduce((s, k) => s + costs[k], 0);
  const costedTrips = visited.filter((e) => costTotal(e) > 0).length;

  const companionCounts = new Map();
  visited.forEach((e) => companionsOf(e).forEach((n) => companionCounts.set(n, (companionCounts.get(n) || 0) + 1)));
  const companions = [...companionCounts.entries()].sort((a, b) => b[1] - a[1]);

  // 지역별 방문 수: 여러 지역 여행은 지역마다 한 번씩
  const regionVisits = new Map();
  visited.forEach((e) => regionsOf(e).forEach((r) => {
    const key = `${r.scope}:${r.regionId}`;
    const cur = regionVisits.get(key) || { scope: r.scope, regionId: r.regionId, regionName: r.regionName, count: 0, last: '' };
    cur.count += 1;
    if ((e.startDate || '') > cur.last) cur.last = e.startDate;
    regionVisits.set(key, cur);
  }));
  // 국내로 들른 지역 (여행이 해외여도, 섞인 여행의 국내 지역은 여기에) — 중복 없이
  const allStops = visited.flatMap((e) => regionsOf(e).map((r) => ({ e, r })));
  const domesticStops = allStops.filter(({ r }) => split.isDomesticStop(r));
  const topRegions = [...regionVisits.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));

  const years = new Map();
  visited.forEach((e) => { if (e.startDate) { const y = e.startDate.slice(0, 4); years.set(y, (years.get(y) || 0) + 1); } });
  const thisYear = todayIso().slice(0, 4);
  const yearList = [];
  if (years.size) {
    const first = Math.min(...[...years.keys()].map(Number));
    for (let y = first; y <= Number(thisYear); y += 1) yearList.push({ year: String(y), count: years.get(String(y)) || 0 });
  }

  // 시·도별 진행률 (국내)
  const provinceDone = new Map();
  new Set(domesticStops.filter(({ r }) => r.scope === 'domestic').map(({ r }) => r.regionId)).forEach((id) => {
    const p = maps.provinceOf(id);
    if (!p) return;
    provinceDone.set(p, (provinceDone.get(p) || 0) + 1);
  });
  const provinceTotals = new Map();
  maps.kr.forEach((r) => { const p = r.prov; provinceTotals.set(p, (provinceTotals.get(p) || 0) + 1); });

  // 국내 · 해외 비교 (비용을 하나도 안 적은 여행은 평균에서 뺀다 — 기존 앱과 같은 기준)
  const scopeStats = (list) => {
    const costed = list.filter((e) => costTotal(e) > 0);
    const spent = costed.reduce((s, e) => s + costTotal(e), 0);
    const costedDays = costed.reduce((s, e) => s + daysOf(e), 0);
    return {
      trips: list.length,
      days: list.reduce((s, e) => s + daysOf(e), 0),
      spent, costed: costed.length,
      perTrip: costed.length ? spent / costed.length : 0,
      perDay: costedDays ? spent / costedDays : 0,
    };
  };
  // 많이 간 나라: 여행마다 그 여행에서 들른 해외 나라를 한 번씩 (한 여행에 같은 나라 여러 지역이어도 1)
  const countryCounts = new Map();
  visited.forEach((e) => {
    new Set(regionsOf(e).filter((r) => !split.isDomesticStop(r)).map(split.countryOf))
      .forEach((c) => countryCounts.set(c, (countryCounts.get(c) || 0) + 1));
  });
  const countries = [...countryCounts.entries()].sort((a, b) => b[1] - a[1]);
  const recent = [...visited].sort(byDateDesc)[0] || null;

  // 한국 거주면 지도 기준 진행률 그대로. 아니면 국내 = 그 나라 지역 수, 해외 = 거주국을 뺀 나라 수
  const homeRegions = home.kr ? 0 : maps.world.filter((r) => maps.countryOf(r.id) === home.name).length;
  const domesticProgress = home.kr ? progress(entries, 'domestic', maps)
    : { done: new Set(domesticStops.map(({ r }) => r.regionId)).size, total: Math.max(homeRegions, 1) };
  const worldProgress = home.kr ? progress(entries, 'world', maps)
    : { done: countryCounts.size, total: maps.totals.world - 1 };

  return {
    tripCount: visited.length,
    domesticTrips: domestic.length,
    worldTrips: world.length,
    totalDays: visited.reduce((s, e) => s + daysOf(e), 0),
    costs, totalCost, costedTrips,
    avgCost: costedTrips ? totalCost / costedTrips : 0,
    companions,
    topRegions,
    yearList, thisYear,
    domesticProgress, worldProgress,
    byScope: { domestic: scopeStats(domestic), world: scopeStats(world) },
    countries, recent,
    home,
    provinces: !home.kr ? [] : [...provinceTotals.entries()].map(([code, total]) => ({ code, total, done: provinceDone.get(code) || 0 })),
    wishlist: entries.filter((e) => e.status === 'wishlist'),
    planned: entries.filter((e) => e.status === 'planned' && e.startDate >= todayIso()).sort((a, b) => a.startDate.localeCompare(b.startDate)),
  };
}

// ---------------------------------------------------------------- 비행 selector
/** 비행시간(분). 적지 않았으면 거리로 추정하고 estimated = true ('약' 표시) */
export function flightDuration(flight) {
  if (flight.durationMin) return { min: flight.durationMin, estimated: false };
  return { min: estimateMin(flight.distanceKm || 0), estimated: true };
}

/** 비행 연표용: 연도별로 (최신 연도부터), 연도마다 횟수 · 총거리 */
export function flightGroups(flights) {
  const groups = new Map();
  [...flights].sort((a, b) => (b.date || '').localeCompare(a.date || '')).forEach((f) => {
    const y = (f.date || '').slice(0, 4);
    if (!groups.has(y)) groups.set(y, []);
    groups.get(y).push(f);
  });
  return [...groups.entries()].map(([year, items]) => ({ year, items, count: items.length, km: items.reduce((s, f) => s + (f.distanceKm || 0), 0) }));
}

/**
 * 여행 기록에 딸린 비행 (기록 수정 폼에 채운다). 비행 행에는 기록 id 가 없어 날짜로 찾는다:
 *   가는 편 = 떠난 날의 비행, 돌아오는 편 = 돌아온 날 반대 방향 비행.
 */
export function linkedFlights(entry, flights) {
  if (!entry || entry.status === 'wishlist' || !entry.startDate) return null;
  const out = flights.find((f) => f.date === entry.startDate);
  if (!out) return null;
  const end = entry.endDate || entry.startDate;
  const back = flights.find((f) => f !== out && f.date === end && f.dep === out.arr && f.arr === out.dep) || null;
  return { out, back };
}

/** 편명 정리: 'ke 703' → 'KE703' */
export const normalizeFlightNo = (no) => String(no || '').replace(/\s+/g, '').toUpperCase();

/**
 * 편명 → 내가 전에 탄 같은 편명의 노선 (가장 최근). 외부 API 없이 내 기록으로만 채운다.
 * exceptId: 지금 고치고 있는 비행은 빼고. 없으면 null → { dep, arr, airline, date }
 */
export function routeForFlightNo(flights, flightNo, exceptId = null) {
  const no = normalizeFlightNo(flightNo);
  if (!/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(no)) return null;
  const hit = (flights || [])
    .filter((f) => f.id !== exceptId && normalizeFlightNo(f.flightNo) === no && f.dep && f.arr)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  return hit ? { dep: hit.dep, arr: hit.arr, airline: hit.airline || '', date: hit.date } : null;
}

/** 그 나라에 다녀온 기록이 지도에 있는가 (해외 지도, 나라 단위) */
export function countryVisited(entries, country, maps) {
  return entries.some((e) => e.status === 'visited'
    && regionsOf(e).some((r) => r.scope === 'world' && (maps.countryOf(r.regionId) || r.regionName) === country));
}

/**
 * 비행 통계 화면의 모든 숫자. data(공항 · 항공사 목록)가 아직 없으면 나라는 비워 둔다.
 * 비행시간은 적은 값, 없으면 거리 추정값을 더한다 (estimatedCount = 추정으로 더한 횟수).
 */
export function flightStats(flights, data = null) {
  const airports = new Set();
  const airlines = new Map();          // code → { code, count, km }
  const countries = new Map();         // ISO → 그 나라 공항을 지난 횟수
  let totalKm = 0; let totalMin = 0; let estimatedCount = 0;
  const depCounts = new Map();
  for (const f of flights) {
    const dur = flightDuration(f);
    totalKm += f.distanceKm || 0;
    totalMin += dur.min;
    if (dur.estimated) estimatedCount += 1;
    depCounts.set(f.dep, (depCounts.get(f.dep) || 0) + 1);
    [f.dep, f.arr].forEach((code) => {
      airports.add(code);
      const iso = data?.airport(code)?.country;
      if (iso) countries.set(iso, (countries.get(iso) || 0) + 1);
    });
    if (f.airline) {
      const a = airlines.get(f.airline) || { code: f.airline, count: 0, km: 0 };
      a.count += 1; a.km += f.distanceKm || 0;
      airlines.set(f.airline, a);
    }
  }
  return {
    count: flights.length, totalKm, totalMin, estimatedCount,
    airportCount: airports.size,
    airlines: [...airlines.values()].sort((a, b) => b.count - a.count || b.km - a.km),
    countries: [...countries.entries()].sort((a, b) => b[1] - a[1]).map(([iso, visits]) => ({ iso, visits })),
    topDeparture: [...depCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
  };
}
