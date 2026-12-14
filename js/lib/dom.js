// 작은 DOM 헬퍼. innerHTML 대신 h()로 요소를 만들어 사용자 입력이 HTML로 해석되지 않게 한다.

const SVG_NS = 'http://www.w3.org/2000/svg';
const PROP_KEYS = new Set(['value', 'checked', 'hidden', 'disabled', 'open', 'selected', 'indeterminate']);

function setProps(el, props) {
  for (const [key, val] of Object.entries(props || {})) {
    if (val === undefined || val === null || val === false) continue;
    if (key === 'class') el.setAttribute('class', Array.isArray(val) ? val.filter(Boolean).join(' ') : val);
    else if (key === 'text') el.textContent = val;
    else if (key === 'dataset') Object.assign(el.dataset, val);
    else if (key === 'style' && typeof val === 'object') Object.assign(el.style, val);
    else if (key.startsWith('on') && typeof val === 'function') el.addEventListener(key.slice(2).toLowerCase(), val);
    else if (PROP_KEYS.has(key)) el[key] = val;
    else el.setAttribute(key, val === true ? '' : val);
  }
}

function appendKids(el, kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
}

/** HTML 요소: h('button', { class: 'btn', onClick }, '저장') */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  setProps(el, props);
  appendKids(el, kids);
  return el;
}

/** SVG 요소: s('path', { d }) */
export function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === undefined || val === null || val === false) continue;
    if (key === 'class') el.setAttribute('class', val);
    else if (key.startsWith('on') && typeof val === 'function') el.addEventListener(key.slice(2).toLowerCase(), val);
    else el.setAttribute(key, val);
  }
  appendKids(el, kids);
  return el;
}

/** 아이콘: 한 벌의 1.5px 외곽선 아이콘. 경로만 다르다. */
const ICONS = {
  map: 'M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5ZM9 4v13.5M15 6.5V20',
  timeline: 'M7 3v18M7 6.5h.01M7 12h.01M7 17.5h.01M11 6.5h9M11 12h6M11 17.5h8',
  chart: 'M4 20h16M6.5 20v-6M11 20V8M15.5 20v-9M20 20V5',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5.5 12.5 4 4 9-9.5',
  up: 'm6 14.5 6-6 6 6',
  down: 'm6 9.5 6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  chevron: 'm9 6 6 6-6 6',
  photo: 'M4 7h3l2-2.5h6L17 7h3v12H4V7Zm8 9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  search: 'm20 20-4.5-4.5M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13Z',
  download: 'M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19h14',
  upload: 'M12 15V4m0 0 4.5 4.5M12 4 7.5 8.5M5 19h14',
  reset: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5',
  plane: 'M3.5 12.5 20.5 4.5l-4 15-4.5-5.5-8.5-1.5ZM12 14l8.5-9.5',
  swap: 'M8 4.5v15m0 0-3.5-3.5M8 19.5l3.5-3.5M16 19.5v-15m0 0-3.5 3.5M16 4.5l3.5 3.5',
  share: 'M12 15V4m0 0 4 4m-4-4L8 8M5 13v6h14v-6',
  book: 'M2.5 5.5C5 4 8 4 12 6c4-2 7-2 9.5-.5v13c-2.5-1.5-5.5-1.5-9.5.5-4-2-7-2-9.5-.5v-13ZM12 6v13',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
  pin: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  arrow: 'M5 12h14m0 0-5.5-5.5M19 12l-5.5 5.5',
  // 다른 이동수단 (기차 · 버스 · 자동차 · 배)
  train: 'M7.5 3.5h9a2.5 2.5 0 0 1 2.5 2.5v8.5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 14.5V6a2.5 2.5 0 0 1 2.5-2.5ZM5 10.5h14M9 14h.01M15 14h.01M9 17l-2 3.5M15 17l2 3.5',
  bus: 'M6.5 3.5h11A2.5 2.5 0 0 1 20 6v11H4V6a2.5 2.5 0 0 1 2.5-2.5ZM4 11h16M7.5 14h.01M16.5 14h.01M6.5 17v2.5M17.5 17v2.5',
  car: 'M3.5 16.5V12l2.2-5h12.6l2.2 5v4.5h-17ZM3.5 12h17M7.5 14h.01M16.5 14h.01M6.5 16.5V19M17.5 16.5V19',
  ship: 'M3 18c1.5 1.3 3 1.3 4.5 0s3-1.3 4.5 0 3 1.3 4.5 0 3-1.3 4.5 0M5 15.5 4 11h16l-1 4.5M7 11V7h10v4M12 7V3.5',
};

export function icon(name, extraClass = '') {
  return s('svg', { class: `icon ${extraClass}`.trim(), viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: ICONS[name] }));
}

export function clear(el) { el.replaceChildren(); return el; }

/** 접기/펼치기 섹션. summary 옆에 현재 값 미리보기를 보여준다. */
export function disclosure({ title, preview = '', open = false, className = '' }, ...body) {
  const previewEl = h('span', { class: 'disclosure__preview' }, preview);
  const el = h('details', { class: `disclosure ${className}`.trim(), open },
    h('summary', { class: 'disclosure__summary' },
      h('span', { class: 'disclosure__title' }, title),
      previewEl,
      icon('chevron', 'disclosure__chev')),
    h('div', { class: 'disclosure__body' }, ...body));
  el.setPreview = (text) => { previewEl.textContent = text; };
  return el;
}
