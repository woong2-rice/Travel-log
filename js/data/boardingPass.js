// 탑승권 바코드(IATA BCBP, 'M1'·'M2'…) 읽기.
// 바코드 사진에서 이 글자(raw 문자열)를 뽑아내는 부분(카메라 · ZXing 같은 바코드 읽기 라이브러리)은
// 아직 없다 — 조사 결과는 docs/탑승권-인식-조사.md 참고. 여기 있는 건 그 raw 문자열을
// 비행 입력 폼 칸(날짜 · 출발 · 도착 · 항공사 · 편명 · 좌석)으로 바꾸는 부분뿐이다.
// 다음 단계: BarcodeDetector(안드로이드) 또는 ZXing(아이폰 포함)으로 사진 → raw 문자열을 얻어
// parseBoardingPass() 에 넘기고, 돌아온 legs 를 '편명으로 지난 공항 채우기'처럼 입력 폼에 채운 뒤
// 사용자가 확인하고 저장하게 하면 된다 (연도 추정이 틀릴 수 있어 그대로 저장하면 안 된다).
//
// 개인정보 주의: passengerName · pnr 는 "본인 탑승권이 맞는지" 화면에 보여주기용일 뿐,
// 저장하거나 서버로 보내면 안 된다 (조사 문서의 방침).
//
// 형식(IATA Resolution 792, BCBP "M" 포맷) 한 글자씩 자리:
//   1 포맷 코드('M') · 2 구간 수 · 3-22 승객 이름(20) · 23 전자항공권 표시(1)
//   ↓ 첫 구간(유일 항목, 24자부터) — 이후 구간은 이름 없이 이 부분만 반복(37자)
//   PNR(7) · 출발공항(3) · 도착공항(3) · 항공사(3) · 편명(5) · 날짜-그해 몇 번째 날(3)
//   · 객실등급(1) · 좌석(4) · 체크인 번호(5) · 승객 상태(1) · 뒤따르는 조건부 항목 길이(2, 16진수)
const NAME_LEN = 20;
const UNIQUE_LEN = 60;   // 포맷코드+구간수(2) + 이름(20) + 전자항공권(1) + 공통 구간 필드(37)
const LEG_LEN = 37;      // PNR(7)+출발(3)+도착(3)+항공사(3)+편명(5)+날짜(3)+등급(1)+좌석(4)+체크인(5)+상태(1)+조건부길이(2)

// 객실등급(RBD) → 이 앱의 4단계. 항공사마다 쓰는 글자가 달라 어림짐작이다 — 폼에서 꼭 확인/수정하게 한다.
const CABIN_TO_SEAT_CLASS = {
  F: 'first', A: 'first', P: 'first',
  J: 'business', C: 'business', D: 'business', I: 'business', Z: 'business', R: 'business',
  W: 'premium', E: 'premium', S: 'premium',
  Y: 'economy', B: 'economy', H: 'economy', K: 'economy', L: 'economy', M: 'economy',
  N: 'economy', Q: 'economy', T: 'economy', V: 'economy', G: 'economy', U: 'economy', O: 'economy', X: 'economy',
};

const trimEnd = (s) => s.replace(/\s+$/, '');

/** 그해 며칠째(1~366) → YYYY-MM-DD. 윤년은 Date가 알아서 처리한다. */
function dayOfYearToDate(year, doy) {
  const d = new Date(Date.UTC(year, 0, 1));
  d.setUTCDate(d.getUTCDate() + (doy - 1));
  return d;
}

/** 바코드엔 연도가 없다 → '가장 가까운 지난 날짜'가 되는 연도를 고른다 (오늘 이후면 작년) */
function resolveYear(doy, now) {
  const year = now.getUTCFullYear();
  const today = new Date(Date.UTC(year, now.getUTCMonth(), now.getUTCDate()));
  return dayOfYearToDate(year, doy) <= today ? year : year - 1;
}

function formatDate(d) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** '0834 ' · ' 834A' → { number: '834', suffix: 'A' } (앞의 0은 지우고, 뒤에 붙는 운항 코드만 남김) */
function splitFlightNumber(field) {
  const m = field.match(/^(\d{1,4})\s*([A-Z]?)\s*$/);
  if (!m) return null;
  return { number: String(Number(m[1])), suffix: m[2] || '' };
}

/** '001A' → '1A' (좌석 줄의 앞자리 0을 지운다) */
function formatSeat(field) {
  const m = field.match(/^(\d{1,3})([A-Z])$/);
  return m ? `${Number(m[1])}${m[2]}` : trimEnd(field) || null;
}

