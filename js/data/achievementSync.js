// 업적 연결부: 기록이 바뀔 때마다 판정해서 새로 달성한 것을 user_achievements 에 남기고 토스트로 알린다.
// store 를 구독만 하므로 저장 경로(직접 입력 · '다녀왔어요' 변경 · CSV 가져오기)를 따로 고칠 필요가 없다.
// 판정 자체는 achievements.js 의 순수 함수가 한다. 달성 시각(unlocked_at)은 업적 화면이 unlockDate 로 읽는다.

import * as api from './api.js';
import { store } from './store.js';
import { createEvaluator, unlockedPairs } from './achievements.js';
import { homeInfo } from './home.js';

const BASE = new URL('../../data/', import.meta.url);
export const TIER_KO = { bronze: '동', silver: '은', gold: '금', platinum: '플래티넘', diamond: '다이아', master: '마스터', legend: '레전드' };
// 저장 완료 토스트(2.6초)가 지나간 뒤에 띄운다 — 토스트는 한 번에 하나만 보인다
const AFTER_SAVE_TOAST = 2900;

async function getJson(file) {
  const res = await fetch(new URL(file, BASE));
  if (!res.ok) throw new Error(`${file} 을(를) 불러오지 못했어요 (${res.status})`);
  return res.json();
}

const keyOf = (p) => `${p.id}|${p.tier}`;

// ---- 달성 시각: 서버의 unlocked_at (로그인한 동안만). 업적 화면이 구독해 'YYYY.MM.DD 달성'을 보여준다 ----
const unlockedAt = new Map();          // 'id|tier' → ISO 시각
const dateListeners = new Set();
const notifyDates = () => dateListeners.forEach((fn) => fn());
/** 그 업적 단계를 달성한 시각 (모르면 null) */
export const unlockDate = (id, tier) => unlockedAt.get(keyOf({ id, tier })) || null;
export function onUnlockDates(fn) { dateListeners.add(fn); return () => dateListeners.delete(fn); }

let loading = null;
/** 업적 정의 + 판정기. 한 번만 불러온다 (저장 연결부와 업적 화면이 같이 쓴다): { defs, groups, byId, evaluate } */
export function loadAchievements(maps) {
  if (!loading) {
    loading = Promise.all([getJson('achievements.json'), getJson('country_groups.json'), getJson('airlines.json')]).then(([defs, groups, airlines]) => {
      // 판정기는 거주 국가마다 하나 (설정에서 바꾸면 다음 판정부터 그 기준)
      const byHome = new Map();
      const current = () => {
        const home = homeInfo(store.get().home, maps);
        if (!byHome.has(home.iso)) byHome.set(home.iso, createEvaluator({ defs, groups, kr: maps.kr, world: maps.world, home, airlines }));
        return byHome.get(home.iso);
      };
      // 비행 업적은 flights 로 센다 (안 주면 지금 화면의 비행 기록)
      const evaluate = (entries, flights = store.get().flights) => current()(entries, flights);
      evaluate.items = (entries, id, flights = store.get().flights) => current().items(entries, id, flights);
      return {
        defs, groups, airlines, airlineBy: new Map(airlines.map((a) => [a.iata, a])),
        byId: new Map(defs.achievements.map((a) => [a.id, a])), evaluate, home: () => homeInfo(store.get().home, maps),
      };
    });
    loading.catch(() => { loading = null; });
  }
  return loading;
}

