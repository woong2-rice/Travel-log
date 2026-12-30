// 결산 공유 카드 고르기: 종류 5개 → 미리보기 → 저장 · 공유. 카드 그림은 lib/recapCard.js.
import { h, icon } from '../lib/dom.js';
import { store } from '../data/store.js';
import { RECAP_CARDS, renderRecapCard } from '../lib/recapCard.js';
import { shareOrDownload } from '../lib/flightCard.js';
import { todayIso } from '../lib/format.js';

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
    onClick: () => { type = card.id; tabs.forEach((t, i) => t.setAttribute('aria-pressed', String(RECAP_CARDS[i].id === type))); dirty = true; draw(); },
  }, card.label));
  const el = h('section', { class: 'panel recap', 'aria-labelledby': 'p-recap', tabindex: '-1' },
    h('div', { class: 'recap__preview' }, img),
    h('div', { class: 'recap__side' },
      h('h2', { class: 'panel__title', id: 'p-recap' }, '공유 카드'),
      h('div', { class: 'recap__opts', role: 'group', 'aria-label': '카드 종류' }, tabs),
      h('p', { class: 'recap__note' }, '카드에는 지도, 숫자, 지역과 도시 이름, 도장만 들어가요. 사진, 비용, 동행, 메모는 넣지 않아요.'),
      saveBtn));

  /** 화면에 보일 때만, 기록이나 종류가 바뀌었을 때만 다시 그린다 */
  async function draw() {
    if (!visible || !dirty) return;
    dirty = false;
    seq += 1;
    const mine = seq;
    const state = store.get();
    saveBtn.disabled = true;
    try {
      const next = await renderRecapCard(type, { maps, entries: state.entries, home: state.home, sample: state.mode !== 'cloud' });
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
  return { el, refresh() { dirty = true; draw(); } };
}
