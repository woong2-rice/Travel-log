// 비행 화면. 질문: "나는 어디서 어디로, 얼마나 날았나?"
// 기록: 연도별 머리(횟수 · 총거리) + 티켓 모양 행. 행을 누르면 수정 · 삭제 시트가 열린다.
// 통계: 총 거리(지구 n바퀴) → 핵심 숫자 2×2 → 방문 국가 국기 줄 → 항공사별 비중.
// 색: 강조 숫자는 --ink, 막대는 칠하기 테마 색(--accent). 새 색은 만들지 않는다.
import { h, icon } from '../lib/dom.js';
import { SegmentedToggle } from '../components/controls.js';
import { store, flightGroups, flightDuration, flightStats, ensureLoggedIn } from '../data/store.js';
import { loadFlightData, flightData, flagEmoji, countryKo, EARTH_ROUND } from '../data/flightData.js';
import { fmtDate, fmtInt, fmtKm, fmtDuration, pct } from '../lib/format.js';
import { renderFlightCard, shareOrDownload } from '../lib/flightCard.js';

const TOP_AIRLINES = 5;
const NAME_KEY = 'travel-log-v2-card-name';     // 공유 카드에 넣는 이름 (이 기기에만 저장)
const readName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
const writeName = (v) => { try { localStorage.setItem(NAME_KEY, v); } catch { /* 저장 못 해도 이번 카드에는 들어간다 */ } };

/** 항공사 코드 원형 배지 (공식 로고를 쓰지 않는다). 코드가 없으면 비행기 아이콘. */
export function AirlineBadge(code) {
  return h('span', { class: 'initial fl-badge', 'aria-hidden': 'true' }, code || icon('plane'));
}

