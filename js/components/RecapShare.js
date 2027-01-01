// 결산 공유 카드 고르기: 종류 → 미리보기 → 저장 · 공유. 카드 그림은 lib/recapCard.js.
import { h, icon } from '../lib/dom.js';
import { store } from '../data/store.js';
import { RECAP_CARDS, renderRecapCard } from '../lib/recapCard.js';
import { shareOrDownload } from '../lib/flightCard.js';
import { todayIso, fmtDate } from '../lib/format.js';
import { tripLabel } from '../data/regions.js';
import { POSTCARD_MONTHS } from '../data/postcardFiles.js';
import { LINE_MAX, postcardTrips, postcardText, monthOf, monthOrder } from '../data/postcards.js';

const NOTE = '카드에는 지도, 숫자, 지역과 도시 이름, 도장만 들어가요. 사진, 비용, 동행, 메모는 넣지 않아요.';
const NOTE_POSTCARD = '엽서에는 여행한 날짜와 지역, 위에 적은 한 줄만 들어가요. 사진, 비용, 동행, 메모는 넣지 않아요. 적은 한 줄은 저장하지 않아요.';

/** 계절 엽서에서 고르는 것: 여행 · 바탕 · 한 줄. 저장하지 않는다 */
function PostcardOptions({ maps, onChange }) {
  let trips = [];
  let trip = null;
  let month = 0;
  let typing = 0;
  const select = h('select', { class: 'input', onChange: () => { pick(trips.find((t) => t.id === select.value)); onChange(); } });
  const months = h('div', { class: 'recap__months', role: 'group', 'aria-label': '엽서 바탕' });
  const line = h('input', { class: 'input', type: 'text', maxlength: LINE_MAX, placeholder: '예: 바람이 좋았던 날', onInput: () => { clearTimeout(typing); typing = setTimeout(onChange, 300); } });
  const el = h('div', { class: 'recap__post', hidden: true },
    h('label', { class: 'field' }, '여행', select), months, h('label', { class: 'field' }, '엽서에 적을 한 줄 (선택)', line));

  function pick(next) {
    trip = next || null;
    if (!trip) return;
    const order = monthOrder(monthOf(trip), POSTCARD_MONTHS);
    [month] = order;
    months.replaceChildren(...order.map((m) => h('button', {
      type: 'button', class: 'recap__opt', 'aria-pressed': String(m === month), 'aria-label': `${m}월 바탕`,
      onClick: (e) => { month = m; [...months.children].forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); onChange(); },
    }, `${m}월`)));
  }

  return {
    el,
    /** 기록이 바뀌었을 때. 엽서로 만들 여행이 있으면 true */
    update(entries) {
      trips = postcardTrips(entries);
      select.replaceChildren(...trips.map((t) => h('option', { value: t.id }, `${fmtDate(t.startDate)} ${tripLabel(t, maps.label).name}`)));
      const same = trips.find((t) => t.id === trip?.id);
      if (same) { trip = same; select.value = same.id; } else pick(trips[0]);
      return trips.length > 0;
    },
    /** 그릴 것 */
    value: () => ({ ...postcardText(trip, maps, line.value), month }),
  };
}

export function RecapShare({ maps, toast }) {
  let type = 'domestic';
  let blob = null;
  let url = '';
  let seq = 0;
  let visible = false;
  let dirty = true;

  const img = h('img', { class: 'recap__img', width: 1080, height: 1350, alt: '' });
  const saveBtn = h('button', { type: 'button', class: 'btn btn--primary btn--cta recap__save', disabled: true, onClick: save }, icon('share'), '이미지로 저장·공유');
  const tabs = RECAP_CARDS.map((card) => h('button', {
    type: 'button', class: 'recap__opt', 'aria-pressed': String(card.id === type),
    onClick: () => { choose(card.id); dirty = true; draw(); },
  }, card.label));
  const post = PostcardOptions({ maps, onChange: () => { dirty = true; draw(); } });
  const note = h('p', { class: 'recap__note' }, NOTE);
  const el = h('section', { class: 'panel recap', 'aria-labelledby': 'p-recap', tabindex: '-1' },
    h('div', { class: 'recap__preview' }, img),
    h('div', { class: 'recap__side' },
      h('h2', { class: 'panel__title', id: 'p-recap' }, '공유 카드'),
      h('div', { class: 'recap__opts', role: 'group', 'aria-label': '카드 종류' }, tabs),
      post.el,
      note,
      saveBtn));

  function choose(next) {
    type = next;
    tabs.forEach((t, i) => t.setAttribute('aria-pressed', String(RECAP_CARDS[i].id === type)));
    post.el.hidden = type !== 'postcard';
    note.textContent = type === 'postcard' ? NOTE_POSTCARD : NOTE;
  }

  /** 엽서로 만들 여행(날짜가 있는 기록)이 없으면 엽서 단추를 감춘다 */
  function syncPostcard() {
    const tab = tabs[RECAP_CARDS.findIndex((card) => card.id === 'postcard')];
    if (!tab) return;
    tab.hidden = !post.update(store.get().entries);
    if (tab.hidden && type === 'postcard') choose('domestic');
  }

  /** 화면에 보일 때만, 기록이나 종류가 바뀌었을 때만 다시 그린다 */
  async function draw() {
    if (!visible || !dirty) return;
    dirty = false;
    seq += 1;
    const mine = seq;
    const state = store.get();
    saveBtn.disabled = true;
    try {
      const postcard = type === 'postcard' ? post.value() : null;
      const next = await renderRecapCard(type, { maps, entries: state.entries, home: state.home, sample: state.mode !== 'cloud', postcard });
      if (mine !== seq) return;                  // 그리는 사이 다른 카드를 골랐다
      blob = next;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      img.src = url;
      img.alt = `${RECAP_CARDS.find((card) => card.id === type).label} 카드 미리보기`;
      saveBtn.disabled = false;
    } catch (err) {
      console.error(err);
      if (mine === seq) toast.show('카드를 만들지 못했어요. 다른 종류를 골랐다가 다시 눌러 주세요.', { error: true });
    }
  }

  async function save() {
    const result = await shareOrDownload(blob, `travel-log-${type}-${todayIso()}.png`, '내 여행 기록');
    if (result === 'downloaded') toast.show('이미지를 내려받았어요.');
  }

  new IntersectionObserver((list) => { visible = list[list.length - 1].isIntersecting; draw(); }, { rootMargin: '200px' }).observe(el);
  // 테마 색을 바꾸고 돌아왔을 때도 새 색으로 그린다
  new MutationObserver(() => { dirty = true; draw(); }).observe(document.documentElement, { attributeFilter: ['data-accent'] });
  return { el, refresh() { syncPostcard(); dirty = true; draw(); } };
}
