// SVG viewBox 기반 확대·이동. 마우스 휠, 드래그, 두 손가락 핀치를 모두 처리하고,
// 거의 움직이지 않은 짧은 탭만 onTap 으로 알린다 (드래그 끝에 지역이 열리지 않게).

export function createPanZoom(svg, { minScale = 1, maxScale = 16, onTap, onChange } = {}) {
  const [x0, y0, w0, h0] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  const home = { x: x0, y: y0, w: w0, h: h0 };
  let vb = { ...home };
  const pointers = new Map();
  let gesture = null;

  const apply = () => { svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`); onChange?.(); };

  // 지도가 실제로 그려지는 칸: svg 에는 위아래 여백(padding, 버튼 · 탭 바 자리)이 있어서 그만큼 빼야 한다.
  // (예전에는 여백째로 계산해 핀치 · 휠로 확대하면 손가락 밑의 지역이 100px 넘게 밀렸다)
  function frame() {
    const r = svg.getBoundingClientRect();
    const cs = getComputedStyle(svg);
    const pad = (side) => parseFloat(cs[`padding${side}`]) || 0;
    return {
      left: r.left + pad('Left'), top: r.top + pad('Top'),
      width: Math.max(1, r.width - pad('Left') - pad('Right')), height: Math.max(1, r.height - pad('Top') - pad('Bottom')),
    };
  }
  // preserveAspectRatio="xMidYMid meet" 을 고려해 화면 좌표 → SVG 좌표
  function toSvg(clientX, clientY) {
    const f = frame();
    const scale = Math.min(f.width / vb.w, f.height / vb.h);
    const offX = (f.width - vb.w * scale) / 2;
    const offY = (f.height - vb.h * scale) / 2;
    return { x: vb.x + (clientX - f.left - offX) / scale, y: vb.y + (clientY - f.top - offY) / scale };
  }
  const pxPerUnit = () => {
    const f = frame();
    return Math.min(f.width / vb.w, f.height / vb.h);
  };

  // 이동 한계: 지도가 화면 밖으로 완전히 빠져나가지 않게
  function clampPan() {
    vb.x = Math.min(home.x + home.w - vb.w * 0.25, Math.max(home.x - vb.w * 0.75, vb.x));
    vb.y = Math.min(home.y + home.h - vb.h * 0.25, Math.max(home.y - vb.h * 0.75, vb.y));
  }

  // 배율 한계를 '먼저' 적용한 뒤 그 배율로 기준점을 계산한다.
  // (예전에는 한계 밖 배율로 위치를 계산하고 나서 크기만 줄여, 끝까지 축소하면 화면이 좌상단으로 쏠렸다)
  function zoomAt(pt, factor) {
    const minW = home.w / maxScale;
    const maxW = home.w / minScale;
    const nw = Math.min(maxW, Math.max(minW, vb.w * factor));
    if (nw >= maxW - 1e-6) { reset(); return; }          // 끝까지 축소하면 처음 모습(가운데)으로
    const k = nw / vb.w;
    vb.x = pt.x - (pt.x - vb.x) * k;
    vb.y = pt.y - (pt.y - vb.y) * k;
    vb.w = nw; vb.h *= k;
    clampPan(); apply();
  }

  function zoomCenter(factor) {
    zoomAt({ x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 }, factor);
  }

  function reset() { vb = { ...home }; apply(); }

  /**
   * 영역(bbox)을 화면의 빈 자리 한가운데에 맞춘다.
   * area: 시트 · 패널 · 버튼에 가리지 않는 자리 { left, top, right, bottom } (화면 좌표). 없으면 지도 칸 전체.
   */
  function focusBox(box, { area = null, pad = 0.35 } = {}) {
    const f = frame();
    const a = area || { left: f.left, top: f.top, right: f.left + f.width, bottom: f.top + f.height };
    const fit = Math.min((a.right - a.left) / (box.w * (1 + pad * 2)), (a.bottom - a.top) / (box.h * (1 + pad * 2)));
    const w = Math.min(home.w, Math.max(home.w / maxScale, f.width / Math.max(fit, 1e-6)));
    const k = f.width / w;                                   // 화면 px / 지도 단위
    vb = {
      w, h: f.height / k,
      x: box.x + box.w / 2 - ((a.left + a.right) / 2 - f.left) / k,
      y: box.y + box.h / 2 - ((a.top + a.bottom) / 2 - f.top) / k,
    };
    apply();
  }

  svg.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    zoomAt(toSvg(ev.clientX, ev.clientY), ev.deltaY < 0 ? 0.87 : 1 / 0.87);
  }, { passive: false });

  svg.addEventListener('dblclick', (ev) => { ev.preventDefault(); zoomAt(toSvg(ev.clientX, ev.clientY), 0.5); });

  svg.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    svg.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.size === 1) {
      gesture = { type: 'pan', startX: ev.clientX, startY: ev.clientY, vbx: vb.x, vby: vb.y, moved: false, t: performance.now() };
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = {
        type: 'pinch', moved: true,
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        center: toSvg((a.x + b.x) / 2, (a.y + b.y) / 2),
        w: vb.w,
      };
    }
  });

  svg.addEventListener('pointermove', (ev) => {
    if (!pointers.has(ev.pointerId) || !gesture) return;
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (gesture.type === 'pan' && pointers.size === 1) {
      const dx = ev.clientX - gesture.startX;
      const dy = ev.clientY - gesture.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) gesture.moved = true;
      if (!gesture.moved) return;
      const k = pxPerUnit();
      vb.x = gesture.vbx - dx / k;
      vb.y = gesture.vby - dy / k;
      clampPan(); apply();
    } else if (gesture.type === 'pinch' && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const target = gesture.w * (gesture.dist / dist);
      zoomAt(gesture.center, target / vb.w);
      // 처음 잡은 곳이 계속 두 손가락 가운데에 오도록 함께 옮긴다 (다 축소된 처음 모습은 그대로 둔다)
      if (vb.w < home.w / minScale - 1e-6) {
        const now = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
        vb.x += gesture.center.x - now.x;
        vb.y += gesture.center.y - now.y;
        clampPan(); apply();
      }
    }
  });

  function end(ev) {
    if (!pointers.has(ev.pointerId)) return;
    pointers.delete(ev.pointerId);
    if (gesture?.type === 'pan' && !gesture.moved && ev.type === 'pointerup' && performance.now() - gesture.t < 600) {
      const hit = document.elementFromPoint(ev.clientX, ev.clientY);
      onTap?.(hit);
    }
    if (pointers.size === 0) gesture = null;
    else if (pointers.size === 1) {
      const [p] = [...pointers.values()];
      gesture = { type: 'pan', startX: p.x, startY: p.y, vbx: vb.x, vby: vb.y, moved: true, t: 0 };
    }
  }
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  apply();
  return { zoomIn: () => zoomCenter(0.7), zoomOut: () => zoomCenter(1 / 0.7), reset, focusBox, home, pxPerUnit };
}
