// 메인 지도 화면 (라이트). 위: 국내/해외 토글 하나. 아래: 확대 버튼(왼쪽) · 진행률 칩(오른쪽).
// 그 외 문구는 두지 않는다 — 지도가 화면의 전부다.
import { h, icon } from '../lib/dom.js';
import { isSide } from '../lib/layout.js';
import { createMapCanvas } from '../components/MapCanvas.js';
import { SegmentedToggle, ProgressChip, CloseButton } from '../components/controls.js';
import { store, regionCounts, progress, ensureLoggedIn } from '../data/store.js';
import { fetchRegionCovers, photoRefFor } from '../data/api.js';
import { loadThumb } from '../data/photos.js';
import { setPrivateSrc, clearPrivateSrc } from '../components/PrivateImage.js';
import { searchRegions } from '../data/regionSearch.js';
import { regionsOf } from '../data/regions.js';
import { readHome, isKR, scopeLabels } from '../data/home.js';
import { photoCoverage, photoHint } from '../data/photoCoverage.js';

const SCOPE_KEY = 'travel-log-v2-scope';
// 처음 열 지도: 고른 적이 없으면 한국 거주는 국내(시·군·구), 그 밖은 세계 지도
const fallbackScope = () => (isKR(readHome()) ? 'domestic' : 'world');
export const readDefaultScope = () => { try { return localStorage.getItem(SCOPE_KEY) || fallbackScope(); } catch { return fallbackScope(); } };
export const writeDefaultScope = (v) => { try { localStorage.setItem(SCOPE_KEY, v); } catch { /* 저장 못 해도 동작에는 지장 없음 */ } };

// 지도 표시 방식: 'color'(색칠) | 'photo'(사진). 국내·해외 지도가 같은 값을 쓴다
const MODE_KEY = 'travel-log-v2-map-mode';
const readMapMode = () => { try { return localStorage.getItem(MODE_KEY) === 'photo' ? 'photo' : 'color'; } catch { return 'color'; } };
const writeMapMode = (v) => { try { localStorage.setItem(MODE_KEY, v); } catch { /* 저장 못 해도 동작에는 지장 없음 */ } };

/** 국내 사진 단위(시·도)의 key. region_covers.region_code 에도 이 값을 쓴다: 'kr:서울' */
export const provinceCoverKey = (prov) => `kr:${prov}`;

/**
 * 사진 모드의 대표 사진: { photos: Map(key → { photoUrl, fx, fy, ids, label }), visited: 다녀온 단위 수(사진 없는 곳 포함) }.
 *   해외: 다녀온 지역마다 (key = 지역 id)       국내: 다녀온 곳이 있는 시·도마다 (key = 'kr:<시·도>')
 *   region_covers 에 그 key 가 있으면 그 사진, 없으면 그 단위에서 가장 최근 방문 기록의 사진.
 */
function photoMap(scope, entries, maps, covers) {
  const unitOfEntry = scope === 'world' ? (e) => e.regionId : (e) => {
    const prov = maps.provinceOf(e.regionId);
    return prov ? provinceCoverKey(prov) : null;
  };
  const visited = new Set();
  const latest = new Map();
  // 여행 하나에 지역이 여럿이면 그 여행 사진은 모든 지역의 대표 사진 후보다
  for (const e of entries) {
    if (e.status !== 'visited') continue;
    for (const r of regionsOf(e)) {
      if (r.scope !== scope) continue;
      const key = unitOfEntry(r);
      if (!key) continue;
      visited.add(key);
      const photo = r.photo || e.photo;                 // 그 지역 사진, 없으면 여행 대표 사진
      if (!photo) continue;
      const cur = latest.get(key);
      if (!cur || (e.startDate || '') >= (cur.startDate || '')) latest.set(key, { startDate: e.startDate, photo });
    }
  }
  const provIds = (key) => maps.kr.filter((r) => provinceCoverKey(r.prov) === key).map((r) => r.id);
  const out = new Map();
  for (const key of visited) {
    const cover = covers.get(key);
    const base = scope === 'world' ? { ids: [key] } : { ids: provIds(key), label: key.slice(3) };
    if (cover) out.set(key, { ...base, photoUrl: photoRefFor(cover.photoPath), fx: cover.fx, fy: cover.fy });
    else if (latest.has(key)) out.set(key, { ...base, photoUrl: latest.get(key).photo, fx: 0.5, fy: 0.5 });
  }
  return { photos: out, visited: visited.size };
}

