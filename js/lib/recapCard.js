// 결산 공유 카드 (1080×1350 PNG): 국내 지도 · 세계 지도 · 올해 결산 · 전체 결산 · 여행 영수증, 바탕 그림이 있으면 계절 엽서.
// 이 기기의 캔버스에서 기록의 숫자와 지도만으로 그린다. 사진 · 비용 · 동행 이름 · 메모 · 이메일은 넣지 않는다
// (사진은 본인만 볼 수 있는 저장 공간에 있고, 카드는 남에게 보내는 것이라 섞지 않는다).
// 계절 엽서만 예외로, 사용자가 그때마다 직접 켰을 때 그 여행의 사진 한 장을 얹는다.
import { regionCounts, progress, computeStats } from '../data/store.js';
import { receiptData } from '../data/receipt.js';
import { stampSrc } from '../data/stamps.js';
import { postcardSrc } from '../data/postcards.js';
import { POSTCARD_MONTHS } from '../data/postcardFiles.js';
import { palette, drawRuns, fit } from './flightCard.js';
import { fmtInt, fmtDate, todayIso, daysOf } from './format.js';

const W = 1080;
const H = 1350;
const PAD = 84;
const RIGHT = W - PAD;
const INNER = RIGHT - PAD;

export const RECAP_CARDS = [
  { id: 'domestic', label: '국내 지도' },
  { id: 'world', label: '세계 지도' },
  { id: 'year', label: '올해 결산' },
  { id: 'all', label: '전체 결산' },
  { id: 'receipt', label: '여행 영수증' },
  ...(POSTCARD_MONTHS.length ? [{ id: 'postcard', label: '계절 엽서' }] : []),   // 바탕 그림이 들어오기 전에는 나오지 않는다
];

/** 카드에 넣을 숫자 (그리기와 나눠 테스트한다) */
export function recapData(type, { entries, maps, home }) {
  const visitedAll = entries.filter((e) => e.status === 'visited');
  const thisYear = todayIso().slice(0, 4);
  const yearsWithTrips = visitedAll.map((e) => (e.startDate || '').slice(0, 4)).filter((y) => y && y <= thisYear).sort();
  // 올해 여행이 아직 없으면(1월 초 등) 가장 최근 해를 결산한다
  const year = yearsWithTrips.includes(thisYear) ? thisYear : yearsWithTrips[yearsWithTrips.length - 1] || thisYear;
  const visited = type === 'year' || type === 'receipt' ? visitedAll.filter((e) => (e.startDate || '').startsWith(year)) : visitedAll;
  const stats = computeStats(visited, maps, home);
  const scope = type === 'world' ? 'world' : 'domestic';
  const inScope = stats.topRegions.filter((r) => r.scope === scope);
  const months = Array(12).fill(0);
  if (type === 'year') visited.forEach((e) => { months[Number(e.startDate.slice(5, 7)) - 1] += 1; });
  return {
    type, year, visited, stats, months,
    domestic: progress(visited, 'domestic', maps),
    world: progress(visited, 'world', maps),
    days: visited.reduce((sum, e) => sum + daysOf(e), 0),
    top: (type === 'domestic' || type === 'world' ? inScope : stats.topRegions)
      .map((r) => ({ name: maps.label(r.scope, r.regionId, r.regionName).name, count: r.count })),
  };
}

/** 칠하기 단계 색: 화면 지도와 같은 CSS 변수를 브라우저가 계산한 값으로 읽는다 */
function visitColors() {
  const probe = document.createElement('i');
  document.body.append(probe);
  const colors = Array.from({ length: 10 }, (_, i) => { probe.style.color = `var(--visit-${i + 1})`; return getComputedStyle(probe).color; });
  probe.remove();
  return colors;
}

/** 칠한 곳이 한쪽에 몰려 있으면(일본만 다녀옴 등) 그쪽으로 당긴 범위. 너무 좁혀 어딘지 모르게 되지는 않게 한다 */
function closeUp([vx, vy, vw, vh], boxes, ratio) {
  if (!boxes.length) return [vx, vy, vw, vh];
  const x0 = Math.min(...boxes.map((b) => b.x)); const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y0 = Math.min(...boxes.map((b) => b.y)); const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const w = Math.max((x1 - x0) * 1.5, (y1 - y0) * 1.5 * ratio, vw * 0.24);
  const h = w / ratio;
  if (w >= vw || h >= vh) return [vx, vy, vw, vh];
  return [Math.min(Math.max((x0 + x1 - w) / 2, vx), vx + vw - w), Math.min(Math.max((y0 + y1 - h) / 2, vy), vy + vh - h), w, h];
}

