// 탑승권 바코드 글자 → 비행 입력 '계획' (바로 저장하지 않는다: 미리보기 → 사용자 확인 → 저장).
// 비행 CSV 가져오기(flightCsv.js 의 planFlightImport)와 같은 규칙: 같은 날 · 같은 출발 · 같은 도착 · 같은 편명이면 이미 있는 비행.
//   { passengerName, legs: [{ flight, seatNumber, cabinCodeGuessed, duplicate, unknownAirport }] } 또는 { error }
// 개인정보: passengerName 은 '본인 탑승권이 맞는지' 화면에 보여 주기용. flight 에는 이름 · 예약번호가 들어가지 않는다.
import { parseBoardingPass } from './boardingPass.js';
import { haversineKm } from './flightData.js';
import { flightDupKey } from './flightCsv.js';

/** data: loadFlightData() 결과 (공항 찾기), existing: 지금 비행 기록, now: 연도 추정 기준(테스트용) */
export function planBoardingPass(raw, data, existing, { now = new Date() } = {}) {
  const parsed = parseBoardingPass(raw, { now });
  if (!parsed.ok) return { error: parsed.error };
  const seen = new Set((existing || []).map(flightDupKey));
  const legs = parsed.legs.map((leg) => {
    const a = data.airport(leg.flight.dep);
    const b = data.airport(leg.flight.arr);
    // 바코드에는 거리가 없다(0) → 두 공항 좌표로 대권 거리를 다시 계산한다
    const flight = { ...leg.flight, distanceKm: a && b ? haversineKm(a, b) : 0 };
    const key = flightDupKey(flight);
    const duplicate = seen.has(key);
    seen.add(key);
    return {
      flight,
      seatNumber: leg.seatNumber,
      cabinCodeGuessed: leg.cabinCodeGuessed,
      duplicate,
      unknownAirport: !a ? flight.dep : !b ? flight.arr : '',
    };
  });
  return { passengerName: parsed.passengerName, legs };
}

/**
 * 바코드 글자 여러 개(애플 지갑 .pkpasses 처럼 탑승권 여러 장) → 하나의 계획.
 *   하나도 못 읽으면 첫 오류를 돌려주고, 일부만 읽히면 읽힌 것만 모은다.
 *   여러 장에 같은 구간(같은 날 · 출발 · 도착 · 편명)이 겹치면 한 번만 남긴다.
 *   이름이 서로 다르면 ' · ' 로 이어 보여 준다 (본인 탑승권이 맞는지 확인용, 저장하지 않음).
 */
export function planBoardingPasses(raws, data, existing, opts = {}) {
  const list = (Array.isArray(raws) ? raws : [raws]).filter(Boolean);
  const plans = list.map((raw) => planBoardingPass(raw, data, existing, opts));
  const ok = plans.filter((p) => !p.error);
  if (!ok.length) return { error: plans[0]?.error || '탑승권 바코드를 찾지 못했어요.' };
  const names = [...new Set(ok.map((p) => p.passengerName).filter(Boolean))];
  const seen = new Set();
  const legs = [];
  for (const p of ok) {
    for (const leg of p.legs) {
      const key = flightDupKey(leg.flight);
      if (seen.has(key)) continue;
      seen.add(key);
      legs.push(leg);
    }
  }
  return { passengerName: names.join(' · '), legs };
}
