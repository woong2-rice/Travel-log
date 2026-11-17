// 거주 국가(‘국내’의 기준). 기본은 대한민국(KR).
//   KR      : 국내 = 국내 지도(시·군·구) 기록, 해외 = 세계 지도 기록 — 지금까지와 똑같다.
//   그 밖의 나라 : 국내 = 세계 지도에서 그 나라 지역의 기록, 해외 = 나머지(국내 지도 기록은 '한국' 여행).
// 시·군·구 지도와 국내 세부 업적은 한국 데이터라 KR 일 때만 '국내'로 쓴다.
// 값은 이 기기(localStorage)와, 로그인했으면 계정(user_metadata.home_country)에 함께 둔다.
import { countryKo } from './flightData.js';

export const DEFAULT_HOME = 'KR';
export const KR_NAME = '대한민국';
const KEY = 'travel-log-v2-home';
const ISO = /^[A-Z]{2}$/;

export const isValidHome = (iso) => ISO.test(iso || '');
export const isKR = (iso) => !iso || iso === DEFAULT_HOME;

export function readHome() {
  try { const v = localStorage.getItem(KEY); return isValidHome(v) ? v : DEFAULT_HOME; } catch { return DEFAULT_HOME; }
}
export function writeHome(iso) {
  try { localStorage.setItem(KEY, iso); } catch { /* 저장 못 해도 이번 실행에는 적용된다 */ }
}

const squash = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');
let options = null;
/**
 * 고를 수 있는 나라: 세계 지도에 있는 나라 중 ISO 코드를 알 수 있는 곳 [{ iso, name }] (이름순).
 * name 은 세계 지도의 한글 나라 이름이라 판정에 그대로 쓴다.
 */
export function homeOptions(maps) {
  if (options) return options;
  const byName = new Map();
  maps.world.forEach((r) => { const n = maps.countryOf(r.id); if (n) byName.set(squash(n), n); });
  const found = new Map();
  for (let a = 65; a <= 90; a += 1) {
    for (let b = 65; b <= 90; b += 1) {
      const code = String.fromCharCode(a, b);
      const ko = countryKo(code);
      if (!ko || ko === code) continue;
      const name = byName.get(squash(ko));
      if (name && !found.has(name)) found.set(name, code);
    }
  }
  options = [...found].map(([name, iso]) => ({ iso, name })).sort((x, y) => x.name.localeCompare(y.name, 'ko'));
  return options;
}

/** ISO → 세계 지도의 나라 이름 ('JP' → '일본'). 모르는 코드면 null */
export function homeName(iso, maps) {
  if (isKR(iso)) return KR_NAME;
  return homeOptions(maps).find((o) => o.iso === iso)?.name || null;
}

/** 판정·통계에 넘기는 거주 국가 정보 { iso, name, kr } */
export function homeInfo(iso, maps) {
  const name = homeName(iso, maps);
  return name && !isKR(iso) ? { iso, name, kr: false } : { iso: DEFAULT_HOME, name: KR_NAME, kr: true };
}

/** 지도 범위 토글 이름: 한국 거주면 국내/해외, 아니면 한국(시·군·구 지도)/세계 */
export const scopeLabels = (iso) => (isKR(iso) ? { domestic: '국내', world: '해외' } : { domestic: '한국', world: '세계' });