export function MapView({ maps, regionSheet, toast }) {
  let scope = readDefaultScope();
  let mapMode = readMapMode();
  const canvases = {};
  const stage = h('div', { class: 'map-stage' });

  const toggle = SegmentedToggle({
    label: '지도 범위', value: scope, className: 'map-scope',
    options: [{ value: 'domestic', label: '국내' }, { value: 'world', label: '해외' }],
    onChange: (v) => setScope(v),
  });
  // 좌측 상단: Basic(칠한 지도) | Photo(사진 지도). 가운데 범위 토글과 떨어뜨려 지도를 덜 가린다
  const modeToggle = SegmentedToggle({
    label: '지도 표시 방식', value: mapMode, className: 'map-mode',
    options: [{ value: 'color', label: 'Basic' }, { value: 'photo', label: 'Photo' }],
    onChange: (v) => {
      mapMode = v; writeMapMode(v); closePop(); render(store.get());
      if (v === 'photo') toast?.show(photoHint(lastCoverage, scope, store.get().mode === 'sample'));   // 사진 있는 곳이 몇 곳인지 한 줄로
    },
  });
  // Photo 단추 옆 작은 숫자: 지금 범위에서 사진이 있는 곳 수 (0이면 숨김)
  const photoBadge = h('span', { class: 'map-mode__badge num', 'aria-hidden': 'true', hidden: true });
  modeToggle.querySelectorAll('.segmented__opt')[1]?.append(photoBadge);
  let lastCoverage = { visited: 0, withPhoto: 0 };
  function updatePhotoBadge(photos, visited) {
    lastCoverage = photoCoverage(photos, visited);
    photoBadge.textContent = lastCoverage.withPhoto;
    photoBadge.hidden = !lastCoverage.withPhoto;
    modeToggle.querySelectorAll('.segmented__opt')[1]?.setAttribute('aria-label',
      lastCoverage.withPhoto ? `Photo, 사진 있는 곳 ${lastCoverage.withPhoto}곳` : 'Photo');
  }

  // ---- 대표 사진 (region_covers): 사진 모드를 처음 켤 때 사용자마다 한 번 받는다 ----
  let covers = new Map();
  let coversFor;                 // 받아 둔 사용자 id (undefined = 아직)
  function ensureCovers(state) {
    const uid = state.mode === 'cloud' ? state.user?.id || null : null;
    if (coversFor === uid) return;
    coversFor = uid;
    covers = new Map();
    if (!uid) return;
    fetchRegionCovers(uid).then((c) => {
      if (coversFor !== uid || !c.size) return;
      covers = c;
      render(store.get());
    });
  }

  // ---- 사진 팝업: 사진을 그리기엔 화면에서 너무 작은 나라를 탭했을 때 ----
  const popImg = h('img', { class: 'photo-pop__img', alt: '' });
  const popTitle = h('p', { class: 'photo-pop__title' });
  let popTarget = null;
  const pop = h('div', { class: 'photo-pop', role: 'dialog', 'aria-label': '대표 사진', hidden: true },
    popImg,
    h('div', { class: 'photo-pop__bar' },
      popTitle,
      h('button', { type: 'button', class: 'btn btn--secondary photo-pop__open', onClick: () => {
        const t = popTarget; closePop({ keepSelection: true });
        if (t) openAt(t.scope, t.id, t.name);
      } }, '기록 보기'),
      CloseButton('사진 닫기', () => closePop())));
  pop.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closePop(); });
  function showPop(sc, id, name, photoUrl, unitLabel) {
    popTarget = { scope: sc, id, name };
    popTitle.textContent = unitLabel || maps.label(sc, id, name).full;
    popImg.alt = `${popTitle.textContent} 대표 사진`;
    clearPrivateSrc(popImg);
    pop.hidden = false;
    loadThumb(photoUrl, store.get().user?.id).then((t) => {
      if (popTarget?.id !== id) return;
      if (t) popImg.src = t.url; else setPrivateSrc(popImg, photoUrl);
    });
  }
  function closePop({ keepSelection = false } = {}) {
    if (pop.hidden) return;
    pop.hidden = true;
    popTarget = null;
    if (!keepSelection && !regionSheet.current) Object.values(canvases).forEach((c) => c.select(null));
  }
  const chip = ProgressChip();
  const zoom = h('div', { class: 'map-zoom', role: 'group', 'aria-label': '지도 확대' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': '확대', onClick: () => canvases[scope].zoomIn() }, icon('plus')),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': '축소', onClick: () => canvases[scope].zoomOut() }, icon('minus')),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': '전체 보기', onClick: () => canvases[scope].reset() }, icon('reset')));

  // ---- 지역 찾기: 이름으로 국내·해외 지역을 바로 연다 (작은 섬나라·도시도 손가락으로 누르기 쉽게) ----
  const searchInput = h('input', { class: 'input', type: 'search', placeholder: '지역이나 나라 이름', 'aria-label': '지역 찾기', autocomplete: 'off', enterkeyhint: 'search' });
  const results = h('ul', { class: 'map-search__results' });
  const searchPanel = h('div', { class: 'map-search', hidden: true }, searchInput, results);
  const searchBtn = h('button', { type: 'button', class: 'icon-btn map-search-btn', 'aria-label': '지역 찾기', 'aria-expanded': 'false', onClick: () => toggleSearch() }, icon('search'));
  function toggleSearch(open = searchPanel.hidden) {
    searchPanel.hidden = !open;
    searchBtn.setAttribute('aria-expanded', String(open));
    if (open) { searchInput.value = ''; results.replaceChildren(); searchInput.focus(); } else searchBtn.focus({ preventScroll: true });
  }
  const matches = (q) => searchRegions(maps, q);
  function pick(r) { toggleSearch(false); showRegion(r.scope, r.id, r.raw); }
  searchInput.addEventListener('input', () => {
    const list = matches(searchInput.value);
    results.replaceChildren(...(list.length || !searchInput.value.trim()
      ? list.map((r) => h('li', {}, h('button', { type: 'button', class: 'map-search__item', onClick: () => pick(r) },
        h('span', {}, r.name), h('span', { class: 'map-search__parent' }, r.parent))))
      : [h('li', { class: 'map-search__none' }, '맞는 지역이 없어요.')]));
  });
  searchInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { const first = matches(searchInput.value)[0]; if (first) { ev.preventDefault(); pick(first); } }
    if (ev.key === 'Escape') toggleSearch(false);
  });

  // 로그인 전(예시 기록)이라는 표시 + 로그인 바로가기
  const samplePill = h('button', {
    type: 'button', class: 'sample-pill', hidden: true,
    onClick: () => ensureLoggedIn('로그인하면 예시 대신 내 기록이 지도에 칠해져요.'),
  }, h('span', { class: 'sample-pill__tag' }, '예시'), '로그인');

  const el = h('section', { class: 'view view--map', id: 'view-map', 'aria-labelledby': 'map-h' },
    h('h1', { class: 'sr-only', id: 'map-h' }, '지도'),
    samplePill,
    h('div', { class: 'map-top' }, toggle),
    modeToggle,
    searchBtn, searchPanel,
    stage,
    pop,
    h('div', { class: 'map-bottom' }, zoom, chip));

  function canvasFor(sc) {
    if (!canvases[sc]) {            // 해외 지도(1,000여 개 지역)는 처음 열 때 만든다
      canvases[sc] = createMapCanvas({
        scope: sc, maps,
        loadPhoto: (url) => loadThumb(url, store.get().user?.id),
        onSelect: (s2, id, name) => {
          closePop({ keepSelection: true });
          const info = canvases[s2].photoInfo(id);
          if (info && !info.shown) {          // 사진 모드인데 화면에서 너무 작아 색으로 칠한 곳 → 사진 팝업
            canvases[s2].select(id, { focus: false });
            showPop(s2, id, name, info.photoUrl, s2 === 'domestic' ? info.key.slice(3) : null);
            return;
          }
          openAt(s2, id, name);
        },
      });
      stage.append(canvases[sc].el);
    }
    return canvases[sc];
  }

  /** 시트(아래) · 패널(옆) · 위아래 버튼에 가리지 않는 지도 자리 */
  function freeArea() {
    const r = stage.getBoundingClientRect();
    const top = r.top + 64;
    return isSide()
      ? { left: r.left + 24, right: r.right - 24, top, bottom: r.bottom - 88 }
      : { left: r.left + 16, right: r.right - 16, top, bottom: Math.max(top + 80, window.innerHeight * 0.5 - 12) };
  }
  /** 시트를 먼저 열어야(옆 패널이면 지도 칸이 좁아진다) 남은 자리에 맞춰 옮길 수 있다 */
  function openAt(sc, id, name, opts) {
    regionSheet.openRegion(sc, id, name, opts);
    canvasFor(sc).select(id, { area: freeArea() });
  }
  // 화면을 돌리거나 접고 폈을 때 보던 지역을 다시 가운데로. 글자판이 올라와 높이만 바뀐 때는 그대로 둔다.
  let lastWidth = window.innerWidth;
  let resizeTimer;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const cur = regionSheet.current;
      if (cur && !el.hidden) canvasFor(cur.scope).select(cur.regionId, { area: freeArea() });
    }, 120);
  });

  function setScope(next, { keepSheet = false } = {}) {
    if (regionSheet.current && !keepSheet) regionSheet.close();
    closePop();
    scope = next;
    toggle.set(next);
    canvasFor(next);
    Object.entries(canvases).forEach(([k, c]) => c.el.toggleAttribute('hidden', k !== next));   // SVG는 .hidden 속성이 없다
    render(store.get());
  }

  /** 범위 토글 이름: 거주 국가에 따라 국내/해외 또는 한국/세계 */
  let labelsFor = null;
  function relabel(home) {
    if (labelsFor === home) return;
    labelsFor = home;
    const L = scopeLabels(home);
    toggle.querySelectorAll('.segmented__opt').forEach((b, i) => { b.textContent = i === 0 ? L.domestic : L.world; });
  }

  function render(state) {
    samplePill.hidden = state.mode === 'cloud';
    relabel(state.home);
    const counts = regionCounts(state.entries, scope);
    const canvas = canvasFor(scope);
    canvas.paint(counts);
    // 숫자 배지는 Basic 에서도 보이게, 사진 목록은 늘 계산한다 (기록에 든 사진 주소만 보고, 사진을 받지는 않음)
    if (mapMode === 'photo') ensureCovers(state);
    const { photos, visited } = photoMap(scope, state.entries, maps, covers);
    updatePhotoBadge(photos, visited);
    canvas.setPhotos(mapMode === 'photo' ? photos : null);
    chip.update(progress(state.entries, scope, maps), scope);
  }

  /** 연표 등 다른 화면에서 지역 시트를 열 때 */
  function showRegion(sc, id, name, opts) {
    if (sc !== scope) setScope(sc);
    canvasFor(sc);
    openAt(sc, id, name, opts);
  }

  setScope(scope);
  store.subscribe(render);
  /** 열린 기록 시트는 그대로 두고, 지도만 그 지역으로 (기록을 다른 지역으로 옮겼을 때) */
  function selectRegion(sc, id) {
    if (sc !== scope) setScope(sc, { keepSheet: true });
    Object.values(canvases).forEach((c) => c.select(null, { focus: false }));
    canvasFor(sc).select(id, { area: freeArea() });
  }

  return { el, showRegion, selectRegion, clearSelection: () => Object.values(canvases).forEach((c) => c.select(null)) };
}
