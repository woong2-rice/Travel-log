// 기록 탭의 연표 화면. 연도별로 묶은 세로 타임라인. 맨 위 스위치로 업적 화면과 오간다.
// 카드 = 정사각 썸네일(사진, 없으면 그 지역의 모양) + 지역명 + 기간. 누르면 지도에서 그 기록을 연다.
import { h, icon } from '../lib/dom.js';
import { RegionGlyph, RecordsSwitch } from '../components/controls.js';
import { EmptyArt } from '../components/EmptyArt.js';
import { CardStamp, StampBook } from '../components/Stamps.js';
import { PrivateThumb } from '../components/PrivateImage.js';
import { tripLabel, tripPhoto, matchingRegionNames } from '../data/regions.js';
import { stampsOf } from '../data/stamps.js';
import { store, timelineGroups } from '../data/store.js';
import { fmtRange, fmtStay, daysOf, STATUS_LABEL } from '../lib/format.js';

export function TimelineView({ maps, onOpen }) {
  const labelOf = (e) => tripLabel(e, maps.label).all;   // 검색: '부산 수영구'로도, 여행의 어느 지역으로도 찾게
  let query = '';
  const summary = h('p', { class: 'view__sub' });
  const list = h('div', { class: 'tl' });
  const book = StampBook();
  const search = h('input', {
    class: 'input tl-search__input', type: 'search', id: 'tl-search', placeholder: '지역, 동행, 장소로 찾기', autocomplete: 'off',
  });
  search.addEventListener('input', () => { query = search.value; render(store.get()); });

  const el = h('section', { class: 'view view--timeline', id: 'view-timeline', 'aria-labelledby': 'tl-h', hidden: true },
    h('header', { class: 'view__head' },
      h('h1', { class: 'view__title', id: 'tl-h' }, '기록'),
      RecordsSwitch('timeline'),
      summary),
    h('label', { class: 'tl-search', for: 'tl-search' }, h('span', { class: 'sr-only' }, '연표 검색'), icon('search'), search),
    book, list);

  function card(entry) {
    const { name, parent, all, more } = tripLabel(entry, maps.label);       // '오사카부 외 2곳'
    const matchedRegions = matchingRegionNames(entry, query, maps.label);
    const cover = tripPhoto(entry);                    // 대표 사진, 없으면 첫 지역 사진
    const thumb = cover
      ? PrivateThumb(cover, store.get().user?.id, { class: 'tl-card__img', alt: '', decoding: 'async' })
      : RegionGlyph({ maps, scope: entry.scope, regionId: entry.regionId, size: 64, filled: entry.status === 'visited' });
    const meta = [fmtStay(entry), entry.companion].filter(Boolean).join(' · ');
    return h('li', { class: `tl-item${entry.status === 'planned' ? ' is-planned' : ''}` },
      h('button', {
        type: 'button', class: 'tl-card', title: more ? all : null, 'aria-label': more ? `${all}, ${fmtRange(entry)}` : null,
        onClick: () => onOpen(entry.scope, entry.regionId, entry.regionName, { expandId: entry.id }),
      },
      h('span', { class: 'tl-card__thumb' }, thumb),
      h('span', { class: 'tl-card__text' },
        h('span', { class: 'tl-card__name' },
          name,
          parent ? h('span', { class: 'tl-card__parent' }, parent) : null,
          matchedRegions.length ? h('span', { class: 'tl-card__match' }, ` · ${matchedRegions.join('·')} 포함`) : null),
        h('span', { class: 'tl-card__date num' }, fmtRange(entry)),
        meta ? h('span', { class: 'tl-card__meta' }, meta) : null),
      entry.status === 'planned' ? h('span', { class: 'tag tag--planned' }, STATUS_LABEL.planned) : CardStamp(stampsOf(entry))));
  }

  function render(state) {
    const all = timelineGroups(state.entries);
    const trips = all.flatMap((g) => g.items).filter((e) => e.status === 'visited');
    if (trips.length) {
      const firstYear = all[all.length - 1].year;
      summary.textContent = `${firstYear}년부터 ${trips.length}번의 여행, ${trips.reduce((s, e) => s + daysOf(e), 0)}일`;
    } else summary.textContent = '';

    book.update(query ? [] : state.entries);           // 찾는 중에는 결과가 바로 보이게 접는다
    const groups = query ? timelineGroups(state.entries, query, labelOf) : all;
    // 날짜 없는 '가고 싶어요' (기존 앱 플랜 탭의 위시리스트)
    const q = query.trim().toLowerCase();
    const wishes = state.entries
      .filter((e) => e.status === 'wishlist' && (!q || `${e.regionName} ${labelOf(e)} ${e.companion} ${e.place}`.toLowerCase().includes(q)))
      .sort((a, b) => labelOf(a).localeCompare(labelOf(b), 'ko'));
    const wishSection = wishes.length
      ? h('section', { class: 'tl-year tl-wish', 'aria-labelledby': 'y-wish' },
        h('h2', { class: 'tl-year__h', id: 'y-wish' },
          h('span', { class: 'tl-wish__title' }, '언젠가 가고 싶은 곳'),
          h('span', { class: 'tl-year__count' }, `${wishes.length}곳`)),
        h('ul', { class: 'tl-wish__list' }, wishes.map((e) => {
          const { name, parent } = tripLabel(e, maps.label);
          return h('li', {}, h('button', {
            type: 'button', class: 'tl-wish__item',
            onClick: () => onOpen(e.scope, e.regionId, e.regionName, { expandId: e.id }),
          },
          RegionGlyph({ maps, scope: e.scope, regionId: e.regionId, size: 40, filled: false }),
          h('span', { class: 'tl-card__name' }, name, parent ? h('span', { class: 'tl-card__parent' }, parent) : null)));
        })))
      : null;

    if (!groups.length && !wishSection) {
      list.replaceChildren(query
        ? h('p', { class: 'empty' }, `‘${query.trim()}’와 맞는 기록이 없어요.`)
        : h('div', { class: 'empty' },
          EmptyArt('records'),
          h('p', {}, '아직 남긴 여행이 없어요. 지도에서 다녀온 곳을 눌러 첫 기록을 남겨 보세요.'),
          h('a', { class: 'btn btn--secondary', href: '#map' }, '지도로 가기')));
      return;
    }
    list.replaceChildren(...groups.map((g) => {
      const visitedCount = g.items.filter((e) => e.status === 'visited').length;
      return h('section', { class: 'tl-year', 'aria-labelledby': `y-${g.year}` },
        h('h2', { class: 'tl-year__h', id: `y-${g.year}` },
          h('span', { class: 'num tl-year__num' }, g.year),
          h('span', { class: 'tl-year__count' }, visitedCount ? `${visitedCount}번` : '예정')),
        h('ol', { class: 'tl-list' }, g.items.map(card)));
    }), ...(wishSection ? [wishSection] : []));
  }

  store.subscribe(render);
  render(store.get());
  return { el };
}