export function FlightsView({ maps, toast, flightSheet }) {
  const summary = h('p', { class: 'view__sub' });
  const list = h('div', { class: 'tl fl-list' });
  const stats = h('div', { class: 'fl-stats', hidden: true });
  let pane = 'log';                 // 'log' 기록 | 'stats' 통계
  let showAllAirlines = false;
  const tabs = SegmentedToggle({
    label: '비행 보기', value: pane, className: 'segmented--fill fl-tabs',
    options: [{ value: 'log', label: '기록' }, { value: 'stats', label: '통계' }],
    onChange: (v) => { pane = v; list.hidden = v !== 'log'; stats.hidden = v !== 'stats'; },
  });
  const addBtn = h('button', { type: 'button', class: 'btn btn--primary fl-add', onClick: () => add() }, icon('plus'), '비행 추가');

  const el = h('section', { class: 'view view--flights', id: 'view-flights', 'aria-labelledby': 'fl-h', hidden: true },
    h('header', { class: 'view__head fl-view-head' },
      h('div', {}, h('h1', { class: 'view__title', id: 'fl-h' }, '비행'), summary),
      addBtn),
    tabs, list, stats);

  function add() {
    if (!ensureLoggedIn('비행 기록을 남기려면 로그인이 필요해요.')) return;
    flightSheet.open();
  }
  function edit(flight) {
    if (!ensureLoggedIn('로그인하면 예시 대신 내 비행 기록을 남길 수 있어요.')) return;
    flightSheet.open(flight);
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

  function renderStats(state) {
    nameInput.placeholder = defaultName(state);
    const data = flightData();
    const s = flightStats(state.flights, data);
    if (!s.count) { stats.replaceChildren(h('p', { class: 'empty' }, '비행을 남기면 여기에 거리와 시간이 모여요.')); return; }

    // 맨 위: 총 거리 + 지구 n바퀴 (막대는 지금 도는 바퀴가 얼마나 찼는지)
    const laps = s.totalKm / EARTH_ROUND;
    const lapText = laps >= 10 ? fmtInt(laps) : laps.toFixed(laps >= 1 ? 1 : 2).replace(/\.?0+$/, '') || '0';
    const hero = h('section', { class: 'fl-hero', 'aria-label': `총 비행 거리 ${fmtKm(s.totalKm)}, 지구 ${lapText}바퀴` },
      h('p', { class: 'fl-hero__label' }, '총 비행 거리'),
      h('p', { class: 'fl-hero__value' }, h('span', { class: 'num' }, fmtInt(s.totalKm)), h('span', { class: 'fl-hero__unit' }, 'km')),
      h('p', { class: 'fl-hero__laps' }, '지구 ', h('strong', { class: 'num' }, lapText), '바퀴'),
      h('span', { class: 'fl-hero__track', 'aria-hidden': 'true' }, h('span', { class: 'fl-hero__fill', style: { width: `${Math.max(1, (laps % 1) * 100)}%` } })),
      h('p', { class: 'fl-hero__cap' }, `지구 한 바퀴 ${fmtKm(EARTH_ROUND)} 기준 · ${Math.floor(laps) + 1}번째 바퀴 ${pct(laps % 1, 1, 0)}%`));

    const days = Math.floor(s.totalMin / 1440); const hours = Math.floor((s.totalMin % 1440) / 60); const mins = s.totalMin % 60;
    const timeValue = days ? [...numUnit(days, '일'), ...numUnit(hours, '시간')] : [...numUnit(hours, '시간'), ...numUnit(mins, '분')];
    const kpis = h('dl', { class: 'kpis kpis--2x2' },
      kpi('이동 횟수', numUnit(s.count, '회'), `한 번에 평균 ${fmtKm(s.totalKm / s.count)}`),
      kpi('누적 비행시간', timeValue, s.estimatedCount ? `${s.estimatedCount}회는 거리로 추정` : '모두 직접 적은 시간'),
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
      return h('li', { class: 'fl-al' },
        AirlineBadge(a.code),
        h('div', { class: 'fl-al__main' },
          h('div', { class: 'fl-al__line' },
            h('span', { class: 'fl-al__name' }, info?.name_ko || a.code, info?.alliance ? h('span', { class: 'fl-al__sub' }, info.alliance) : null),
            h('span', { class: 'fl-al__val' }, h('span', { class: 'num' }, fmtInt(a.count)), h('span', { class: 'unit' }, '회'), ' · ', h('span', { class: 'num' }, fmtInt(a.km)), h('span', { class: 'unit' }, 'km'))),
          h('span', { class: 'fl-al__track', role: 'img', 'aria-label': `전체의 ${pct(a.count, withAirline, 0)}%` },
            h('span', { class: 'fl-al__fill', style: { width: `${(a.count / withAirline) * 100}%` } }))));
    };
    const airlines = panel('airlines', '항공사', s.count > withAirline ? `항공사를 적은 ${withAirline}회 기준` : '횟수 비중',
      s.airlines.length
        ? h('ol', { class: 'fl-als' }, shown.map(airlineRow))
        : h('p', { class: 'empty-line' }, '항공사를 적은 비행이 아직 없어요.'),
      s.airlines.length > TOP_AIRLINES
        ? h('button', {
          type: 'button', class: 'btn btn--text fl-more', 'aria-expanded': String(showAllAirlines),
          onClick: () => { showAllAirlines = !showAllAirlines; renderStats(store.get()); },
        }, showAllAirlines ? '접기' : `모두 보기 (${s.airlines.length})`)
        : null);

    stats.replaceChildren(...[hero, kpis, flags, airlines, shareBox].filter(Boolean));
  }

  function render(state) {
    renderStats(state);
    const groups = flightGroups(state.flights);
    if (!groups.length) {
      summary.textContent = '탄 비행기를 남기면 거리와 시간이 쌓여요.';
      list.replaceChildren(h('div', { class: 'empty' },
        h('p', {}, '아직 남긴 비행이 없어요. 출발 · 도착 공항만 고르면 거리와 시간은 알아서 계산돼요.'),
        h('button', { type: 'button', class: 'btn btn--secondary', onClick: add }, '첫 비행 남기기')));
      return;
    }
    const total = groups.reduce((s, g) => s + g.km, 0);
    summary.textContent = `${groups[groups.length - 1].year}년부터 ${state.flights.length}번의 비행, ${fmtKm(total)}`;
    list.replaceChildren(...groups.map((g) => h('section', { class: 'tl-year', 'aria-labelledby': `fy-${g.year}` },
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
