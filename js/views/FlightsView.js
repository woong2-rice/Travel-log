// 비행 화면. 질문: "나는 어디서 어디로, 얼마나 날았나?"
// 기록: 연도별 머리(횟수 · 총거리) + 티켓 모양 행. 행을 누르면 수정 · 삭제 시트가 열린다.
// 경로: 세계지도 위에 다닌 구간 전부(이착륙하듯 솟는 호) + 구간 목록. 확대 · 이동은 메인 지도와 같다.
// 통계: 총 거리(지구 n바퀴) → 핵심 숫자 2×2 → 방문 국가 국기 줄 → 탄 항공사 모아보기 → 항공사별 비중.
// 거리 · 횟수 · 시간 밑 코멘트는 공식 기준 수치(flightFacts.js)와 비행 업적의 다음 목표 중 하나를 골라 보여준다.
// 다른 이동: 기차 · 버스 · 자동차 · 배 기록(journeys 테이블). 비행 통계와 섞지 않고 이 탭 안에서만 따로 센다.
// 색: 강조 숫자는 --ink, 막대는 칠하기 테마 색(--accent). 새 색은 만들지 않는다.
import { h, s, icon } from '../lib/dom.js';
import { createMapCanvas } from '../components/MapCanvas.js';
import { EmptyArt } from '../components/EmptyArt.js';
import { SegmentedToggle } from '../components/controls.js';
import { store, flightGroups, flightDuration, flightStats, ensureLoggedIn } from '../data/store.js';
import { loadFlightData, flightData, flagEmoji, countryKo, routeSummary, routeArcs, arcPath, EARTH_ROUND } from '../data/flightData.js';
import { fmtDate, fmtInt, fmtKm, fmtDuration, pct } from '../lib/format.js';
import { renderFlightCard, shareOrDownload } from '../lib/flightCard.js';
import { flightComments } from '../data/flightFacts.js';
import { loadAirlineLogos, logoUrl, hasAnyLogo } from '../data/airlineLogos.js';
import { loadAchievements, TIER_KO } from '../data/achievementSync.js';
import { journeyGroups, journeyStats, modeInfo } from '../data/journeys.js';

const TOP_AIRLINES = 5;
const NAME_KEY = 'travel-log-v2-card-name';     // 공유 카드에 넣는 이름 (이 기기에만 저장)
const readName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
const writeName = (v) => { try { localStorage.setItem(NAME_KEY, v); } catch { /* 저장 못 해도 이번 카드에는 들어간다 */ } };

/** 항공사 코드 원형 배지 (목록 행용). 코드가 없으면 비행기 아이콘. */
export function AirlineBadge(code) {
  return h('span', { class: 'initial fl-badge', 'aria-hidden': 'true' }, code || icon('plane'));
}

/**
 * 모아보기 타일의 항공사 표시: data/airline-logos.json 에 출처와 함께 등록된 항공사는 로고(가로로 긴 워드마크라
 * 원래 비율 그대로 한 줄), 아니면 코드 원형 배지. 로고는 식별 목적으로만, 원본 그대로.
 */
function AirlineMark(code, name) {
  const logo = logoUrl(code);
  if (logo) return h('span', { class: 'fl-dex__logo' }, h('img', { src: logo, alt: `${name} 로고`, loading: 'lazy', decoding: 'async' }));
  return AirlineBadge(code);
}
const ALLIANCES = [['SkyTeam', '스카이팀'], ['Star Alliance', '스타얼라이언스'], ['oneworld', '원월드']];

