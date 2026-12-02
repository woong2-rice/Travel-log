// 업적 화면(#achievements). 질문: "무엇을 이뤘고, 다음은 무엇이 가까운가?"
// 달성 · 미달성을 모두 보여주고 상태(전체/달성/미달성)와 분류(전체/해외/국내)로 거르고, 분류별 또는 달성 임박순으로 늘어놓는다.
// 기록 탭에서 연표와 나란히 고른다(맨 위 스위치). 판정은 achievements.js, 여기는 그리기만 한다.
// 메달(.medal): 단계가 오를수록 칠하는 색(--visit-N)이 짙어지는 원판. 달성한 단계의 날짜를 카드에 적는다.
// 거주 국가가 대한민국이 아니면 국내(한국 지도) 업적은 판정기에서 빠지고, 분류 필터도 숨긴다.
import { h, icon } from '../lib/dom.js';
import { SegmentedToggle, RecordsSwitch } from '../components/controls.js';
import { store } from '../data/store.js';
import { loadAchievements, TIER_KO, unlockDate, onUnlockDates } from '../data/achievementSync.js';
import { fmtUnlocked, nearFirst, NUMERIC_UNITS } from '../data/achievements.js';
import { fmtInt, fmtDuration } from '../lib/format.js';

const FAMILY = {
  country_count: '나라 수', continent: '대륙', region_group: '지역 묶음', geography: '지리',
  kr_province: '전국', kr_city: '도시 완주', kr_fun: '이름과 섬',
  flight_count: '비행 횟수', flight_distance: '비행 거리', flight_time: '비행 시간', airports: '공항', airlines: '항공사',
  flight_routes: '노선과 하루', challenge: '챌린지',
  travel_time: '시간과 계절', trip_shape: '여행 모양', people: '함께한 사람', records: '기록 습관',
};

/**
 * 메달 모양: 분류마다 다르다 (색은 단계 = --visit-N, 모양은 분류)
 *   해외 = 원형 메달(리본) · 국내 = 육각 배지 · 비행 = 방패 · 시간과 계절 = 로제트 · 여행 모양 · 사람 · 기록 = 우표
 */
const SHAPE = {
  country_count: 'round', continent: 'round', region_group: 'round', geography: 'round',
  kr_province: 'hex', kr_city: 'hex', kr_fun: 'hex',
  flight_count: 'shield', flight_distance: 'shield', flight_time: 'shield', airports: 'shield', airlines: 'shield', flight_routes: 'shield', challenge: 'shield',
  travel_time: 'rosette', trip_shape: 'stamp', people: 'stamp', records: 'stamp',
};
const STATUS = [{ value: 'all', label: '전체' }, { value: 'done', label: '달성' }, { value: 'todo', label: '미달성' }];
const CATEGORY = [
  { value: 'all', label: '전체' }, { value: 'world', label: '해외' }, { value: 'domestic', label: '국내' }, { value: 'flight', label: '비행' },
  { value: 'travel', label: '여행' },
];
const ALLIANCE_KO = { SkyTeam: '스카이팀', 'Star Alliance': '스타얼라이언스', oneworld: '원월드' };

// 단위의 종류: 거리(km) · 시간(분) · 그 밖은 뒤에 붙는 말
const KM_UNITS = new Set(['flight_km', 'long_flight_max', 'flight_km_year_max']);
const MIN_UNITS = new Set(['flight_min', 'flight_min_month_max']);
const SUFFIX = {
  flight: '회', alliance: '개', month: '개월', season_year: '계절', streak_years: '년', trips_in_year: '번', trip_days_max: '일',
  day_trips: '번', weekend_trips: '번', new_year_trips: '번', trip_regions_max: '곳', trip_countries_max: '개국', mixed_trips: '번',
  region_repeat_max: '번', companions_distinct: '명', companion_max: '번', solo_trips: '번', costed_trips: '번', photo_trips: '번',
  wishlist_count: '곳', same_day_flights_max: '번', route_repeat_max: '번', day_return_flights: '번',
};