/** 지도를 상자 안에 맞춰 그린다. close: 칠한 곳 쪽으로 당긴다 */
function drawMap(ctx, c, { maps, scope, entries, x, y, w, h, close = false }) {
  const counts = regionCounts(entries, scope);
  const full = maps.viewBox[scope].split(' ').map(Number);
  const boxes = [...counts].filter(([, n]) => n.visited).map(([id]) => maps.bbox(scope, id)).filter(Boolean);
  const [vx, vy, vw, vh] = close ? closeUp(full, boxes, w / h) : full;
  const k = Math.min(w / vw, h / vh);
  const colors = visitColors();
  const line = getComputedStyle(document.documentElement).getPropertyValue('--border-line').trim() || c.surface;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.translate(x + (w - vw * k) / 2 - vx * k, y + (h - vh * k) / 2 - vy * k);
  ctx.scale(k, k);
  ctx.lineJoin = 'round';
  for (const r of scope === 'world' ? maps.world : maps.kr) {
    const n = counts.get(r.id)?.visited || 0;
    const p = new Path2D(r.d);
    ctx.fillStyle = n ? colors[Math.min(n, 10) - 1] : c.land;
    ctx.fill(p);
    ctx.lineWidth = 0.8 / k; ctx.strokeStyle = c.landLine; ctx.stroke(p);
  }
  ctx.lineWidth = 1.8 / k; ctx.strokeStyle = line;
  for (const o of (scope === 'world' ? maps.outlines : maps.krOutlines) || []) ctx.stroke(new Path2D(o.d));
  ctx.restore();
}

function text(ctx, value, x, y, font, color, align = 'left', maxWidth = 0) {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align;
  ctx.fillText(maxWidth ? fit(ctx, value, maxWidth) : value, x, y);
}

/** 숫자 칸 여러 개를 같은 너비로 나란히. cells: [이름, 숫자, 단위] */
function numberRow(ctx, c, y, cells) {
  ctx.strokeStyle = c.border; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(RIGHT, y); ctx.stroke();
  cells.forEach(([name, value, unit], i) => {
    const x = PAD + (INNER / cells.length) * i;
    text(ctx, name, x, y + 50, `500 24px ${c.sans}`, c.muted);
    drawRuns(ctx, x, y + 116, [
      { text: value, font: `400 58px ${c.num}`, color: c.ink }, { text: ` ${unit}`, font: `400 25px ${c.sans}`, color: c.muted },
    ]);
  });
}

/** 막대그래프: 값이 있는 막대에만 숫자를 단다 */
function columns(ctx, c, { x, y, w, h, data }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = w / data.length;
  const bw = Math.min(52, step * 0.56);
  data.forEach((d, i) => {
    const cx = x + step * (i + 0.5);
    const bh = d.value ? Math.max(6, (h - 74) * (d.value / max)) : 0;
    ctx.fillStyle = c.accent;
    ctx.beginPath(); ctx.roundRect(cx - bw / 2, y + h - 40 - bh, bw, bh, [6, 6, 0, 0]); ctx.fill();
    if (d.value) text(ctx, String(d.value), cx, y + h - 52 - bh, `400 27px ${c.num}`, c.ink, 'center');
    text(ctx, d.label, cx, y + h - 4, `400 22px ${c.sans}`, c.muted, 'center');
  });
  ctx.strokeStyle = c.control; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y + h - 40); ctx.lineTo(x + w, y + h - 40); ctx.stroke();
}

const topLine = (top, n = 3) => top.slice(0, n).map((r) => (r.count > 1 ? `${r.name} ${r.count}번` : r.name)).join('  ·  ');

