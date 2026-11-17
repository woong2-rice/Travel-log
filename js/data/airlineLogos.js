// 항공사 로고: data/airline-logos.json 에 출처 · 이용 조건과 함께 적은 항공사만 로고를 쓰고, 나머지는 코드 배지.
// 로고는 각 항공사의 상표라 식별 목적으로만, 원본 그대로 보여준다.

const BASE = new URL('../../data/', import.meta.url);
let logos = null;          // code → { file, source, license }
let pending = null;

/** 로고 목록을 한 번 불러온다. 실패하면 로고 없이(코드 배지) 계속한다. */
export function loadAirlineLogos() {
  if (logos) return Promise.resolve(logos);
  pending ||= fetch(new URL('airline-logos.json', BASE))
    .then((res) => (res.ok ? res.json() : { logos: {} }))
    .catch(() => ({ logos: {} }))
    .then((j) => { logos = j.logos || {}; return logos; });
  return pending;
}

/** 로고 이미지 주소 (없거나 아직 안 불러왔으면 null) */
export function logoUrl(code) {
  const l = code && logos?.[code];
  return l?.file ? new URL(`airline-logos/${l.file}`, BASE).href : null;
}

/** 로고가 하나라도 있는가 (상표 고지를 보일지) */
export const hasAnyLogo = (codes) => codes.some((c) => logoUrl(c));
