// 비행 기록 CSV 내보내기 · 가져오기. 가져오기는 바로 저장하지 않고 '계획'으로 돌려준다(미리보기 → 확인 → 저장).
//   { ready: [비행…], duplicates: n, skipped: [{ line, reason }], total }
// 같은 날 · 같은 출발 · 같은 도착 · 같은 편명이면 이미 있는 비행으로 보고 건너뛴다.
import { parseCsv } from '../lib/csv.js';
import { normalizeDate } from './csvImport.js';
import { haversineKm } from './flightData.js';

export const FLIGHT_CSV_HEAD = ['날짜', '출발', '도착', '항공사', '편명', '비행시간(분)', '거리(km)', '좌석', '메모'];

const SEAT = {
  economy: ['economy', '이코노미', '일반석'], premium: ['premium', '프리미엄', '프리미엄 이코노미'],
  business: ['business', '비즈니스'], first: ['first', '퍼스트', '일등석'],
};
const SEAT_KO = { economy: '이코노미', premium: '프리미엄 이코노미', business: '비즈니스', first: '퍼스트' };

const COLUMNS = {
  date: ['날짜', '비행일', '탑승일', '출발일'],
  dep: ['출발', '출발공항', '출발 공항'],
  arr: ['도착', '도착공항', '도착 공항'],
  airline: ['항공사', '항공사코드', '항공사 코드'],
  flightNo: ['편명'],
  durationMin: ['비행시간(분)', '비행시간', '비행 시간'],
  distanceKm: ['거리(km)', '거리'],
  seatClass: ['좌석', '좌석등급', '좌석 등급'],
  note: ['메모'],
};

const norm = (t) => String(t ?? '').trim();
const code = (t) => norm(t).replace(/\s+/g, '').toUpperCase();
export const flightDupKey = (f) => [f.date, f.dep, f.arr, code(f.flightNo)].join('|');

/** 비행 → CSV 한 줄 */
export const flightCsvRow = (f) => [f.date, f.dep, f.arr, f.airline || '', f.flightNo || '', f.durationMin ?? '', f.distanceKm || '', SEAT_KO[f.seatClass] || '', f.note || ''];

/** '125', '2:05', '2시간 5분', '2h 5m' → 분 (비어 있으면 null, 읽을 수 없으면 undefined) */
export function parseMinutes(v) {
  const t = norm(v);
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(\d{1,2})\s*(?::|시간|h)\s*(\d{1,2})?\s*(?:분|m)?$/i);
  return m ? Number(m[1]) * 60 + Number(m[2] || 0) : undefined;
}

/** data: loadFlightData() 결과 (공항 · 항공사 찾기), existing: 지금 비행 기록 */
export function planFlightImport(text, data, existing) {
  const rows = parseCsv(text);
  if (!rows.length) return { error: '파일이 비어 있어요.' };
  const header = rows[0].map(norm);
  const col = {};
  Object.entries(COLUMNS).forEach(([field, names]) => {
    const i = header.findIndex((hd) => names.includes(hd));
    if (i !== -1) col[field] = i;
  });
  if (col.date === undefined || col.dep === undefined || col.arr === undefined) {
    return { error: "첫 줄에 '날짜' · '출발' · '도착' 열이 있어야 해요. '비행 CSV 내려받기'로 받은 파일 형식에 맞춰 주세요." };
  }
  const get = (r, f) => (col[f] === undefined ? '' : norm(r[col[f]]));
  const seen = new Set(existing.map(flightDupKey));
  const ready = []; const skipped = []; let duplicates = 0;

  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    if (r.every((cell) => !norm(cell))) return;                       // 빈 줄
    const date = normalizeDate(get(r, 'date'));
    if (!date) { skipped.push({ line, reason: '날짜를 읽지 못했어요. 2025-05-03 처럼 적어 주세요.' }); return; }
    const dep = code(get(r, 'dep')); const arr = code(get(r, 'arr'));
    const a = data.airport(dep); const b = data.airport(arr);
    if (!a || !b) { skipped.push({ line, reason: `공항 코드 '${!a ? dep : arr}'를 찾지 못했어요. ICN 처럼 세 글자 코드로 적어 주세요.` }); return; }
    if (dep === arr) { skipped.push({ line, reason: '출발과 도착이 같은 공항이에요.' }); return; }
    const airline = code(get(r, 'airline'));
    if (airline && !/^[A-Z0-9]{2}$/.test(airline)) { skipped.push({ line, reason: `항공사는 KE 처럼 두 글자 코드로 적어 주세요 ('${airline}').` }); return; }
    const durationMin = parseMinutes(get(r, 'durationMin'));
    if (durationMin === undefined) { skipped.push({ line, reason: '비행시간을 읽지 못했어요. 125 (분) 또는 2:05 처럼 적어 주세요.' }); return; }
    const seatText = get(r, 'seatClass').toLowerCase();
    const seatClass = seatText ? Object.keys(SEAT).find((k) => SEAT[k].some((s) => s.toLowerCase() === seatText)) || '' : '';
    const typedKm = Number(get(r, 'distanceKm').replace(/[^\d]/g, '')) || 0;
    const flight = {
      date, dep, arr, airline, flightNo: code(get(r, 'flightNo')),
      durationMin: durationMin || null, distanceKm: typedKm || haversineKm(a, b),     // 거리를 안 적었으면 대권 거리로
      seatClass, note: get(r, 'note'),
    };
    const key = flightDupKey(flight);
    if (seen.has(key)) { duplicates += 1; return; }
    seen.add(key);
    ready.push(flight);
  });
  return { ready, duplicates, skipped, total: rows.length - 1 };
}
