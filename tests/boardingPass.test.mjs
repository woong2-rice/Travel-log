// 탑승권 바코드(IATA BCBP) 읽기 단위 테스트. 저장소 루트에서:  node --test tests/boardingPass.test.mjs
// 테스트 문자열 두 개는 IATA BCBP 구현 안내서에 실린 예시(M1 한 구간 · M2 두 구간)이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBoardingPass } from '../js/data/boardingPass.js';

const NOW = new Date('2026-12-08T00:00:00Z');
const M1 = 'M1DESMARAIS/LUC       EABC123 YULFRAAC 0834 326J001A0025 100';
const M2 = 'M2LASTNAME/FIRSTNAME  EABC123 YULFRAAC 0834 226F001A0025 100DEF456 FRAGVALH 3664 227C012C0002 100';

test('M1(한 구간): 이름 · 공항 · 편명 · 좌석 · 등급을 읽는다', () => {
  const r = parseBoardingPass(M1, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.passengerName, 'DESMARAIS/LUC');
  assert.equal(r.legs.length, 1);
  const { flight, seatNumber } = r.legs[0];
  assert.equal(flight.dep, 'YUL'); assert.equal(flight.arr, 'FRA');
  assert.equal(flight.airline, 'AC'); assert.equal(flight.flightNo, 'AC834');
  assert.equal(flight.seatClass, 'business');      // 등급 코드 J
  assert.equal(seatNumber, '1A');
  assert.equal(flight.date, '2026-11-22');          // 326번째 날, 올해 안(지난 날짜)이라 올해로
});

test('M2(두 구간): 구간마다 공항 · 편명 · 날짜 · 좌석을 따로 읽는다', () => {
  const r = parseBoardingPass(M2, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.legs.length, 2);
  assert.equal(r.legs[0].flight.flightNo, 'AC834');
  assert.equal(r.legs[0].flight.seatClass, 'first');  // 등급 코드 F
  assert.equal(r.legs[1].flight.dep, 'FRA'); assert.equal(r.legs[1].flight.arr, 'GVA');
  assert.equal(r.legs[1].flight.flightNo, 'LH3664');
  assert.equal(r.legs[1].flight.seatClass, 'business'); // 등급 코드 C
  assert.equal(r.legs[1].seatNumber, '12C');
  assert.ok(r.legs[1].flight.date > r.legs[0].flight.date);
});

test('연도 추정: 날짜가 올해 안에서 아직 안 왔으면 작년으로 (가장 가까운 지난 날짜)', () => {
  // NOW = 2026-12-08(그 해 342번째 날). 326번째 날(11/22)은 이미 지났으니 올해,
  // 346번째 날(12/12)은 아직 안 왔으니 작년(2025-12-12)으로 추정해야 한다.
  const future = M1.replace('326', '346');
  const r = parseBoardingPass(future, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.legs[0].flight.date, '2025-12-12');
});

test('빈 문자열 · M 으로 시작 안 함 · 너무 짧음 · 구간 수 0 은 실패와 이유를 돌려준다', () => {
  assert.equal(parseBoardingPass('').ok, false);
  assert.equal(parseBoardingPass('   ').ok, false);
  assert.equal(parseBoardingPass('XYZ123').ok, false);
  assert.equal(parseBoardingPass('M0').ok, false);
  assert.equal(parseBoardingPass('M1너무짧음').ok, false);
});

test('모르는 등급 코드는 seatClass 를 빈 값으로 둔다 (폼에서 고르게)', () => {
  const unknown = M1.slice(0, 47) + '9' + M1.slice(48); // 48번째 자리(등급)를 알파벳이 아닌 코드로
  const r = parseBoardingPass(unknown, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.legs[0].flight.seatClass, '');
  assert.equal(r.legs[0].cabinCodeGuessed, false);
});

test('두 번째 구간이 깨져 있으면, 읽은 첫 구간만이라도 돌려준다', () => {
  const broken = M2.slice(0, 60) + '###broken###';   // 60 = 첫 구간까지(이름+전자항공권+공통 구간 필드)
  const r = parseBoardingPass(broken, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.legs.length, 1);
  assert.equal(r.legs[0].flight.flightNo, 'AC834');
});

test('승객 이름이 없으면 실패', () => {
  const noName = 'M1' + ' '.repeat(20) + M1.slice(22);
  assert.equal(parseBoardingPass(noName, { now: NOW }).ok, false);
});
