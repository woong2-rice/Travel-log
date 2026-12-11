// 수첩 > 환율. Frankfurter 공개 API (키 · 가입 없음, 무료): https://frankfurter.dev
// 기준 환율(여러 중앙은행 기준값)이라 은행 · 카드 환전값과는 조금 다르다 → 화면에 안내한다.
// 받은 값은 이 기기에 저장해 두고 6시간이 지나면 다시 받는다 (오프라인이면 마지막 값을 보여 준다).

const API = 'https://api.frankfurter.dev/v2/rates';
const KEY = 'travel-log-fx';
const MAX_AGE = 6 * 60 * 60 * 1000;

/** 통화: 이름 · 보여줄 단위(100엔처럼) */
export const CURRENCY = {
  JPY: { name: '일본 엔', unit: 100, unitLabel: '100엔' },
  USD: { name: '미국 달러', unit: 1, unitLabel: '1달러' },
  TWD: { name: '대만 달러', unit: 1, unitLabel: '1대만달러' },
  THB: { name: '태국 바트', unit: 1, unitLabel: '1바트' },
  VND: { name: '베트남 동', unit: 10000, unitLabel: '10,000동' },
  EUR: { name: '유로', unit: 1, unitLabel: '1유로' },
  CNY: { name: '중국 위안', unit: 1, unitLabel: '1위안' },
  PHP: { name: '필리핀 페소', unit: 1, unitLabel: '1페소' },
  MYR: { name: '말레이시아 링깃', unit: 1, unitLabel: '1링깃' },
  IDR: { name: '인도네시아 루피아', unit: 10000, unitLabel: '10,000루피아' },
  GBP: { name: '영국 파운드', unit: 1, unitLabel: '1파운드' },
  AUD: { name: '호주 달러', unit: 1, unitLabel: '1호주달러' },
  CAD: { name: '캐나다 달러', unit: 1, unitLabel: '1캐나다달러' },
  CHF: { name: '스위스 프랑', unit: 1, unitLabel: '1프랑' },
};

export const DEFAULT_CODES = ['JPY', 'USD', 'TWD', 'THB', 'VND', 'EUR', 'CNY'];

const EURO = ['프랑스', '독일', '이탈리아', '스페인', '네덜란드', '벨기에', '오스트리아', '포르투갈', '그리스', '아일랜드', '핀란드',
  '슬로바키아', '슬로베니아', '에스토니아', '라트비아', '리투아니아', '룩셈부르크', '몰타', '키프로스', '크로아티아'];
const BY_COUNTRY = {
  일본: 'JPY', 미국: 'USD', 대만: 'TWD', 태국: 'THB', 베트남: 'VND', 중국: 'CNY', 필리핀: 'PHP', 말레이시아: 'MYR',
  인도네시아: 'IDR', 영국: 'GBP', 호주: 'AUD', 캐나다: 'CAD', 스위스: 'CHF', ...Object.fromEntries(EURO.map((c) => [c, 'EUR'])),
};

/** 나라 이름(지도 데이터의 한국어 이름) → 통화 코드. 모르면 null */
export const currencyOf = (country) => BY_COUNTRY[country] || null;

function readCache() {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
}
function writeCache(v) {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 저장 못 해도 이번 화면에는 보인다 */ }
}

/**
 * 1원 = rate 외화. { date, rates: { JPY: 0.122, … }, fetchedAt, stale } 를 돌려준다.
 * 네트워크가 안 되면 마지막 값(stale: true), 그것도 없으면 null.
 */
export async function getRates({ force = false, fetchImpl = fetch } = {}) {
  const cached = readCache();
  if (!force && cached && Date.now() - cached.fetchedAt < MAX_AGE) return { ...cached, stale: false };
  try {
    const codes = Object.keys(CURRENCY).join(',');
    const res = await fetchImpl(`${API}?base=KRW&quotes=${codes}`);
    if (!res.ok) throw new Error(String(res.status));
    const list = await res.json();
    const rates = {}; let date = '';
    (Array.isArray(list) ? list : []).forEach((r) => {
      if (r && CURRENCY[r.quote] && Number(r.rate) > 0) { rates[r.quote] = Number(r.rate); date = r.date || date; }
    });
    if (!Object.keys(rates).length) throw new Error('empty');
    const v = { date, rates, fetchedAt: Date.now() };
    writeCache(v);
    return { ...v, stale: false };
  } catch {
    return cached ? { ...cached, stale: true } : null;
  }
}

/** 외화 단위(unit)당 원화 */
export const wonPer = (rates, code, unit = CURRENCY[code]?.unit || 1) => (rates?.[code] ? unit / rates[code] : null);
