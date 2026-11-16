// 비행 기록 공유 카드 (1080×1350 PNG). 캔버스에 직접 그린다 — 서버도 외부 이미지도 쓰지 않는다.
// 위: 발급일 · 이름 · 최다 출발 공항 / 가운데: 앱의 평면 지도(밀러 도법) 위 대권 경로 / 아래: 핵심 숫자 · 절취선.
// 색은 화면과 같은 CSS 변수에서 읽는다: 숫자는 --ink, 경로는 칠하기 테마 색(--accent-rgb).
import { greatCircle, EARTH_ROUND } from '../data/flightData.js';
import { fmtInt, fmtDate, todayIso } from './format.js';

const W = 1080;
const H = 1350;
const CARD = { x: 40, y: 40, w: 1000, h: 1270, r: 36 };
const PAD = 96;                    // 카드 안 내용의 왼쪽 · 오른쪽 끝 (x = 96 … 984)
const RIGHT = W - PAD;
const MAP = { x: PAD, y: 340, w: W - PAD * 2 };
const TEAR_Y = 1130;               // 절취선

function palette() {
  const css = getComputedStyle(document.documentElement);
  const v = (name) => css.getPropertyValue(name).trim();
  const rgb = v('--accent-rgb').split(/\s+/).join(', ');
  return {
    paper: v('--paper'), surface: v('--surface'), raised: v('--raised'), border: v('--border'), control: v('--control'),
    ink: v('--ink'), muted: v('--muted'), land: v('--land'), landLine: v('--land-line'),
    accent: `rgb(${rgb})`, accentSoft: `rgba(${rgb}, 0.22)`,
    sans: v('--font-sans'), num: v('--font-num'),
  };
}

/** 한 줄에 글꼴이 섞인 글자를 그린다. runs: [{ text, font, color }], align: 'left' | 'right' */
function drawRuns(ctx, x, y, runs, align = 'left') {
  const widths = runs.map((r) => { ctx.font = r.font; return ctx.measureText(r.text).width; });
  let cx = align === 'right' ? x - widths.reduce((a, b) => a + b, 0) : x;
  ctx.textAlign = 'left';
  runs.forEach((r, i) => { ctx.font = r.font; ctx.fillStyle = r.color; ctx.fillText(r.text, cx, y); cx += widths[i]; });
}

