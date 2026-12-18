// 수첩 탭: 계정 · 사진으로 다녀온 곳 찾기 · 환율 · 여행 꿀팁. 설정은 오른쪽 위 톱니바퀴(#settings)로.
import { h, icon } from '../lib/dom.js';
import { store, ensureLoggedIn } from '../data/store.js';
import { PhotoImport } from '../components/PhotoImport.js';
import { getRates, wonPer, CURRENCY, DEFAULT_CODES, currencyOf } from '../data/fx.js';
import { TRAVEL_TIPS, COMMON_TIPS, tipsFor } from '../data/travelTips.js';
import { fmtInt, todayIso } from '../lib/format.js';
import { regionsOf } from '../data/regions.js';

export function NotebookView({ maps, toast }) {
  const el = h('section', { class: 'view view--notebook', id: 'view-notebook', 'aria-labelledby': 'nb-h', hidden: true });

  // ---- 머리: 제목 + 설정 ----
  const head = h('header', { class: 'view__head view__head--row' },
    h('h1', { class: 'view__title', id: 'nb-h' }, '수첩'),
    h('a', { class: 'head-btn', href: '#settings', 'aria-label': '설정', title: '설정' }, icon('gear')));

  // ---- 계정 ----
  const account = h('div', { class: 'nb-account' });
  function renderAccount(st) {
    if (st.mode === 'cloud') {
      account.replaceChildren(h('span', { class: 'nb-ava', 'aria-hidden': 'true' }, (st.user?.email || '?').slice(0, 1).toUpperCase()),
        h('div', {}, h('b', {}, st.user?.email || 'SNS 계정으로 로그인함'), h('span', {}, '기록이 이 계정에 저장돼요.')));
      return;
    }
    const btn = h('button', { type: 'button', class: 'nb-account__btn' },
      h('span', { class: 'nb-ava', 'aria-hidden': 'true' }, icon('pin')),
      h('div', {}, h('b', {}, '로그인하기 ›'), h('span', {}, '지금은 예시 기록이에요. 로그인하면 내 기록이 저장돼요.')));
    btn.addEventListener('click', () => ensureLoggedIn('로그인하면 내 여행 기록을 남기고 어느 기기에서나 볼 수 있어요.'));
    account.replaceChildren(btn);
  }

  // ---- 사진으로 다녀온 곳 찾기 ----
  let photoPanel = null;
  const photoWrap = h('div', { class: 'nb-photo-panel', hidden: true });
  const photoCard = h('button', { type: 'button', class: 'nb-photo', 'aria-expanded': 'false' },
    h('span', {}, h('b', {}, '사진으로 다녀온 곳 찾기'), h('span', {}, '사진에 남은 위치로 한 번에 칠해요')),
    icon('arrow'));
  photoCard.addEventListener('click', () => {
    photoPanel ||= PhotoImport({ maps, toast });
    if (!photoWrap.firstChild) photoWrap.append(photoPanel);
    photoWrap.hidden = !photoWrap.hidden;
    photoCard.setAttribute('aria-expanded', String(!photoWrap.hidden));
  });

  // ---- 다음 여행 · 다녀온 나라 → 보여 줄 통화 · 꿀팁 나라 ----
  function travelCountries() {
    const { entries } = store.get();
    const today = todayIso();
    const countries = (e) => regionsOf(e).filter((r) => r.scope === 'world').map((r) => maps.countryOf(r.regionId)).filter(Boolean);
    const next = entries.filter((e) => e.status === 'planned' && (e.startDate || '') >= today)
      .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '')).flatMap(countries)[0] || null;
    const count = new Map();
    entries.filter((e) => e.status === 'visited').flatMap(countries).forEach((c) => count.set(c, (count.get(c) || 0) + 1));
    const visited = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    return { next, visited };
  }

  // ---- 환율 ----
  const fxList = h('div', { class: 'nb-fx' });
  const fxNote = h('p', { class: 'nb-note' });
  const fxMoreBtn = h('button', { type: 'button', class: 'btn btn--text nb-more' }, '통화 더 보기');
  const calcAmount = h('input', { class: 'input num nb-calc__in', id: 'nb-calc', inputmode: 'decimal', value: '1000', 'aria-label': '바꿀 금액' });
  const calcCur = h('select', { class: 'input nb-calc__cur', 'aria-label': '통화' }, Object.entries(CURRENCY).map(([code, c]) => h('option', { value: code }, c.name)));
  const calcOut = h('p', { class: 'nb-calc__out num' });
  let rates = null; let showAll = false;
  const codeOrder = () => {
    const { next, visited } = travelCountries();
    const nextCode = next && currencyOf(next);
    const list = [nextCode, ...visited.map(currencyOf), ...DEFAULT_CODES].filter((c) => c && CURRENCY[c]);
    return { codes: [...new Set(list)], nextCode, next };
  };
  function renderFx() {
    const { codes, nextCode, next } = codeOrder();
    const shown = showAll ? [...new Set([...codes, ...Object.keys(CURRENCY)])] : codes.slice(0, 5);
    if (!rates) {
      fxList.replaceChildren(h('p', { class: 'empty-line' }, '환율을 불러오는 중…'));
    } else {
      fxList.replaceChildren(...shown.map((code) => {
        const c = CURRENCY[code]; const won = wonPer(rates.rates, code);
        return h('div', { class: 'nb-fx__row' },
          h('span', { class: 'nb-fx__code', 'aria-hidden': 'true' }, code),
          h('span', { class: 'nb-fx__cur' }, h('b', {}, c.name, code === nextCode ? h('span', { class: 'tag tag--planned nb-next' }, `다음 여행 · ${next}`) : null), h('small', {}, c.unitLabel)),
          h('span', { class: 'nb-fx__val' }, won ? h('span', { class: 'num' }, fmtInt(won)) : '—', h('small', {}, '원')));
      }));
    }
    fxMoreBtn.textContent = showAll ? '접기' : '통화 더 보기';
    if (rates) fxNote.textContent = `${rates.date} 기준${rates.stale ? ' (인터넷이 안 돼서 마지막에 받은 값)' : ''} · 기준 환율이라 은행·카드 환전값과 조금 달라요. 출처 Frankfurter`;
    if (!calcCur.dataset.touched && nextCode) calcCur.value = nextCode;
    renderCalc();
  }
  function renderCalc() {
    const amount = Number(String(calcAmount.value).replace(/[^\d.]/g, '')) || 0;
    const won = rates && wonPer(rates.rates, calcCur.value, 1);
    calcOut.textContent = won ? `= ${fmtInt(amount * won)}원` : '';
  }
  calcAmount.addEventListener('input', renderCalc);
  calcCur.addEventListener('change', () => { calcCur.dataset.touched = '1'; renderCalc(); });
  fxMoreBtn.addEventListener('click', () => { showAll = !showAll; renderFx(); });
  async function loadFx() {
    rates = await getRates();
    if (!rates) {
      fxList.replaceChildren(h('p', { class: 'empty-line' }, '환율을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
      return;
    }
    renderFx();
  }

  // ---- 여행 꿀팁 ----
  const tipBody = h('div', { class: 'nb-tips' });
  let tipCountry = null;
  const tipButtons = TRAVEL_TIPS.map((t) => h('button', { type: 'button', class: 'segmented__opt', 'aria-pressed': 'false', onClick: () => { tipCountry = t.country; renderTips(); } }, t.country));
  const tipSwitch = h('div', { class: 'segmented nb-tip-switch', role: 'group', 'aria-label': '나라' }, tipButtons);
  const card = (it) => h('div', { class: `nb-tip${it.wide ? ' nb-tip--wide' : ''}` },
    h('b', {}, it.label),
    it.number ? h('a', { class: 'nb-tip__num num', href: `tel:${it.number.replace(/[^\d+]/g, '')}` }, it.number) : null,
    it.text ? h('p', { class: 'nb-tip__text' }, it.text) : null,
    it.note ? h('p', {}, it.note) : null);
  function renderTips() {
    if (!tipCountry) {
      const { next, visited } = travelCountries();
      tipCountry = [next, ...visited].find((c) => c && tipsFor(c)) || TRAVEL_TIPS[0].country;
    }
    tipButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === tipCountry)));
    const t = tipsFor(tipCountry);
    const srcs = [...t.sources, ...COMMON_TIPS.map((c) => c.source)];
    tipBody.replaceChildren(
      ...t.items.map(card),
      ...COMMON_TIPS.map((c) => card({ ...c, wide: true })),
      h('p', { class: 'nb-note nb-tips__src' }, '출처 · ', ...srcs.flatMap((s2, i) => [i ? ' · ' : '', h('a', { href: s2.url, target: '_blank', rel: 'noopener' }, s2.name)]), ` (${t.sources[0].checked} 확인)`));
  }

  el.append(head,
    account,
    photoCard, photoWrap,
    h('h2', { class: 'nb-sec' }, '환율'),
    h('div', { class: 'panel nb-fx-panel' }, fxList, fxMoreBtn),
    h('div', { class: 'panel nb-calc' }, calcAmount, calcCur, calcOut),
    fxNote,
    h('h2', { class: 'nb-sec' }, '여행 꿀팁'),
    tipSwitch, tipBody,
    // 검은망고 등록 배지 (검은망고 /my 공식 배지 코드)
    h('footer', { class: 'nb-foot' },
      h('a', { href: 'https://www.mangomarket.ai.kr/service/travellog?ref=travellog&src=badge', target: '_blank', rel: 'noopener' },
        h('img', { src: 'https://www.mangomarket.ai.kr/assets/img/bm/badge-light.svg', alt: '여행 기록장 (Travel log) - 검은망고 등록 서비스', width: '220', height: '48' }))));

  let loaded = false;
  store.subscribe((st) => { renderAccount(st); if (loaded) { renderFx(); } });
  renderAccount(store.get());
  renderTips();
  // 환율은 수첩을 처음 열 때 받는다 (앱 첫 화면을 느리게 하지 않게)
  el.onShow = () => { if (!loaded) { loaded = true; renderFx(); loadFx(); } };
  return { el, onShow: () => el.onShow() };
}
