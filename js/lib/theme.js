// 칠하는 색(테마). 지도 10단계, 올해 막대, 진행 막대, 실루엣이 모두 이 한 색을 따른다.
// 기존 앱과 같은 테마 id를 써서, 예전에 고른 색(travel-app-theme)을 그대로 이어받는다.
// 10단계 농도가 종이 바탕에서 구분되도록 기존 스와치보다 조금 진하게 맞춘 값이 있다.

export const THEMES = [
  { id: 'sage', label: '세이지', hex: '#56765C' },
  { id: 'teal', label: '틸', hex: '#3D7068' },
  { id: 'green', label: '그린', hex: '#5C8A52' },
  { id: 'skyblue', label: '스카이블루', hex: '#3F88B5' },
  { id: 'blue', label: '블루', hex: '#3D5A80' },
  { id: 'purple', label: '퍼플', hex: '#7A5C8A' },
  { id: 'pink', label: '핑크', hex: '#B8607A' },
  { id: 'coral', label: '코랄', hex: '#C1684F' },
  { id: 'yellow', label: '옐로우', hex: '#B5862F' },
  { id: 'gray', label: '그레이', hex: '#6B6F76' },
  { id: 'black', label: '블랙', hex: '#34373B' },
  // 여행지 테마: 칠하는 색에 맞춰 바탕 · 땅도 같은 결로 살짝 물든다 (styles/tokens.css 의 html[data-accent="…"])
  // 모두 강조색 규칙 B 의 버튼(12% 어둡게)에서 흰 글씨 대비 4.5:1 이상을 확인한 값
  { id: 'sakura', label: '벚꽃', hex: '#BD5E7B', group: 'travel' },
  { id: 'jejusea', label: '제주 바다', hex: '#1F7A8C', group: 'travel' },
  { id: 'torii', label: '도리이', hex: '#C8452F', group: 'travel' },
  { id: 'gyul', label: '감귤', hex: '#C46A14', group: 'travel' },
  { id: 'lavender', label: '라벤더', hex: '#8370B0', group: 'travel' },
  { id: 'matcha', label: '말차', hex: '#6E8A3A', group: 'travel' },
];

const KEY = 'travel-log-v2-theme';
const OLD_KEY = 'travel-app-theme';          // 기존 앱의 저장 키

const find = (id) => THEMES.find((t) => t.id === id);

export function readTheme() {
  try {
    const v = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY);
    return find(v) ? v : 'sage';
  } catch { return 'sage'; }
}

export function applyTheme(id) {
  const t = find(id) || THEMES[0];
  const n = parseInt(t.hex.slice(1), 16);
  document.documentElement.style.setProperty('--accent-rgb', `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`);
  document.documentElement.dataset.accent = t.id;
  return t;
}

export function saveTheme(id) {
  applyTheme(id);
  try { localStorage.setItem(KEY, id); } catch { /* 저장 못 해도 이번 화면에는 적용됨 */ }
}

// ---- 강조색 규칙: 'accent'(B, 기본) = 가장 중요한 버튼 · 핵심 숫자를 칠하는 색으로 / 'ink'(A) = 근흑색 ----
const CTA_KEY = 'travel-log-v2-cta';

export function readCta() {
  try { return localStorage.getItem(CTA_KEY) === 'ink' ? 'ink' : 'accent'; } catch { return 'accent'; }
}

export function applyCta(mode) {
  if (mode === 'accent') document.documentElement.dataset.cta = 'accent';
  else delete document.documentElement.dataset.cta;
}

export function saveCta(mode) {
  applyCta(mode);
  try { localStorage.setItem(CTA_KEY, mode); } catch { /* 이번 화면에는 적용됨 */ }
}