/** 한 구간(37자, 이름·전자항공권 표시 없이)을 읽는다. offset 은 문자열 안에서 이 구간이 시작하는 자리 */
function parseLeg(raw, offset, { now }) {
  if (raw.length < offset + LEG_LEN) return { error: `구간 정보가 ${LEG_LEN}자보다 짧아요.` };
  const f = (start, len) => raw.slice(offset + start, offset + start + len);
  const pnr = trimEnd(f(0, 7));
  const dep = f(7, 3);
  const arr = f(10, 3);
  const carrier = trimEnd(f(13, 3)).toUpperCase();
  const flightNoRaw = f(16, 5);
  const doyRaw = f(21, 3);
  const cabin = f(24, 1).toUpperCase();
  const seatRaw = f(25, 4);
  const fieldSizeHex = f(35, 2);

  if (!/^[A-Z]{3}$/.test(dep) || !/^[A-Z]{3}$/.test(arr)) return { error: `출발·도착 공항 코드를 읽지 못했어요 ('${dep}'/'${arr}').` };
  const doy = Number(doyRaw);
  if (!doy || doy < 1 || doy > 366) return { error: `탑승 날짜(그 해 몇 번째 날)를 읽지 못했어요 ('${doyRaw}').` };
  const flightNum = splitFlightNumber(flightNoRaw);
  if (!flightNum) return { error: `편명을 읽지 못했어요 ('${flightNoRaw}').` };

  const year = resolveYear(doy, now);
  const date = formatDate(dayOfYearToDate(year, doy));
  const flightNo = carrier ? `${carrier}${flightNum.number}${flightNum.suffix}` : `${flightNum.number}${flightNum.suffix}`;
  const fieldSize = /^[0-9A-F]{2}$/i.test(fieldSizeHex) ? parseInt(fieldSizeHex, 16) : 0;

  return {
    nextOffset: offset + LEG_LEN + fieldSize,
    pnr,
    flight: {
      date, dep, arr, airline: carrier || '', flightNo,
      durationMin: null, distanceKm: 0,
      seatClass: CABIN_TO_SEAT_CLASS[cabin] || '',
      note: '',
    },
    seatNumber: formatSeat(seatRaw),
    cabinCodeGuessed: Boolean(CABIN_TO_SEAT_CLASS[cabin]),
  };
}

/**
 * 탑승권 바코드가 담은 raw 문자열(PDF417/Aztec 등에서 바코드 읽기 라이브러리로 얻은 그대로) → 비행 구간들.
 * 성공: { ok: true, passengerName, legs: [{ flight, seatNumber, cabinCodeGuessed }, …] }
 *   - flight 는 그대로 flightCsv.js 의 비행 한 건과 같은 모양(date·dep·arr·airline·flightNo·seatClass…)이라
 *     거리(distanceKm)는 0으로 두고, 공항 데이터를 가진 쪽(화면)에서 haversineKm 로 채우면 된다.
 *   - seatClass 는 어림짐작(cabinCodeGuessed=false 면 더 불확실)이라 폼에서 사용자 확인이 필요하다.
 *   - 날짜는 '그 해 몇 번째 날'만 있어 가장 가까운 지난 날짜로 연도를 추정했다 — 폼에서 확인하게 한다.
 * 실패: { ok: false, error }
 * now 는 테스트용 주입(기본은 현재 시각).
 */
export function parseBoardingPass(raw, { now = new Date() } = {}) {
  const t = String(raw ?? '').trim().replace(/[\r\n]+/g, '');
  if (!t) return { ok: false, error: '빈 바코드예요.' };
  if (t[0] !== 'M') return { ok: false, error: '탑승권 바코드(IATA BCBP) 형식이 아니에요.' };
  const legCount = Number(t[1]);
  if (!legCount || legCount < 1 || legCount > 9) return { ok: false, error: '구간 수를 읽지 못했어요.' };
  if (t.length < UNIQUE_LEN) return { ok: false, error: '바코드 글자 수가 너무 짧아요.' };

  const passengerName = trimEnd(t.slice(2, 2 + NAME_LEN)).replace(/\s+/g, ' ');
  if (!passengerName) return { ok: false, error: '승객 이름을 읽지 못했어요.' };

  const legs = [];
  let offset = 2 + NAME_LEN + 1; // 이름(20) + 전자항공권 표시(1) 다음부터 첫 구간
  for (let i = 0; i < legCount; i += 1) {
    const leg = parseLeg(t, offset, { now });
    if (leg.error) {
      if (i === 0) return { ok: false, error: leg.error };
      break; // 뒤 구간이 깨져 있으면 읽은 만큼만 돌려준다 (전부 버리지 않음)
    }
    legs.push({ flight: leg.flight, seatNumber: leg.seatNumber, cabinCodeGuessed: leg.cabinCodeGuessed });
    offset = leg.nextOffset;
    if (offset > t.length) break;
  }
  if (!legs.length) return { ok: false, error: '구간 정보를 하나도 읽지 못했어요.' };
  return { ok: true, passengerName, legs };
}
