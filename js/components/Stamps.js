// 다녀온 도시 도장 그리기 (뮤즈 그림). 어떤 기록에 무엇이 찍히는지는 js/data/stamps.js 가 정한다.
import { h } from '../lib/dom.js';
import { stampSrc, collectStamps } from '../data/stamps.js';

const FOLD = 8;                       // 묶음마다 두 줄까지 보이고, 나머지는 '모두 보기'. 접힌 도장은 불러오지 않는다

const Stamp = (stamp, cls, alt) => h('img', { class: cls, loading: 'lazy', decoding: 'async', width: 216, height: 216, alt, src: stampSrc(stamp) });

/** 연표 카드 오른쪽 도장. 여러 도시를 들른 여행은 첫 도장과 '+N' */
export function CardStamp(stamps) {
  if (!stamps.length) return null;
  const more = stamps.length - 1;
  return h('span', { class: 'tl-stamp' },
    Stamp(stamps[0], 'tl-stamp__img', `${stamps.map((s) => s.name).join(', ')} 도장`),
    more ? h('span', { class: 'tl-stamp__more num', 'aria-hidden': 'true' }, `+${more}`) : null);
}

/** 국내 · 해외 한 묶음. 도장이 없으면 자리를 만들지 않는다 */
function StampGroup(title, scope) {
  let open = false;
  let got = [];
  const count = h('span', { class: 'stamps__count' });
  const list = h('ul', { class: 'stamps__list' });
  const toggle = h('button', { type: 'button', class: 'btn btn--text stamps__more', onClick: () => { open = !open; render(); } });
  const el = h('div', { class: 'stamps__group', hidden: true },
    h('h3', { class: 'stamps__sub' }, title, ' ', count), list, toggle);

  function render() {
    el.hidden = !got.length;
    count.textContent = `${got.length}개`;
    list.replaceChildren(...(open ? got : got.slice(0, FOLD)).map(({ stamp, count: n }) => h('li', { class: 'stamps__item' },
      Stamp(stamp, 'stamps__img', ''),
      h('span', {}, stamp.name, n > 1 ? h('span', { class: 'stamps__n' }, ` ${n}번`) : null))));
    toggle.hidden = got.length <= FOLD;
    toggle.textContent = open ? '접기' : `${title} 모두 보기 (${got.length}개)`;
    toggle.setAttribute('aria-expanded', String(open));
  }
  el.update = (all) => { got = all.filter((g) => g.stamp.scope === scope); render(); };
  return el;
}

/** 연표 위의 '모은 도장'. 하나도 없으면 자리를 만들지 않는다 */
export function StampBook() {
  const count = h('p', { class: 'stamps__count' });
  const groups = [StampGroup('국내', 'domestic'), StampGroup('해외', 'world')];
  const el = h('section', { class: 'stamps', 'aria-labelledby': 'stamps-h', hidden: true },
    h('header', { class: 'stamps__head' }, h('h2', { class: 'stamps__title', id: 'stamps-h' }, '모은 도장'), count),
    groups);
  el.update = (entries) => {
    const got = collectStamps(entries);
    el.hidden = !got.length;
    count.textContent = `${got.length}개`;
    groups.forEach((g) => g.update(got));
  };
  return el;
}
