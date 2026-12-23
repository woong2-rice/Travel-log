// 화면 틀: 가로로 넓은 화면(태블릿 가로 · 펼친 폴더블 가로 · PC)은 '지도 + 옆 패널', 그 밖은 '지도 위 · 시트 아래'.
// 반쯤 접어 화면이 좌우 두 칸으로 나뉜 폴더블도 옆 패널로 연다 (접히는 선에 내용이 걸리지 않게).
// 기준은 여기 한 곳에만 둔다. CSS 는 html.is-side 를 본다 (styles/sheet.css, styles/map.css).
const query = window.matchMedia('(min-width: 640px) and (orientation: landscape), (horizontal-viewport-segments: 2)');

/** 지금 옆 패널로 여는 화면인가 */
export function isSide() {
  document.documentElement.classList.toggle('is-side', query.matches);
  return query.matches;
}
query.addEventListener?.('change', isSide);
isSide();