const DRAW = {
  domestic(ctx, c, d, maps) {
    drawMap(ctx, c, { maps, scope: 'domestic', entries: d.visited, x: PAD, y: 250, w: INNER, h: 690 });
    numberRow(ctx, c, 970, [['칠한 시·군·구', `${d.domestic.done}`, `/ ${d.domestic.total}곳`], ['국내 여행', fmtInt(d.visited.filter((e) => regionCounts([e], 'domestic').size).length), '번']]);
    text(ctx, topLine(d.top) || '아직 칠한 곳이 없어요', PAD, 1160, `500 28px ${c.sans}`, c.ink, 'left', INNER);
  },
  world(ctx, c, d, maps) {
    drawMap(ctx, c, { maps, scope: 'world', entries: d.visited, x: PAD, y: 230, w: INNER, h: 580, close: true });
    numberRow(ctx, c, 850, [['다녀온 나라', `${d.world.done}`, '개 나라'], ['해외 여행', fmtInt(d.visited.filter((e) => regionCounts([e], 'world').size).length), '번']]);
    text(ctx, '많이 간 곳', PAD, 1050, `500 24px ${c.sans}`, c.muted);
    const rows = d.top.slice(0, 2);
    if (!rows.length) text(ctx, '아직 칠한 곳이 없어요', PAD, 1100, `500 30px ${c.sans}`, c.ink);
    rows.forEach((r, i) => {
      text(ctx, r.name, PAD, 1100 + i * 52, `600 32px ${c.sans}`, c.ink, 'left', INNER - 160);
      text(ctx, `${r.count}번`, RIGHT, 1100 + i * 52, `400 28px ${c.sans}`, c.muted, 'right');
    });
  },
  year(ctx, c, d, maps) {
    drawRuns(ctx, PAD, 440, [{ text: fmtInt(d.stats.tripCount), font: `400 210px ${c.num}`, color: c.ink }, { text: ' 번 떠났어요', font: `600 40px ${c.sans}`, color: c.ink }]);
    drawMap(ctx, c, { maps, scope: 'domestic', entries: d.visited, x: 700, y: 210, w: 296, h: 400 });
    text(ctx, topLine(d.top), PAD, 540, `500 28px ${c.sans}`, c.muted, 'left', 580);
    columns(ctx, c, { x: PAD, y: 640, w: INNER, h: 320, data: d.months.map((value, i) => ({ value, label: `${i + 1}월` })) });
    numberRow(ctx, c, 1020, [['여행한 날', fmtInt(d.days), '일'], ['시·군·구', String(d.domestic.done), '곳'], ['해외', String(d.world.done), '개 나라']]);
  },
  all(ctx, c, d, maps) {
    drawRuns(ctx, PAD, 400, [{ text: fmtInt(d.stats.tripCount), font: `400 190px ${c.num}`, color: c.ink }, { text: ' 번의 여행', font: `600 40px ${c.sans}`, color: c.ink }]);
    drawMap(ctx, c, { maps, scope: 'domestic', entries: d.visited, x: PAD, y: 460, w: 300, h: 330 });
    drawMap(ctx, c, { maps, scope: 'world', entries: d.visited, x: 420, y: 480, w: RIGHT - 420, h: 290, close: true });
    const years = d.stats.yearList.slice(-10);
    columns(ctx, c, { x: PAD, y: 810, w: INNER, h: 220, data: years.map((y) => ({ value: y.count, label: y.year })) });
    numberRow(ctx, c, 1065, [['여행한 날', fmtInt(d.days), '일'], ['시·군·구', String(d.domestic.done), `/ ${d.domestic.total}곳`], ['해외', String(d.world.done), '개 나라']]);
  },
};

// ---------------------------------------------------------------- 여행 영수증 (뮤즈 시안 3안)
const RECEIPT_RED = '#8f4434';          // 도장 그림의 붉은색
const BARS = '4231342132124132213143122314213';   // 막대 · 틈 너비를 번갈아. 모양일 뿐 읽히는 값은 없다

const loadImage = (src) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);     // 오프라인이라 못 받은 도장은 이름만 적는다
  img.src = src;
});

async function drawReceipt(ctx, c, d, { maps, home }) {
  const { rows, stamps } = receiptData(d.visited, maps, home);
  const shown = stamps.slice(0, 4);
  const images = await Promise.all(shown.map((s) => loadImage(stampSrc(s))));
  const rule = (y, color, width) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(RIGHT, y); ctx.stroke(); };

  text(ctx, '한 해 여행 영수증', W / 2, 150, `800 54px ${c.sans}`, c.ink, 'center');
  text(ctx, `${d.year}년  ·  여행 ${fmtInt(d.stats.tripCount)}번`, W / 2, 202, `400 28px ${c.sans}`, c.muted, 'center');
  rule(242, c.control, 3);

  const step = shown.length ? 90 : 136;  // 도장이 없으면 줄 사이를 벌려 자리를 채운다
  rows.forEach(([name, value], i) => {
    const y = 242 + step * i;
    text(ctx, name, PAD, y + step / 2 + 14, `400 34px ${c.sans}`, c.muted);
    text(ctx, value, RIGHT, y + step / 2 + 14, `700 38px ${c.sans}`, c.ink, 'right', INNER - 300);
    rule(y + step, c.border, 2);
  });

  const size = 180;
  const gap = (INNER - size * 4) / 3;
  const left = (W - size * shown.length - gap * (shown.length - 1)) / 2;
  shown.forEach((s, i) => {
    const x = left + (size + gap) * i;
    if (images[i]) ctx.drawImage(images[i], x, 732, size, size);
    text(ctx, s.name, x + size / 2, 948, `500 26px ${c.sans}`, c.muted, 'center');
  });

  text(ctx, '합계: 또 가고 싶은 마음', W / 2, 1040, `700 38px ${c.sans}`, RECEIPT_RED, 'center');
  const unit = 5;
  let x = (W - [...BARS].reduce((sum, n) => sum + Number(n), 0) * unit) / 2;
  ctx.fillStyle = c.ink;
  [...BARS].forEach((n, i) => { if (i % 2 === 0) ctx.fillRect(x, 1076, n * unit, 84); x += n * unit; });
}