/** 너비에 맞게 뒤를 줄인다 */
function fit(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

function drawMap(ctx, c, { maps, flights, data }) {
  const [, , vbW, vbH] = maps.viewBox.world.split(' ').map(Number);
  const mapH = MAP.w * (vbH / vbW);

  // 경로: 같은 구간(방향 무관)은 한 번만, 여러 번 다닌 구간은 조금 굵게
  const routes = new Map();
  const used = new Map();
  for (const f of flights) {
    const a = data.airport(f.dep); const b = data.airport(f.arr);
    if (!a || !b) continue;
    const key = [a.iata, b.iata].sort().join('-');
    const r = routes.get(key) || { a, b, count: 0 };
    r.count += 1;
    routes.set(key, r);
    [a, b].forEach((p) => used.set(p.iata, { airport: p, count: (used.get(p.iata)?.count || 0) + 1 }));
  }
  const lines = [];
  let wraps = false;
  for (const r of routes.values()) {
    const pts = greatCircle(r.a, r.b, 64).map(([lon, lat]) => maps.projectWorld(lon, lat));
    let seg = [pts[0]];
    for (let i = 1; i < pts.length; i += 1) {
      if (Math.abs(pts[i][0] - pts[i - 1][0]) > vbW / 2) { lines.push({ seg, count: r.count }); seg = []; wraps = true; }   // 날짜변경선을 넘으면 끊는다
      seg.push(pts[i]);
    }
    lines.push({ seg, count: r.count });
  }

  // 보이는 범위: 경로가 좁은 지역에 몰려 있으면 그쪽으로 당긴다 (날짜변경선을 넘는 경로가 있으면 전체)
  const dots = [...used.values()].map((u) => ({ ...u, xy: maps.projectWorld(u.airport.lon, u.airport.lat) }));
  let view = { x: 0, y: 0, w: vbW, h: vbH };
  if (dots.length && !wraps) {
    const all = lines.flatMap((l) => l.seg);
    const xs = all.map((p) => p[0]); const ys = all.map((p) => p[1]);
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const w = Math.min(vbW, Math.max((box.x1 - box.x0) * 1.5, (box.y1 - box.y0) * 1.5 * (vbW / vbH), 420));
    const h = w * (vbH / vbW);
    view = {
      w, h,
      x: Math.min(Math.max((box.x0 + box.x1) / 2 - w / 2, 0), vbW - w),
      y: Math.min(Math.max((box.y0 + box.y1) / 2 - h / 2, 0), vbH - h),
    };
  }
  const k = MAP.w / view.w;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(MAP.x, MAP.y, MAP.w, mapH, 20);
  ctx.clip();
  ctx.fillStyle = c.paper;
  ctx.fillRect(MAP.x, MAP.y, MAP.w, mapH);
  ctx.translate(MAP.x - view.x * k, MAP.y - view.y * k);
  ctx.scale(k, k);

  // 땅: 주/현은 이음매가 보이지 않게 땅색으로, 나라 경계만 선으로
  ctx.lineJoin = 'round';
  for (const r of maps.world) {
    const p = new Path2D(r.d);
    ctx.fillStyle = c.land;
    ctx.fill(p);
    ctx.lineWidth = (r.kind === 'state' ? 0.6 : 1) / k;
    ctx.strokeStyle = r.kind === 'state' ? c.land : c.landLine;
    ctx.stroke(p);
  }
  ctx.strokeStyle = c.landLine;
  ctx.lineWidth = 1 / k;
  for (const o of maps.outlines) ctx.stroke(new Path2D(o.d));

  // 대권 경로
  ctx.strokeStyle = c.accent;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.9;
  for (const l of lines) {
    if (l.seg.length < 2) continue;
    ctx.lineWidth = Math.min(3 + (l.count - 1) * 0.8, 6) / k;
    ctx.beginPath();
    l.seg.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // 공항 점
  for (const d of dots) {
    ctx.beginPath();
    ctx.arc(d.xy[0], d.xy[1], 6.5 / k, 0, Math.PI * 2);
    ctx.fillStyle = c.surface; ctx.fill();
    ctx.lineWidth = 3 / k; ctx.strokeStyle = c.accent; ctx.stroke();
  }
  ctx.restore();

  // 공항 코드: 많이 지난 6곳만 (화면 좌표로, 종이색 테두리를 둘러 지도 위에서도 읽히게)
  ctx.save();
  ctx.beginPath(); ctx.rect(MAP.x, MAP.y, MAP.w, mapH); ctx.clip();
  ctx.font = `700 20px ${c.sans}`;
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  // 가까운 공항끼리(후쿠오카 · 사가 등) 글자가 포개지지 않게: 점의 오른쪽 → 왼쪽 → 위 → 아래 → 대각선 순으로
  // 다른 코드 · 다른 점과 겹치지 않는 첫 자리에 놓는다. 자리가 없으면 그 코드는 생략한다(점은 남는다).
  const screen = dots.map((d) => ({ ...d, x: MAP.x + (d.xy[0] - view.x) * k, y: MAP.y + (d.xy[1] - view.y) * k }));
  const placed = [];
  const hits = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const TH = 22;                                        // 글자 상자 높이
  screen.sort((a, b) => b.count - a.count).slice(0, 8).forEach((d) => {
    const tw = ctx.measureText(d.airport.iata).width;
    const spots = [
      [12, -TH / 2], [-12 - tw, -TH / 2], [-tw / 2, -TH - 10], [-tw / 2, 10],
      [10, -TH - 6], [10, 6], [-10 - tw, -TH - 6], [-10 - tw, 6],
    ].map(([dx, dy]) => ({ x: d.x + dx, y: d.y + dy, w: tw, h: TH }));
    const spot = spots.find((s) => s.x > MAP.x + 6 && s.x + s.w < MAP.x + MAP.w - 6 && s.y > MAP.y + 4 && s.y + s.h < MAP.y + mapH - 4
      && !placed.some((p) => hits(s, p))
      && !screen.some((o) => o !== d && hits(s, { x: o.x - 9, y: o.y - 9, w: 18, h: 18 })));
    if (!spot) return;
    placed.push(spot);
    ctx.lineWidth = 5; ctx.strokeStyle = c.paper; ctx.strokeText(d.airport.iata, spot.x, spot.y + 18);
    ctx.fillStyle = c.ink; ctx.fillText(d.airport.iata, spot.x, spot.y + 18);
  });
  ctx.restore();

  ctx.strokeStyle = c.border; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(MAP.x, MAP.y, MAP.w, mapH, 20); ctx.stroke();
  return MAP.y + mapH;
}

/**
 * 카드를 그려 PNG Blob 으로 돌려준다.
 * stats: store.flightStats() 결과, userName: 카드에 넣을 이름
 */
export async function renderFlightCard({ maps, flights, data, stats, userName }) {
  const c = palette();
  try {            // 웹폰트가 준비된 뒤에 그린다 (못 불러와도 기본 글꼴로 그린다)
    await Promise.all([document.fonts.load(`500 100px ${c.num}`), document.fonts.load(`700 40px ${c.sans}`), document.fonts.load(`400 20px ${c.sans}`)]);
  } catch { /* 기본 글꼴 */ }

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';

  // 바탕 · 카드
  ctx.fillStyle = c.paper; ctx.fillRect(0, 0, W, H);
  ctx.beginPath(); ctx.roundRect(CARD.x, CARD.y, CARD.w, CARD.h, CARD.r);
  ctx.fillStyle = c.surface; ctx.fill();
  ctx.strokeStyle = c.border; ctx.lineWidth = 2; ctx.stroke();

  // ---- 머리: 발급일 · 이름 · 최다 출발 공항 ----
  const label = `500 21px ${c.sans}`;
  ctx.font = `600 21px ${c.sans}`; ctx.fillStyle = c.muted; ctx.textAlign = 'left';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
  ctx.fillText('BOARDING PASS', PAD, 122);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  drawRuns(ctx, RIGHT, 122, [{ text: '발급일  ', font: label, color: c.muted }, { text: fmtDate(todayIso()), font: `500 24px ${c.num}`, color: c.ink }], 'right');

  const top = data.airport(stats.topDeparture);
  ctx.font = label; ctx.fillStyle = c.muted; ctx.textAlign = 'left';
  ctx.fillText('탑승객', PAD, 196);
  ctx.textAlign = 'right';
  ctx.fillText('최다 출발 공항', RIGHT, 196);
  ctx.font = `700 78px ${c.sans}`; ctx.fillStyle = c.ink;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
  const codeW = ctx.measureText(stats.topDeparture || '—').width;
  ctx.fillText(stats.topDeparture || '—', RIGHT, 272);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  if (top) { ctx.font = `400 21px ${c.sans}`; ctx.fillStyle = c.muted; ctx.fillText(fit(ctx, top.name_ko || top.name, 420), RIGHT, 308); }
  ctx.textAlign = 'left';
  ctx.font = `700 58px ${c.sans}`; ctx.fillStyle = c.ink;
  ctx.fillText(fit(ctx, userName || '여행자', RIGHT - PAD - codeW - 48), PAD, 266);
  ctx.font = `400 21px ${c.sans}`; ctx.fillStyle = c.muted;
  const years = flights.map((f) => (f.date || '').slice(0, 4)).filter(Boolean).sort();
  ctx.fillText(years.length ? (years[0] === years[years.length - 1] ? `${years[0]}년의 비행` : `${years[0]} – ${years[years.length - 1]}년의 비행`) : '', PAD, 308);

  // ---- 지도 + 대권 경로 ----
  const mapBottom = drawMap(ctx, c, { maps, flights, data });

  // ---- 핵심 숫자 ----
  const laps = stats.totalKm / EARTH_ROUND;
  const lapText = laps >= 10 ? fmtInt(laps) : laps.toFixed(laps >= 1 ? 1 : 2).replace(/\.?0+$/, '') || '0';
  const y0 = mapBottom + 58;
  ctx.font = label; ctx.fillStyle = c.muted; ctx.textAlign = 'left';
  ctx.fillText('총 비행 거리', PAD, y0);
  drawRuns(ctx, PAD, y0 + 112, [
    { text: fmtInt(stats.totalKm), font: `400 124px ${c.num}`, color: c.ink },
    { text: ' km', font: `400 36px ${c.sans}`, color: c.muted },
  ]);
  drawRuns(ctx, RIGHT, y0 + 112, [
    { text: '지구 ', font: `500 30px ${c.sans}`, color: c.ink },
    { text: lapText, font: `500 46px ${c.num}`, color: c.ink },
    { text: '바퀴', font: `500 30px ${c.sans}`, color: c.ink },
  ], 'right');

  const days = Math.floor(stats.totalMin / 1440); const hours = Math.floor((stats.totalMin % 1440) / 60); const mins = stats.totalMin % 60;
  const n = (text) => ({ text, font: `400 46px ${c.num}`, color: c.ink });
  const u = (text) => ({ text, font: `400 22px ${c.sans}`, color: c.muted });
  const cells = [
    ['이동 횟수', [n(fmtInt(stats.count)), u(' 회')]],
    ['누적 비행시간', days ? [n(String(days)), u(' 일 '), n(String(hours)), u(' 시간')] : [n(String(hours)), u(' 시간 '), n(String(mins)), u(' 분')]],
    ['방문 공항', [n(fmtInt(stats.airportCount)), u(' 곳')]],
    ['이용 항공사', [n(fmtInt(stats.airlines.length)), u(' 곳')]],
  ];
  const colX = [PAD, PAD + 196, PAD + 196 + 318, PAD + 196 + 318 + 196];
  const y1 = y0 + 176;
  ctx.strokeStyle = c.border; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(PAD, y1 - 34); ctx.lineTo(RIGHT, y1 - 34); ctx.stroke();
  cells.forEach(([name, runs], i) => {
    ctx.font = `500 20px ${c.sans}`; ctx.fillStyle = c.muted; ctx.textAlign = 'left';
    ctx.fillText(name, colX[i], y1);
    drawRuns(ctx, colX[i], y1 + 54, runs);
  });

  // ---- 절취선: 점선 + 양쪽 반원 홈 ----
  ctx.setLineDash([10, 10]); ctx.strokeStyle = c.control; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(CARD.x + 34, TEAR_Y); ctx.lineTo(CARD.x + CARD.w - 34, TEAR_Y); ctx.stroke();
  ctx.setLineDash([]);
  [[CARD.x, -Math.PI / 2, Math.PI / 2], [CARD.x + CARD.w, Math.PI / 2, Math.PI * 1.5]].forEach(([x, a0, a1]) => {
    ctx.beginPath(); ctx.arc(x, TEAR_Y, 22, 0, Math.PI * 2); ctx.fillStyle = c.paper; ctx.fill();
    ctx.beginPath(); ctx.arc(x, TEAR_Y, 22, a0, a1); ctx.strokeStyle = c.border; ctx.lineWidth = 2; ctx.stroke();
  });

  // ---- 아래 조각: 앱 이름 + 장식 막대 ----
  ctx.textAlign = 'left';
  ctx.font = `700 32px ${c.sans}`; ctx.fillStyle = c.ink;
  ctx.fillText('여행 기록장', PAD, TEAR_Y + 84);
  ctx.font = `400 20px ${c.sans}`; ctx.fillStyle = c.muted;
  ctx.fillText([`${stats.count} FLIGHTS`, `${stats.airportCount} AIRPORTS`, stats.countries.length ? `${stats.countries.length} COUNTRIES` : null].filter(Boolean).join('  ·  '), PAD, TEAR_Y + 122);
  // 막대 무늬는 총 거리 숫자에서 만든다 (같은 기록이면 같은 무늬)
  let seed = stats.totalKm * 31 + stats.count * 7 + 17;
  let bx = RIGHT;
  ctx.fillStyle = c.ink;
  while (bx > RIGHT - 250) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const bw = 2 + (seed % 4) * 2;
    bx -= bw;
    ctx.fillRect(bx, TEAR_Y + 46, bw, 84);
    bx -= 3 + ((seed >> 4) % 3) * 2;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('이미지를 만들지 못했어요.'))), 'image/png');
  });
}

/**
 * 만든 이미지를 내보낸다. 터치 기기에서 파일 공유(Web Share API)가 되면 공유 시트, 아니면 내려받기.
 * 돌려주는 값: 'shared' | 'downloaded' | 'cancelled'
 */
export async function shareOrDownload(blob, filename = 'flight-log.png') {
  const file = new File([blob], filename, { type: 'image/png' });
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: '내 비행 기록' });
      return 'shared';
    } catch (err) {
      if (err.name === 'AbortError') return 'cancelled';       // 공유 창을 그냥 닫음
      console.warn('공유하지 못해 내려받기로 바꿉니다.', err);
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