/** 업적 단위별 수의 표기: 곳 · 회 · 년 · 명 · km · 시간 … */
function amount(unit, n) {
  const v = Math.max(0, Math.round(n));
  if (KM_UNITS.has(unit)) return `${fmtInt(v)}km`;
  if (MIN_UNITS.has(unit)) return fmtDuration(v);
  return `${fmtInt(v)}${SUFFIX[unit] || '곳'}`;
}
/** 진행 숫자 'n / m' — 시간은 시간 단위로 줄여 보인다 */
function ratioText(unit, progress, goal) {
  if (MIN_UNITS.has(unit)) return `${fmtInt(Math.floor(progress / 60))}시간 / ${fmtDuration(goal)}`;     // 목표는 75시간 50분처럼 정확히
  if (KM_UNITS.has(unit)) return `${fmtInt(progress)} / ${fmtInt(goal)}km`;
  return `${fmtInt(progress)} / ${fmtInt(goal)}`;
}
const SORT = [{ value: 'family', label: '분류별' }, { value: 'near', label: '달성 임박순' }];
const tierName = (tier) => TIER_KO[tier] || '달성';

/** 결과 요약: 업적 수와 메달(단계) 수 (판정한 업적만 — 거주 국가에 따라 국내 업적이 빠질 수 있다) */
function summarize(defs, results) {
  const ids = new Set(results.map((r) => r.id));
  const live = defs.achievements.filter((a) => ids.has(a.id));
  return {
    total: results.length,
    done: results.filter((r) => r.tier).length,
    medals: results.reduce((n, r) => n + r.tiers.length, 0),
    medalTotal: live.reduce((n, a) => n + (a.tiers ? a.tiers.filter((t) => t.reachable !== false).length : 1), 0),
  };
}