// ---------------------------------------------------------------- 계절 엽서
/** 너비에 맞춰 띄어쓰기에서 나눈 두 줄까지. 그래도 넘치면 끝을 줄인다 */
function twoLines(ctx, value, maxWidth) {
  const words = value.split(' ');
  let first = words.shift();
  while (words.length && ctx.measureText(`${first} ${words[0]}`).width <= maxWidth) first += ` ${words.shift()}`;
  return [fit(ctx, first, maxWidth), ...(words.length ? [fit(ctx, words.join(' '), maxWidth)] : [])];
}

/** postcard: { month, place, when, line, photo } — photo 는 이 기기에 받아 둔 사진 주소(blob:) 또는 null */
async function drawPostcard(ctx, c, { month, place, when, line, photo }) {
  const [art, pic] = await Promise.all([loadImage(postcardSrc(month)), photo ? loadImage(photo) : null]);
  const x = 32; const w = W - 64; const h = Math.round(w * 2 / 3);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, 32, w, h, [40, 40, 0, 0]); ctx.clip();
  ctx.fillStyle = c.raised; ctx.fillRect(x, 32, w, h);
  if (art) ctx.drawImage(art, x, 32, w, h);
  ctx.restore();
  if (pic) {                                       // 바탕 가운데의 빈 자리에, 흰 테두리를 두른 사진
    const k = Math.min(560 / pic.naturalWidth, 400 / pic.naturalHeight);
    const pw = pic.naturalWidth * k; const ph = pic.naturalHeight * k;
    const px = (W - pw) / 2; const py = 32 + (h - ph) / 2;
    ctx.fillStyle = '#fff'; ctx.fillRect(px - 14, py - 14, pw + 28, ph + 28);
    ctx.drawImage(pic, px, py, pw, ph);
  }
  const top = 32 + h;
  text(ctx, place, PAD, top + 118, `800 60px ${c.sans}`, c.ink, 'left', INNER);
  text(ctx, when, PAD, top + 174, `400 30px ${c.sans}`, c.muted, 'left', INNER);
  if (line) {
    ctx.font = `600 40px ${c.sans}`;
    twoLines(ctx, line, INNER).forEach((t, i) => text(ctx, t, PAD, top + 292 + i * 58, `600 40px ${c.sans}`, c.ink));
  }
}

function heading(d) {
  if (d.type === 'domestic') return '내가 칠한 대한민국';
  if (d.type === 'world') return '내가 칠한 세계';
  if (d.type === 'year') return `${d.year}년 여행 결산`;
  const first = d.stats.yearList[0]?.year;
  return first && first !== d.stats.thisYear ? `${first} – ${d.stats.thisYear} 여행 결산` : '내 여행 인생 결산';
}

/** 카드를 그려 PNG Blob 으로 돌려준다. sample: 예시 기록이면 카드에도 그렇게 적는다 */
export async function renderRecapCard(type, { maps, entries, home, sample = false, postcard = null }) {
  const c = palette();
  try {
    await Promise.all([document.fonts.load(`400 100px ${c.num}`), document.fonts.load(`800 60px ${c.sans}`, '여행'), document.fonts.load(`500 24px ${c.sans}`, '여행')]);
  } catch { /* 기본 글꼴 */ }
  const d = type === 'postcard' ? null : recapData(type, { entries, maps, home });
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = c.paper; ctx.fillRect(0, 0, W, H);
  ctx.beginPath(); ctx.roundRect(32, 32, W - 64, H - 64, 40); ctx.fillStyle = c.surface; ctx.fill();

  if (type === 'postcard') await drawPostcard(ctx, c, postcard);
  else if (type === 'receipt') await drawReceipt(ctx, c, d, { maps, home });
  else {
    text(ctx, heading(d), PAD, 162, `800 60px ${c.sans}`, c.ink, 'left', INNER);
    DRAW[type](ctx, c, d, maps);
  }
  text(ctx, '여행 기록장', PAD, 1262, `700 28px ${c.sans}`, c.ink);
  text(ctx, sample ? '예시 기록으로 만든 카드' : fmtDate(todayIso()), RIGHT, 1262, `400 24px ${c.sans}`, c.muted, 'right');

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('이미지를 만들지 못했어요.'))), 'image/png');
  });
}
