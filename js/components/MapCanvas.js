// 칠하는 지도. 한 범위(국내/해외)의 SVG를 한 번만 만들고, 기록이 바뀌면 칠만 다시 한다.
//   paint(counts)  : 방문 횟수 → data-level(1~10), 계획 → 빗금, 가고 싶어요 → 점선
//   select(id)     : 선택한 지역 테두리 + 시트에 가리지 않게 화면 위쪽으로 이동
import { s } from '../lib/dom.js';
import { createPanZoom } from '../lib/panzoom.js';

//   setPhotos(map) : 사진 모드 — 지역(국내는 시·도) 모양으로 자른 대표 사진 (null 이면 색칠 모드)
const HATCH = { domestic: 9, world: 3.2 };   // 빗금 간격(지도 좌표). 해외 지도는 나라가 작아 촘촘하게.
const PHOTO_MIN_PX = 22;                     // 화면에서 이보다 작은 지역(√(가로×세로))은 사진 대신 테마 색

export const levelFor = (visits) => Math.min(Math.max(visits, 0), 10);

export function createMapCanvas({ scope, maps, onSelect, loadPhoto }) {
  const regions = scope === 'domestic' ? maps.kr : maps.world;
  const gap = HATCH[scope];
  const hatchId = `hatch-${scope}`;

  const svg = s('svg', {
    class: `map-svg map-svg--${scope}`, viewBox: maps.viewBox[scope], preserveAspectRatio: 'xMidYMid meet',
    role: 'group', 'aria-label': scope === 'domestic' ? '국내 시·군·구 지도' : '세계 지도',
  },
  s('defs', {},
    s('pattern', { id: hatchId, width: gap, height: gap, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      s('rect', { width: gap, height: gap, class: 'hatch-bg' }),
      s('line', { x1: 0, y1: 0, x2: 0, y2: gap, class: 'hatch-line', 'stroke-width': gap * 0.28 }))));

  const layer = s('g', { class: 'map-regions' });
  const paths = new Map();
  for (const r of regions) {
    const name = maps.label(scope, r.id).full;    // 툴팁·스크린리더: '부산시 수영구', '강원 강릉시'
    const p = s('path', {
      class: `region${r.kind ? ` region--${r.kind}` : ''}`, d: r.d, 'data-id': r.id,
      tabindex: scope === 'domestic' ? '0' : '-1', role: 'button', 'aria-label': name,
    }, s('title', {}, name));
    paths.set(r.id, p);
    layer.append(p);
  }
  svg.append(layer);

  // 굵은 경계: 해외는 국경, 국내는 시·도 경계. 그 안의 주·현 · 시·군·구는 가는 선. 클릭은 아래 지역으로 통과
  const outlines = scope === 'world' ? maps.outlines : (maps.krOutlines || []);
  const outlineLayer = s('g', { class: 'map-outlines', 'aria-hidden': 'true' },
    ...outlines.map((o) => s('path', { class: 'outline', d: o.d })));
  svg.append(outlineLayer);

  const emit = (path) => {
    if (!path?.classList?.contains('region')) return;
    const r = maps.region(scope, path.dataset.id);
    if (r) onSelect?.(scope, r.id, r.name);
  };

  svg.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList?.contains('region')) {
      ev.preventDefault();
      emit(ev.target);
    }
  });

  // ---- 사진 모드: 다녀온 지역 모양으로 자른 대표 사진 ----
  // 사진 단위(unit)는 해외 지도면 지역 하나, 국내 지도면 시·도(그 안의 시·군·구 전부)다.
  // 사진 레이어는 지역 path '아래'에 둔다. 사진이 보이는 지역은 path 채우기만 투명해지고(테두리·탭·선택은 그대로),
  // 화면에서 너무 작은 단위는 테마 색으로 칠해 두고 탭하면 MapView 가 사진 팝업을 띄운다.
  const defs = svg.querySelector('defs');
  const photoLayer = s('g', { class: 'map-photos', 'aria-hidden': 'true' });
  svg.insertBefore(photoLayer, layer);
  const photos = new Map();      // key → { photoUrl, fx, fy, ids, box, state: 'pending'|'loading'|'ready'|'failed', img, clip }
  const unitOf = new Map();      // 지역 id → 사진 단위 key
  let photoMode = false;
  let raf = 0;
  let clipSeq = 0;
  const scheduleUpdate = () => { if (photoMode && !raf) raf = requestAnimationFrame(() => { raf = 0; updatePhotos(); }); };

  function unionBox(ids) {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const id of ids) {
      const b = maps.bbox(scope, id);
      if (!b) continue;
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
    }
    return { x: x0, y: y0, w: Math.max(x1 - x0, 1), h: Math.max(y1 - y0, 1) };
  }

  function dropPhoto(key) {
    const ph = photos.get(key);
    ph?.img?.remove(); ph?.clip?.remove();
    ph?.ids.forEach((id) => { unitOf.delete(id); if (paths.get(id)) delete paths.get(id).dataset.photo; });
    photos.delete(key);
  }

  /**
   * list: Map(key → { photoUrl, fx, fy, ids? }) 이면 사진 모드, null 이면 색칠 모드.
   * ids 를 안 주면 key 가 곧 지역 id 하나다.
   */
  function setPhotos(list) {
    photoMode = !!list;
    svg.classList.toggle('is-photo', photoMode);
    const next = list || new Map();
    for (const [key, ph] of [...photos]) {
      const n = next.get(key);
      const ids = n && (n.ids || [key]).join('|');
      if (!n || n.photoUrl !== ph.photoUrl || n.fx !== ph.fx || n.fy !== ph.fy || ids !== ph.ids.join('|')) dropPhoto(key);
    }
    for (const [key, n] of next) {
      if (photos.has(key)) continue;
      const ids = (n.ids || [key]).filter((id) => paths.has(id));
      if (!ids.length) continue;
      photos.set(key, { ...n, ids, box: unionBox(ids), state: 'pending' });
      ids.forEach((id) => unitOf.set(id, key));
    }
    scheduleUpdate();
  }

  function updatePhotos() {
    const k = pz.pxPerUnit();
    for (const ph of photos.values()) {
      const big = k > 0 && Math.sqrt(ph.box.w * ph.box.h) * k >= PHOTO_MIN_PX;
      if (big && ph.state === 'pending') loadPhotoFor(ph);    // 화면에 사진이 보일 만큼 커졌을 때만 받는다
      const show = big && ph.state === 'ready';
      ph.ids.forEach((id) => { paths.get(id).dataset.photo = show ? 'on' : 'small'; });
      if (ph.img) ph.img.style.display = show ? '' : 'none';
    }
  }

  async function loadPhotoFor(ph) {
    ph.state = 'loading';
    const t = await loadPhoto?.(ph.photoUrl);
    if (![...photos.values()].includes(ph)) return;            // 기다리는 동안 바뀜
    if (!t) { ph.state = 'failed'; return; }
    const { box } = ph;
    // 단위 bbox 를 덮는 크기. 초점(fx, fy)이 0.5 면 xMidYMid slice 와 같고, 아니면 그쪽으로 밀어 자른다.
    let { x, y, w, h: ht } = box;
    if (t.w && t.h) {
      const sc = Math.max(box.w / t.w, box.h / t.h);
      w = t.w * sc; ht = t.h * sc;
      x = box.x - (w - box.w) * ph.fx;
      y = box.y - (ht - box.h) * ph.fy;
    }
    clipSeq += 1;
    const cid = `pc-${scope}-${clipSeq}`;
    ph.clip = s('clipPath', { id: cid }, ...ph.ids.map((id) => s('path', { d: maps.region(scope, id).d })));
    ph.img = s('image', {
      href: t.url, x, y, width: w, height: ht,
      preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#${cid})`,
    });
    defs.append(ph.clip);
    photoLayer.append(ph.img);
    ph.state = 'ready';
    scheduleUpdate();
  }

  /** 탭한 지역의 사진 상태 (사진 모드가 아니거나 사진이 없으면 null). key: 사진 단위 */
  function photoInfo(id) {
    const key = photoMode && unitOf.get(id);
    const ph = key && photos.get(key);
    return ph ? { key, photoUrl: ph.photoUrl, shown: paths.get(id)?.dataset.photo === 'on' } : null;
  }

  window.addEventListener('resize', scheduleUpdate);

  const pz = createPanZoom(svg, {
    maxScale: scope === 'world' ? 40 : 10,
    onTap: (hit) => emit(hit?.closest?.('.region')),
    onChange: scheduleUpdate,
  });

  let selectedId = null;
  // 선택 테두리 = 밝은 띠(halo) 위에 진한 선. 진하게 칠한 곳 · 사진 위에서도 경계가 묻히지 않게
  const selHalo = s('path', { class: 'region-sel-halo', 'aria-hidden': 'true' });
  const selRing = s('path', { class: 'region-sel', 'aria-hidden': 'true' });
  svg.append(selHalo, selRing);

  function paint(counts) {
    for (const [id, p] of paths) {
      const c = counts.get(id);
      if (c?.visited) {
        p.dataset.level = String(levelFor(c.visited));
        p.dataset.state = 'visited';
      } else {
        delete p.dataset.level;
        p.dataset.state = c?.planned ? 'planned' : c?.wishlist ? 'wishlist' : '';
      }
      p.style.fill = p.dataset.state === 'planned' ? `url(#${hatchId})` : '';
    }
  }

  /** area: 시트 · 패널에 가리지 않는 자리 (화면 좌표). 고른 지역을 그 한가운데로 옮긴다 */
  function select(id, { focus = true, area = null } = {}) {
    if (selectedId) paths.get(selectedId)?.classList.remove('is-selected');
    selectedId = id;
    const p = id && paths.get(id);
    if (!p) { selHalo.removeAttribute('d'); selRing.removeAttribute('d'); return; }
    p.classList.add('is-selected');
    layer.append(p);                  // 맨 위로 올려 테두리가 이웃에 묻히지 않게
    selHalo.setAttribute('d', p.getAttribute('d'));   // 굵은 경계선 위에 선택 테두리를 한 번 더 (가리지 않게)
    selRing.setAttribute('d', p.getAttribute('d'));
    if (focus) {
      const box = maps.bbox(scope, id);
      if (box) pz.focusBox(box, { area, pad: scope === 'world' ? 1.2 : 0.6 });
    }
  }

  return {
    el: svg, paint, select, zoomIn: pz.zoomIn, zoomOut: pz.zoomOut, reset: pz.reset, focusBox: pz.focusBox,
    setPhotos, photoInfo, refreshPhotos: scheduleUpdate,
  };
}