export function FlightsView({ maps, toast, flightSheet, journeySheet }) {
  const summary = h('p', { class: 'view__sub' });
  const list = h('div', { class: 'tl fl-list' });
  const stats = h('div', { class: 'fl-stats', hidden: true });
  const routesPane = h('div', { class: 'fl-routes', hidden: true });
  const otherPane = h('div', { class: 'jr-pane', hidden: true });
  let pane = 'log';                 // 'log' 기록 | 'routes' 경로 지도 | 'stats' 통계 | 'other' 다른 이동
  let showAllAirlines = false;
  let airlineFilter = null;         // 통계에서 항공사를 누르면 기록 탭에 그 항공사 비행만 (코드)
  const filterBar = h('div', { class: 'fl-filter', role: 'status', hidden: true });
  // 코멘트: 통계 탭을 열 때마다 새로 고른다 (같은 화면에서 다시 그릴 때는 그대로)
  const picked = new Map();
  const pick = (key, list) => {
    if (!list.length) return '';
    if (!picked.has(key)) picked.set(key, Math.floor(Math.random() * 1e6));
    return list[picked.get(key) % list.length];
  };
  let ach = null;            // 업적 정의 (다음 목표 문구용) — 불러오면 다시 그린다
  loadAchievements(maps).then((d) => { ach = d; if (pane === 'stats') renderStats(store.get()); }).catch(() => {});
  loadAirlineLogos().then((l) => { if (Object.keys(l).length) render(store.get()); });
  const tabs = SegmentedToggle({
    label: '비행 보기', value: pane, className: 'segmented--fill fl-tabs',
    options: [{ value: 'log', label: '기록' }, { value: 'routes', label: '경로' }, { value: 'stats', label: '통계' }, { value: 'other', label: '다른 이동' }],
    onChange: (v) => setPane(v),
  });
  function setPane(v) {
    pane = v; tabs.set(v);
    list.hidden = v !== 'log'; routesPane.hidden = v !== 'routes'; stats.hidden = v !== 'stats'; otherPane.hidden = v !== 'other';
    addLabel.textContent = v === 'other' ? '이동 추가' : '비행 추가';
    filterBar.hidden = v !== 'log' || !airlineFilter;
    if (v === 'routes') renderRoutes(store.get());
    if (v === 'stats') { picked.clear(); renderStats(store.get()); }
  }
  /** 항공사 하나만 보기 (null 이면 전체). 통계의 항공사 줄 · 모아보기 타일에서 부른다 */
  function showAirline(code) {
    airlineFilter = code;
    setPane('log');
    render(store.get());
    if (code) { el.scrollIntoView({ block: 'start' }); filterBar.querySelector('button')?.focus({ preventScroll: true }); }
  }
  const addLabel = h('span', {}, '비행 추가');
  const addBtn = h('button', { type: 'button', class: 'btn btn--primary btn--cta fl-add', onClick: () => (pane === 'other' ? addJourney() : add()) }, icon('plus'), addLabel);

  const el = h('section', { class: 'view view--flights', id: 'view-flights', 'aria-labelledby': 'fl-h', hidden: true },
    h('header', { class: 'view__head fl-view-head' },
      h('div', {}, h('h1', { class: 'view__title', id: 'fl-h' }, '비행'), summary),
      addBtn),
    tabs, filterBar, list, routesPane, stats, otherPane);

  function add() {
    if (!ensureLoggedIn('비행 기록을 남기려면 로그인이 필요해요.')) return;
    flightSheet.open();
  }
  function edit(flight) {
    if (!ensureLoggedIn('로그인하면 예시 대신 내 비행 기록을 남길 수 있어요.')) return;
    flightSheet.open(flight);
  }
  function addJourney() {
    if (!ensureLoggedIn('이동 기록을 남기려면 로그인이 필요해요.')) return;
    journeySheet?.open();
  }
  function editJourney(j) {
    if (!ensureLoggedIn('로그인하면 예시 대신 내 이동 기록을 남길 수 있어요.')) return;
    journeySheet?.open(j);
  }

  // ---------------------------------------------------------------- 다른 이동 (기차 · 버스 · 자동차 · 배)
  // 비행 숫자와는 따로: 위에 수단별 요약 칩, 아래에 연도별 목록. 시간 · 거리는 적은 것만 더한다.
  function journeyRow(j) {
    const m = modeInfo(j.mode);
    const sub = [j.operator, j.serviceNo].filter(Boolean).join(' ') || m.label;
    const meta = [j.durationMin ? fmtDuration(j.durationMin) : '', j.distanceKm ? fmtKm(j.distanceKm) : ''].filter(Boolean).join(' · ');
    return h('li', { class: 'fl-item' },
      h('button', {
        type: 'button', class: 'fl-ticket jr-row', onClick: () => editJourney(j),
        'aria-label': `${fmtDate(j.date)} ${m.label}, ${j.from}에서 ${j.to}, ${sub}${meta ? `, ${meta}` : ''}. 눌러서 수정`,
      },
      h('span', { class: 'initial fl-badge jr-badge', 'aria-hidden': 'true' }, icon(m.icon)),
      h('span', { class: 'fl-ticket__main' },
        h('span', { class: 'fl-ticket__route jr-route' }, j.from, h('span', { class: 'fl-ticket__arrow', 'aria-hidden': 'true' }, '→'), j.to),
        h('span', { class: 'fl-ticket__sub' }, sub)),
      h('span', { class: 'fl-ticket__side' },
        h('span', { class: 'num fl-ticket__date' }, fmtDate(j.date)),
        meta ? h('span', { class: 'fl-ticket__meta' }, meta) : null)));
  }
  function renderOther(state) {
    const journeys = state.journeys || [];
    if (!journeys.length) {
      otherPane.replaceChildren(h('div', { class: 'empty' },
        h('p', {}, '기차 · 버스 · 자동차 · 배로 다닌 길도 남길 수 있어요. 역이나 터미널 이름은 자유롭게 적으면 돼요.'),
        h('button', { type: 'button', class: 'btn btn--secondary', onClick: addJourney }, '첫 이동 남기기')));
      return;
    }
    const st = journeyStats(journeys);
    const totals = [
      `${fmtInt(st.count)}번 · 장소 ${fmtInt(st.places)}곳`,
      st.timed ? `${fmtDuration(st.totalMin)}${st.timed < st.count ? ` (시간 적은 ${st.timed}번)` : ''}` : '',
      st.measured ? `${fmtKm(st.totalKm)}${st.measured < st.count ? ` (거리 적은 ${st.measured}번)` : ''}` : '',
    ].filter(Boolean).join(' · ');
    const chips = h('ul', { class: 'jr-modes-sum', 'aria-label': '수단별 횟수' },
      st.byMode.map((m) => h('li', { class: 'tag jr-chip' }, icon(m.icon), `${m.label} `, h('span', { class: 'num' }, fmtInt(m.count)), '번')));
    const top = st.topRoute
      ? h('p', { class: 'jr-top' }, `가장 많이 다닌 길: ${modeInfo(st.topRoute.mode).label} ${st.topRoute.a} ↔ ${st.topRoute.b} (${st.topRoute.count}번)`)
      : null;
    otherPane.replaceChildren(
      h('section', { class: 'panel jr-summary', 'aria-label': '다른 이동 요약' }, h('p', { class: 'jr-total' }, totals), chips, top),
      h('div', { class: 'tl fl-list' }, journeyGroups(journeys).map((g) => h('section', { class: 'tl-year', 'aria-labelledby': `jy-${g.year}` },
        h('h2', { class: 'tl-year__h', id: `jy-${g.year}` },
          h('span', { class: 'num tl-year__num' }, g.year),
          h('span', { class: 'tl-year__count' }, `${g.count}번`, g.min ? ` · ${fmtDuration(g.min)}` : '')),
        h('ol', { class: 'fl-tickets' }, g.items.map(journeyRow))))));
  }

  function ticket(f) {
    const data = flightData();
    const dur = flightDuration(f);
    const airlineName = data?.airline(f.airline)?.name_ko || '';
    const cities = data ? [data.airport(f.dep), data.airport(f.arr)].map((a) => a?.name_ko?.replace(/\s?(국제)?공항$/, '') || a?.city || '').filter(Boolean).join(' → ') : '';
    const sub = [f.flightNo, airlineName].filter(Boolean).join(' · ') || cities;
    const durText = `${dur.estimated ? '약 ' : ''}${fmtDuration(dur.min)}`;
    return h('li', { class: 'fl-item' },
      h('button', {
        type: 'button', class: 'fl-ticket', onClick: () => edit(f),
        'aria-label': `${fmtDate(f.date)} ${f.dep}에서 ${f.arr}, ${sub ? `${sub}, ` : ''}${fmtKm(f.distanceKm)}, ${durText}. 눌러서 수정`,
      },
      AirlineBadge(f.airline),
      h('span', { class: 'fl-ticket__main' },
        h('span', { class: 'fl-ticket__route' }, f.dep, h('span', { class: 'fl-ticket__arrow', 'aria-hidden': 'true' }, '→'), f.arr),
        sub ? h('span', { class: 'fl-ticket__sub' }, sub) : null),
      h('span', { class: 'fl-ticket__side' },
        h('span', { class: 'num fl-ticket__date' }, fmtDate(f.date)),
        h('span', { class: 'fl-ticket__meta' }, h('span', { class: 'num' }, fmtInt(f.distanceKm)), 'km · ', durText))));
  }

  // ---------------------------------------------------------------- 경로 지도
  // 세계지도(1,000여 개 지역)는 '경로'를 처음 열 때 한 번만 만들고, 그 뒤로는 경로 층만 다시 그린다.
  let routeMap = null;
  function ensureRouteMap() {
    if (routeMap) return routeMap;
    const canvas = createMapCanvas({ scope: 'world', maps, onSelect: () => {} });
    canvas.el.setAttribute('aria-label', '비행 경로 지도');
    const layer = s('g', { class: 'fl-map__routes', 'aria-hidden': 'true' });
    canvas.el.append(layer);
    const caption = h('p', { class: 'fl-map__cap' });
    const legs = h('ul', { class: 'fl-legs' });
    const frame = h('div', { class: 'fl-map' }, canvas.el,
      h('div', { class: 'fl-map__zoom', role: 'group', 'aria-label': '지도 확대' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': '확대', onClick: () => canvas.zoomIn() }, icon('plus')),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': '축소', onClick: () => canvas.zoomOut() }, icon('minus')),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': '전체 보기', onClick: () => canvas.reset() }, icon('reset'))));
    routesPane.replaceChildren(frame, caption, legs);
    routeMap = { canvas, layer, caption, legs, shown: '' };
    return routeMap;
  }

  function renderRoutes(state) {
    if (pane !== 'routes') return;                    // 보이지 않을 때는 지도를 만들지 않는다
    const data = flightData();
    if (!state.flights.length) { routeMap = null; routesPane.replaceChildren(h('div', { class: 'empty' }, EmptyArt('map'), h('p', {}, '비행을 남기면 다닌 길이 지도에 그려져요.'))); return; }
    if (!data) { if (!routeMap) routesPane.replaceChildren(h('p', { class: 'empty-line', role: 'status' }, '공항 목록을 불러오는 중…')); return; }
    const { canvas, layer, caption, legs } = ensureRouteMap();
    const { routes, airports } = routeSummary(state.flights, data);
    const arcs = routes.map((r) => ({ r, list: routeArcs(r.a, r.b, maps) }));
    // 점은 길이 0인 선 + 둥근 끝으로 그린다: 확대해도 같은 크기로 보인다 (선 굵기가 화면 기준이라서)
    const dot = (cls, a) => { const [x, y] = maps.projectWorld(a.lon, a.lat); return s('path', { class: cls, d: `M ${x.toFixed(2)},${y.toFixed(2)} h 0` }); };
    layer.replaceChildren(
      ...arcs.flatMap(({ r, list: arcList }) => arcList.map((arc) => s('path', { class: 'fl-arc', d: arcPath(arc), style: `stroke-width:${Math.min(1.6 + (r.count - 1) * 0.5, 4)}px` }))),
      ...airports.map((u) => dot('fl-dot', u.airport)),
      ...airports.map((u) => dot('fl-dot fl-dot--core', u.airport)));
    // 구간이 바뀌었을 때만 화면을 다시 맞춘다 (보던 확대 상태를 흩뜨리지 않게).
    // 한 지역에 몰려 있으면 그쪽으로 당기고, 날짜변경선을 넘는 구간이 있으면 세계 전체를 보여준다.
    const key = routes.map((r) => r.key).join('|');
    if (key !== routeMap.shown) {
      routeMap.shown = key;
      const flat = arcs.flatMap((x) => x.list);
      if (!flat.length || flat.some((c) => c.wrapped)) canvas.reset();
      else {
        const xs = flat.flatMap((c) => [c.x0, c.x1, (c.x0 + c.x1) / 4 + c.cx / 2]); const ys = flat.flatMap((c) => [c.y0, c.y1, (c.y0 + c.y1) / 4 + c.cy / 2]);
        const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) || 1, h: Math.max(...ys) - Math.min(...ys) || 1 };
        requestAnimationFrame(() => canvas.focusBox(box, { visibleFraction: 1, pad: 0.45 }));
      }
    }
    caption.textContent = `${routes.length}개 구간 · 공항 ${airports.length}곳 — 두 손가락으로 확대하고 끌어서 옮겨요.`;
    legs.replaceChildren(...routes.map((r) => h('li', { class: 'fl-leg' },
      h('span', { class: 'fl-leg__codes' }, r.a.iata, h('span', { class: 'fl-ticket__arrow', 'aria-hidden': 'true' }, '⇄'), r.b.iata),
      h('span', { class: 'fl-leg__count' }, h('span', { class: 'num' }, fmtInt(r.count)), '회'))));
  }

  // ---------------------------------------------------------------- 통계
  const kpi = (label, value, caption) => h('div', { class: 'kpi' },
    h('dt', { class: 'kpi__label' }, label), h('dd', { class: 'kpi__value' }, value), h('dd', { class: 'kpi__cap' }, caption));
  const numUnit = (n, unit) => [h('span', { class: 'num' }, fmtInt(n)), h('span', { class: 'kpi__unit' }, unit)];
  const panel = (id, title, aside, ...content) => h('section', { class: 'panel', 'aria-labelledby': `fp-${id}` },
    h('header', { class: 'panel__head' }, h('h2', { class: 'panel__title', id: `fp-${id}` }, title), aside ? h('p', { class: 'panel__aside' }, aside) : null),
    ...content);

  // ---------------------------------------------------------------- 공유 카드
  // 이름 칸과 버튼은 한 번만 만들어, 통계를 다시 그려도 입력하던 이름이 지워지지 않게 한다
  const nameInput = h('input', { class: 'input', id: 'fl-card-name', maxlength: 20, autocomplete: 'nickname', value: readName() });
  nameInput.addEventListener('change', () => writeName(nameInput.value.trim()));
  const shareBtn = h('button', { type: 'button', class: 'btn btn--primary btn--block fl-share__btn' }, icon('share'), '이미지로 저장·공유');
  const shareBox = h('section', { class: 'fl-share', 'aria-label': '공유 카드' },
    h('label', { class: 'field', for: 'fl-card-name' }, h('span', { class: 'field__label' }, '카드에 넣을 이름'), nameInput),
    shareBtn);
  const defaultName = (state) => (state.user?.email ? state.user.email.split('@')[0] : '여행자');
  shareBtn.addEventListener('click', async () => {
    const state = store.get();
    shareBtn.disabled = true;
    try {
      const data = await loadFlightData();
      const blob = await renderFlightCard({
        maps, data, flights: state.flights, stats: flightStats(state.flights, data),
        userName: nameInput.value.trim() || defaultName(state),
      });
      const result = await shareOrDownload(blob, `flight-log-${new Date().toISOString().slice(0, 10)}.png`);
      if (result === 'downloaded') toast.show('이미지를 내려받았어요.');
    } catch (err) {
      console.error(err);
      toast.show(`이미지를 만들지 못했어요. ${err.message || ''}`, { error: true });
    } finally { shareBtn.disabled = false; }
  });

  /** 비행 업적의 '다음 목표' 한 줄: 그 단위 업적 중 다음 단계까지 가장 가까운 것 */
  function nextGoals(state) {
    if (!ach) return {};
    const results = ach.evaluate(state.entries, state.flights);
    const near = (units) => results
      .map((r) => ({ r, def: ach.byId.get(r.id) }))
      .filter(({ r, def }) => def.category === 'flight' && units.includes(def.rule.unit) && (r.next ?? (r.tier ? null : r.total)) != null)
      .map(({ r, def }) => ({ r, def, goal: r.next ?? r.total }))
      .sort((a, b) => b.r.progress / b.goal - a.r.progress / a.goal)[0];
    const label = ({ r, def }) => {
      const tier = def.tiers && r.next ? def.tiers[r.tiers.length].tier : null;
      return `‘${def.name}${tier ? ` ${TIER_KO[tier] || ''}` : ''}’`;
    };
    const out = {};
    const c = near(['flight']);
    if (c) out.count = `업적 ${label(c)}까지 ${fmtInt(c.goal - c.r.progress)}회 남았어요`;
    const k = near(['flight_km']);
    if (k) out.km = `업적 ${label(k)}까지 ${fmtKm(k.goal - k.r.progress)} 남았어요`;
    const t = near(['flight_min']);
    if (t) out.time = `업적 ${label(t)}까지 ${fmtDuration(t.goal - t.r.progress)} 남았어요`;
    return out;
  }

  function renderStats(state) {
    nameInput.placeholder = defaultName(state);
    const data = flightData();
    const s = flightStats(state.flights, data);
    if (!s.count) { stats.replaceChildren(h('p', { class: 'empty' }, '비행을 남기면 여기에 거리와 시간이 모여요.')); return; }
    const notes = flightComments(s, nextGoals(state));

    // 맨 위: 총 거리 + 지구 n바퀴 (막대는 지금 도는 바퀴가 얼마나 찼는지)
    const laps = s.totalKm / EARTH_ROUND;
    const lapText = laps >= 10 ? fmtInt(laps) : laps.toFixed(laps >= 1 ? 1 : 2).replace(/\.?0+$/, '') || '0';
    const hero = h('section', { class: 'fl-hero', 'aria-label': `총 비행 거리 ${fmtKm(s.totalKm)}, 지구 ${lapText}바퀴` },
      h('p', { class: 'fl-hero__label' }, '총 비행 거리'),
      h('p', { class: 'fl-hero__value' }, h('span', { class: 'num' }, fmtInt(s.totalKm)), h('span', { class: 'fl-hero__unit' }, 'km')),
      h('p', { class: 'fl-hero__laps' }, '지구 ', h('strong', { class: 'num' }, lapText), '바퀴'),
      h('span', { class: 'fl-hero__track', 'aria-hidden': 'true' }, h('span', { class: 'fl-hero__fill', style: { width: `${Math.max(1, (laps % 1) * 100)}%` } })),
      h('p', { class: 'fl-hero__cap' }, `지구 한 바퀴 ${fmtKm(EARTH_ROUND)} 기준 · ${Math.floor(laps) + 1}번째 바퀴 ${pct(laps % 1, 1, 0)}%`),
      h('p', { class: 'fl-note' }, pick('km', notes.km)));

    const days = Math.floor(s.totalMin / 1440); const hours = Math.floor((s.totalMin % 1440) / 60); const mins = s.totalMin % 60;
    const timeValue = days ? [...numUnit(days, '일'), ...numUnit(hours, '시간')] : [...numUnit(hours, '시간'), ...numUnit(mins, '분')];
    const kpis = h('dl', { class: 'kpis kpis--2x2' },
      kpi('이동 횟수', numUnit(s.count, '회'), pick('count', notes.count)),
      kpi('누적 비행시간', timeValue, [pick('time', notes.time), s.estimatedCount ? ` (${s.estimatedCount}회는 거리로 추정)` : ''].join('')),
      kpi('방문 공항', numUnit(s.airportCount, '곳'), s.topDeparture ? `가장 많이 떠난 곳 ${s.topDeparture}` : ''),
      kpi('이용 항공사', numUnit(s.airlines.length, '곳'), s.airlines[0] ? `가장 자주 ${data?.airline(s.airlines[0].code)?.name_ko || s.airlines[0].code}` : '항공사를 적은 비행이 없어요'));

    // 방문 국가: 국기 이모지 가로 줄 (이미지 없음)
    const flags = s.countries.length
      ? panel('countries', '방문 국가', `${s.countries.length}개국`,
        h('ul', { class: 'fl-flags' }, s.countries.map((c) => h('li', { class: 'fl-flag' },
          h('span', { class: 'fl-flag__emoji', 'aria-hidden': 'true' }, flagEmoji(c.iso) || c.iso),
          h('span', { class: 'fl-flag__name' }, countryKo(c.iso))))))
      : null;

    // 항공사: 배지 + 이름 + 비중 막대 + 횟수/거리. 상위 5개 뒤는 '모두 보기'
    const withAirline = s.airlines.reduce((sum, a) => sum + a.count, 0);
    const shown = showAllAirlines ? s.airlines : s.airlines.slice(0, TOP_AIRLINES);
    const airlineRow = (a) => {
      const info = data?.airline(a.code);
      return h('li', {}, h('button', {
        type: 'button', class: 'fl-al', 'aria-label': `${info?.name_ko || a.code} ${fmtInt(a.count)}회, 이 항공사 비행만 보기`,
        onClick: () => showAirline(a.code),
      },
        AirlineBadge(a.code),
        h('div', { class: 'fl-al__main' },
          h('div', { class: 'fl-al__line' },
            h('span', { class: 'fl-al__name' }, info?.name_ko || a.code, info?.alliance ? h('span', { class: 'fl-al__sub' }, info.alliance) : null),
            h('span', { class: 'fl-al__val' }, h('span', { class: 'num' }, fmtInt(a.count)), h('span', { class: 'unit' }, '회'), ' · ', h('span', { class: 'num' }, fmtInt(a.km)), h('span', { class: 'unit' }, 'km'))),
          h('span', { class: 'fl-al__track', role: 'img', 'aria-label': `전체의 ${pct(a.count, withAirline, 0)}%` },
            h('span', { class: 'fl-al__fill', style: { width: `${(a.count / withAirline) * 100}%` } })))));
    };
    const airlines = panel('airlines', '항공사', s.count > withAirline ? `항공사를 적은 ${withAirline}회 기준 · 누르면 그 비행만` : '횟수 비중 · 누르면 그 비행만',
      s.airlines.length
        ? h('ol', { class: 'fl-als' }, shown.map(airlineRow))
        : h('p', { class: 'empty-line' }, '항공사를 적은 비행이 아직 없어요.'),
      s.airlines.length > TOP_AIRLINES
        ? h('button', {
          type: 'button', class: 'btn btn--text fl-more', 'aria-expanded': String(showAllAirlines),
          onClick: () => { showAllAirlines = !showAllAirlines; renderStats(store.get()); },
        }, showAllAirlines ? '접기' : `모두 보기 (${s.airlines.length})`)
        : null);

    // 탄 항공사 모아보기: 로고(등록된 것만) 또는 코드 배지 타일 + 3대 동맹 채운 정도
    const flownCodes = s.airlines.map((a) => a.code);
    const allianceRows = ALLIANCES.map(([id, ko]) => {
      const members = data ? data.airlines.filter((l) => l.alliance === id).map((l) => l.iata) : [];
      return { ko, total: members.length, done: members.filter((c) => flownCodes.includes(c)).length };
    }).filter((x) => x.total);
    const collection = s.airlines.length ? panel('collection', '탄 항공사 모아보기', `${s.airlines.length}곳`,
      h('ul', { class: 'fl-dex' }, s.airlines.map((a) => {
        const info = data?.airline(a.code);
        return h('li', {}, h('button', {
          type: 'button', class: 'fl-dex__item', onClick: () => showAirline(a.code),
          'aria-label': `${info?.name_ko || a.code} ${fmtInt(a.count)}회, 이 항공사 비행만 보기`,
        },
          AirlineMark(a.code, info?.name_ko || a.code),
          h('span', { class: 'fl-dex__name' }, info?.name_ko || info?.name_en || a.code),
          h('span', { class: 'fl-dex__meta' }, [a.code, info?.alliance ? ALLIANCES.find(([id]) => id === info.alliance)?.[1] : null, `${fmtInt(a.count)}회`].filter(Boolean).join(' · '))));
      })),
      allianceRows.length ? h('ul', { class: 'fl-dex__alliances', 'aria-label': '항공 동맹' }, allianceRows.map((x) => h('li', {},
        h('span', {}, x.ko), h('span', { class: 'num' }, `${x.done} / ${x.total}`)))) : null,
      hasAnyLogo(flownCodes) ? h('p', { class: 'fl-dex__notice' }, '항공사 로고의 상표권은 각 항공사에 있으며, 어느 항공사인지 알아보기 위해서만 씁니다.') : null)
      : null;

    stats.replaceChildren(...[hero, kpis, flags, collection, airlines, shareBox].filter(Boolean));
  }

  function render(state) {
    renderStats(state);
    renderRoutes(state);
    renderOther(state);
    const groups = flightGroups(state.flights);
    if (!groups.length) {
      summary.textContent = '탄 비행기를 남기면 거리와 시간이 쌓여요.';
      list.replaceChildren(h('div', { class: 'empty' },
        EmptyArt('records'),
        h('p', {}, '아직 남긴 비행이 없어요. 출발 · 도착 공항만 고르면 거리와 시간은 알아서 계산돼요.'),
        h('button', { type: 'button', class: 'btn btn--secondary', onClick: add }, '첫 비행 남기기')));
      return;
    }
    const total = groups.reduce((s, g) => s + g.km, 0);
    summary.textContent = `${groups[groups.length - 1].year}년부터 ${state.flights.length}번의 비행, ${fmtKm(total)}`;

    // 항공사 하나만 보는 중이면 그 비행만 (그 항공사 비행이 다 지워졌으면 전체로)
    const only = airlineFilter ? state.flights.filter((f) => f.airline === airlineFilter) : null;
    if (only && !only.length) airlineFilter = null;
    const shownGroups = airlineFilter ? flightGroups(only) : groups;
    if (airlineFilter) {
      const name = flightData()?.airline(airlineFilter)?.name_ko || airlineFilter;
      const km = only.reduce((s, f) => s + (f.distanceKm || 0), 0);
      filterBar.replaceChildren(
        AirlineBadge(airlineFilter),
        h('span', { class: 'fl-filter__text' }, h('strong', {}, name), ` 비행만 보는 중 · ${fmtInt(only.length)}회 · ${fmtKm(km)}`),
        h('button', { type: 'button', class: 'btn btn--text fl-filter__clear', onClick: () => showAirline(null) }, icon('close'), '전체 보기'));
    }
    filterBar.hidden = pane !== 'log' || !airlineFilter;
    list.replaceChildren(...shownGroups.map((g) => h('section', { class: 'tl-year', 'aria-labelledby': `fy-${g.year}` },
      h('h2', { class: 'tl-year__h', id: `fy-${g.year}` },
        h('span', { class: 'num tl-year__num' }, g.year),
        h('span', { class: 'tl-year__count' }, `${g.count}회 · `, h('span', { class: 'num' }, fmtInt(g.km)), 'km')),
      h('ol', { class: 'fl-tickets' }, g.items.map(ticket)))));
  }

  store.subscribe(render);
  render(store.get());
  // 공항 · 항공사 이름은 뒤에서 불러와, 준비되면 한 번 더 그린다 (코드만으로도 먼저 보인다)
  loadFlightData().then(() => render(store.get())).catch((err) => console.warn('공항 목록을 불러오지 못했어요.', err));
  return { el };
}