/** main.js 가 지도를 불러온 뒤 한 번 부른다. 실패해도 앱은 그대로 동작한다. */
export async function initAchievements({ maps, toast }) {
  let defs; let evaluate; let byId;
  try {
    ({ defs, evaluate, byId } = await loadAchievements(maps));
  } catch (err) {
    console.warn('업적 정의를 불러오지 못했어요 — 업적 없이 계속합니다.', err);
    return;
  }
  const label = (p) => { const name = byId.get(p.id)?.name || p.id; return TIER_KO[p.tier] ? `${name} (${TIER_KO[p.tier]})` : name; };

  /**
   * 콘솔용: 지금 화면의 기록(로그인 전이면 예시 기록)으로 달성한 업적을 표로 찍는다.
   *   travelLogAchievements()      달성한 것만
   *   travelLogAchievements(true)  진행 중인 것까지 전부
   */
  window.travelLogAchievements = (all = false) => {
    const rows = evaluate(store.get().entries, store.get().flights)
      .filter((r) => all || r.tier)
      .map((r) => ({ 업적: byId.get(r.id).name, 단계: r.tier ? (TIER_KO[r.tier] || '달성') : '—', 진행: `${r.progress}/${r.total}`, id: r.id }));
    console.table(rows);
    return rows;
  };

  let userId = null;        // known 이 누구 것인지
  let known = null;         // 서버에 이미 있는 'id|tier' 집합
  let disabled = false;     // 테이블이 없거나 읽지 못하면 이번 로그인 동안은 쉰다
  let lastEntries = null;
  let lastFlights = null;
  let queue = Promise.resolve();

  async function sync(state) {
    const uid = state.user.id;
    let backfill = false;
    if (userId !== uid) { userId = uid; known = null; disabled = false; unlockedAt.clear(); notifyDates(); }
    if (disabled) return;
    if (!known) {
      try {
        const rows = await api.fetchAchievements(uid);
        known = new Set(rows.map(keyOf));
        rows.forEach((r) => { if (r.unlockedAt) unlockedAt.set(keyOf(r), r.unlockedAt); });
        notifyDates();
        backfill = true;     // 로그인 직후: 그동안의 기록으로 이미 달성한 것을 한꺼번에 채운다
      } catch (err) {
        disabled = true;
        console.warn('업적 기록을 불러오지 못했어요. supabase/user_achievements.sql 을 실행했는지 확인하세요.', err);
        return;
      }
    }
    const fresh = unlockedPairs(evaluate(state.entries, state.flights)).filter((p) => !known.has(keyOf(p)));
    if (!fresh.length) return;
    try {
      await api.insertAchievements(fresh, uid);
    } catch (err) {
      console.warn('업적을 저장하지 못했어요. 다음에 기록이 바뀔 때 다시 시도합니다.', err);
      return;
    }
    const now = new Date().toISOString();
    fresh.forEach((p) => { known.add(keyOf(p)); unlockedAt.set(keyOf(p), now); });
    notifyDates();

    // 업적 하나에 단계가 여럿 열렸으면 가장 높은 단계만 말한다 (fresh 는 낮은 단계부터)
    const top = [...new Map(fresh.map((p) => [p.id, p])).values()];
    const text = backfill ? `지금까지의 기록으로 업적 ${top.length}개를 달성했어요`
      : top.length === 1 ? `업적 달성 · ${label(top[0])}`
        : `업적 달성 · ${label(top[0])} 외 ${top.length - 1}개`;
    setTimeout(() => toast.show(text), backfill ? 0 : AFTER_SAVE_TOAST);
  }

  function onChange(state) {
    // 예시 기록, 불러오는 중, 불러오기 실패(화면에 예시 기록이 남아 있다)일 때는 아무것도 남기지 않는다
    if (state.mode !== 'cloud' || !state.user || state.loading || state.error) {
      lastEntries = null;
      // 로그아웃하면 이전 계정의 달성 날짜를 보이지 않는다
      if (state.mode !== 'cloud' && unlockedAt.size) { userId = null; known = null; unlockedAt.clear(); notifyDates(); }
      return;
    }
    if (state.entries === lastEntries && state.flights === lastFlights) return;     // 비행이 바뀌어도 판정
    lastEntries = state.entries;
    lastFlights = state.flights;
    queue = queue.then(() => sync(state)).catch((err) => console.warn('업적 판정 중 오류', err));
  }

  store.subscribe(onChange);
  onChange(store.get());
}