export function AchievementsView({ maps }) {
  const filter = { status: 'all', category: 'all', sort: 'family' };
  const opened = new Set();             // '목록 보기'를 펼쳐 둔 업적 (다시 그려도 유지)
  let data = null;

  const sub = h('p', { class: 'view__sub' }, '업적을 불러오는 중…');
  const summary = h('div', { class: 'ach-sum' });
  const list = h('div', { class: 'ach-list' });
  const shown = h('p', { class: 'ach-filters__count', 'aria-live': 'polite' });
  const categoryToggle = SegmentedToggle({ label: '분류', options: CATEGORY, value: filter.category, onChange: (v) => { filter.category = v; render(); } });
  const filters = h('div', { class: 'ach-filters' },
    SegmentedToggle({ label: '달성 상태', options: STATUS, value: filter.status, onChange: (v) => { filter.status = v; render(); } }),
    categoryToggle,
    SegmentedToggle({ label: '정렬', options: SORT, value: filter.sort, className: 'ach-sort', onChange: (v) => { filter.sort = v; render(); } }),
    shown);
  const el = h('section', { class: 'view view--achievements', id: 'view-achievements', 'aria-labelledby': 'ach-h', hidden: true },
    h('header', { class: 'view__head' },
      h('h1', { class: 'view__title', id: 'ach-h' }, '기록'),
      RecordsSwitch('achievements'),
      sub),
    summary, filters, list);

  /** 체크리스트 항목의 이름. 배열은 '그중 한 곳' */
  function itemLabel(unit, key) {
    if (Array.isArray(key)) {
      const names = key.map((k) => itemLabel(unit, k));
      return names.length <= 2 ? names.join(' 또는 ') : `${names[0]} 등 ${names.length}곳 중 한 곳`;
    }
    if (unit === 'region') return maps.label('domestic', key, key).full;
    if (unit === 'airline') { const a = data.airlineBy.get(key); return a ? `${a.name_ko || a.name_en} ${key}` : key; }
    if (unit === 'alliance') return ALLIANCE_KO[key] || key;
    if (unit === 'continent') return data.groups.continents[key]?.name || key;
    if (unit === 'municipality') return key.replace(/^\S+ /, '');
    if (unit === 'month') return `${key}월`;
    return key;
  }

  const itemWord = (unit) => (unit === 'alliance' ? '개' : unit === 'month' ? '개월' : '곳');

  function checklist(def) {
    const box = h('div', { class: 'ach__items' });
    const flightUnit = def.category === 'flight';
    const fill = () => {
      const { label, items } = data.evaluate.items(store.get().entries, def.id);
      const done = items.filter((i) => i.done).length;
      const empty = flightUnit ? '아직 기록한 곳이 없어요' : '아직 다녀온 곳이 없어요';
      box.replaceChildren(
        h('p', { class: 'ach__items-head' }, label ? `'${label}' 기준 · ` : '', items.length ? `${items.length}${itemWord(def.rule.unit)} 중 ${done}${itemWord(def.rule.unit)}` : empty),
        h('ul', { class: 'ach__chips' }, items.map((i) => h('li', { class: i.done ? 'is-on' : null },
          itemLabel(def.rule.unit, i.key), h('span', { class: 'sr-only' }, i.done ? ' 다녀옴' : ' 아직')))));
    };
    const details = h('details', { class: 'ach__more', open: opened.has(def.id) },
      h('summary', {}, def.rule.unit === 'country' && !(def.rule.list || def.rule.group || def.rule.any_of) ? '다녀온 나라 보기'
        : def.rule.unit === 'airline' && !def.rule.alliance ? '타 본 항공사 보기'
          : def.rule.unit === 'airport' ? '다녀간 공항 보기' : '목록 보기'), box);
    details.addEventListener('toggle', () => {
      if (details.open) { opened.add(def.id); fill(); } else opened.delete(def.id);
    });
    if (details.open) fill();
    return details;
  }

  function card(def, r) {
    const done = Boolean(r.tier);
    const rank = r.tiers.length;
    const max = def.tiers ? def.tiers.length : 1;
    const level = done ? Math.round(3 + (7 * rank) / max) : 0;          // --visit-4 … --visit-10
    const goal = r.next ?? r.total;
    const nextTier = def.tiers && r.next ? def.tiers[rank].tier : null;
    const unit = def.rule.unit;
    const status = !done && !nextTier ? `${amount(unit, goal - r.progress)} 남음`
      : nextTier ? `${done ? `${tierName(r.tier)} · ` : ''}다음 ${tierName(nextTier)}까지 ${amount(unit, r.next - r.progress)}`
        : def.tiers ? `${tierName(r.tier)} · 끝까지 달성` : '달성';

    return h('article', { class: `ach${done ? ' is-done' : ''}` },
      // 메달: 달성 = 단계 색 원판 + 리본(끝까지 달성하면 바깥 고리 하나 더), 미달성 = 다음 단계 글자만 흐린 윤곽 원판
      h('span', {
        class: `medal medal--${SHAPE[def.family] || 'round'}${done ? ' is-done' : ''}${level >= 8 ? ' medal--deep' : ''}${done && r.next == null ? ' medal--top' : ''}`,
        'aria-hidden': 'true',
        style: done ? `--medal: var(--visit-${level})` : null,
      }, h('span', { class: 'medal__face' },
        def.tiers ? tierName(done ? r.tier : nextTier || r.tier || '').slice(0, 1) : done ? icon('check', 'medal__icon') : null)),
      h('div', { class: 'ach__body' },
        h('h3', { class: 'ach__name' }, def.name),
        h('p', { class: 'ach__desc' }, def.description),
        h('div', { class: 'ach__meter', role: 'img', 'aria-label': `${amount(unit, goal)} 중 ${amount(unit, r.progress)}` },
          h('span', { class: 'ach__bar' }, h('span', { style: { width: `${Math.min(100, (r.progress / goal) * 100)}%` } })),
          h('span', { class: 'num ach__num' }, ratioText(unit, r.progress, goal))),
        h('p', { class: 'ach__status' }, status,
          done && fmtUnlocked(unlockDate(def.id, r.tier)) ? h('span', { class: 'ach__date num' }, fmtUnlocked(unlockDate(def.id, r.tier))) : null),
        def.tiers ? h('ol', { class: 'ach__tiers', 'aria-label': '단계' }, def.tiers.map((t, i) => h('li', { class: i < rank ? 'is-on' : null },
          tierName(t.tier), ' ', h('span', { class: 'num' }, MIN_UNITS.has(unit) ? `${fmtInt(t.at / 60)}h` : fmtInt(t.at)),
          h('span', { class: 'sr-only' }, i < rank ? ' 달성' : ' 미달성')))) : null,
        NUMERIC_UNITS.has(unit) ? null : checklist(def)));     // 거리 · 시간 · 횟수는 목록이 없다
  }

  function render() {
    if (!data) return;
    const state = store.get();
    const home = data.home();
    // 한국 거주가 아니면 국내(한국 지도) 업적이 없으니 분류 필터에서 '국내'만 감춘다
    const domesticBtn = categoryToggle.querySelectorAll('.segmented__opt')[2];
    domesticBtn.hidden = !home.kr;
    if (!home.kr && filter.category === 'domestic') { filter.category = 'all'; categoryToggle.set('all'); }
    const results = data.evaluate(state.entries);
    const s = summarize(data.defs, results);
    sub.textContent = [
      state.mode === 'cloud' ? '다녀온 기록으로 자동으로 채워져요.' : '로그인 전이라 예시 기록 기준으로 보여요.',
      home.kr ? '' : `거주 국가가 ${home.name}(으)로 되어 있어 한국 시·군·구 업적은 빼고 보여요.`,
    ].filter(Boolean).join(' ');
    summary.replaceChildren(
      h('p', { class: 'ach-sum__main' }, h('span', { class: 'num' }, s.done), h('span', { class: 'ach-sum__of' }, ` / ${s.total}`), h('span', { class: 'ach-sum__unit' }, '업적 달성')),
      h('span', { class: 'ach__bar ach-sum__bar', role: 'img', 'aria-label': `업적 ${s.total}개 중 ${s.done}개 달성` }, h('span', { style: { width: `${(s.done / s.total) * 100}%` } })),
      h('p', { class: 'ach-sum__cap' }, '단계까지 세면 메달 ', h('span', { class: 'num' }, s.medals), ` / ${s.medalTotal}개`));

    const rows = results.map((r) => ({ r, def: data.byId.get(r.id) }))
      .filter(({ r, def }) => (filter.status === 'all' || (filter.status === 'done') === Boolean(r.tier))
        && (filter.category === 'all' || def.category === filter.category));
    shown.textContent = `${rows.length}개`;
    if (!rows.length) {
      list.replaceChildren(h('p', { class: 'empty-line' }, filter.status === 'done'
        ? (filter.category === 'flight' ? '아직 달성한 비행 업적이 없어요. 비행 탭에서 탄 비행을 남겨 보세요.' : '아직 달성한 업적이 없어요. 지도에서 다녀온 곳을 칠해 보세요.')
        : '조건에 맞는 업적이 없어요.'));
      return;
    }
    if (filter.sort === 'near') {         // 분류를 풀고 한 줄로
      rows.sort((a, b) => nearFirst(a.r, b.r));
      list.replaceChildren(h('section', { class: 'ach-group' },
        h('header', { class: 'ach-group__head' },
          h('h2', { class: 'ach-group__title' }, '달성 임박순'),
          h('p', { class: 'ach-group__count' }, '다음 목표에 가까운 것부터')),
        h('div', { class: 'ach-grid' }, rows.map(({ def, r }) => card(def, r)))));
      return;
    }
    const groups = new Map();
    rows.forEach((row) => { if (!groups.has(row.def.family)) groups.set(row.def.family, []); groups.get(row.def.family).push(row); });
    list.replaceChildren(...[...groups].map(([family, items]) => h('section', { class: 'ach-group' },
      h('header', { class: 'ach-group__head' },
        h('h2', { class: 'ach-group__title' }, FAMILY[family] || family),
        h('p', { class: 'ach-group__count' }, h('span', { class: 'num' }, items.filter((x) => x.r.tier).length), ` / ${items.length}`)),
      h('div', { class: 'ach-grid' }, items.map(({ def, r }) => card(def, r))))));
  }

  loadAchievements(maps).then((d) => { data = d; store.subscribe(render); onUnlockDates(render); render(); })
    .catch(() => { sub.textContent = '업적을 불러오지 못했어요. 잠시 후 다시 열어 주세요.'; });
  return { el };
}
