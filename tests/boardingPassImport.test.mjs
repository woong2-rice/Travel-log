// 탑승권 → 비행 입력 계획(거리 다시 계산 · 중복 검사) + 사진 → 바코드 글자 단위 테스트. 저장소 루트에서:
//   node --test tests/boardingPassImport.test.mjs
// 바코드 읽기 테스트는 node 에 @zxing/library 가 깔려 있을 때만 돈다 (앱은 CDN 에서 받는다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { planBoardingPass } from '../js/data/boardingPassImport.js';
import { toLuminance, rotateLuminance, decodePixels } from '../js/lib/barcode.js';

const airports = JSON.parse(readFileSync(new URL('../data/airports.json', import.meta.url), 'utf8'));
const airportBy = new Map(airports.map((a) => [a.iata, a]));
const data = { airport: (c) => airportBy.get(c) || null };
const NOW = new Date('2026-12-08T00:00:00Z');
const M1 = 'M1KIM/MINSU           EABC123 ICNNRTKE 0703 093Y012A0001 100';
const M2 = 'M2LASTNAME/FIRSTNAME  EABC123 YULFRAAC 0834 226F001A0025 100DEF456 FRAGVALH 3664 227C012C0002 100';

test('거리는 두 공항 좌표로 다시 계산한다 (바코드에는 0)', () => {
  const plan = planBoardingPass(M1, data, [], { now: NOW });
  assert.equal(plan.legs.length, 1);
  const { flight } = plan.legs[0];
  assert.equal(flight.dep, 'ICN'); assert.equal(flight.arr, 'NRT'); assert.equal(flight.flightNo, 'KE703');
  assert.ok(flight.distanceKm > 1100 && flight.distanceKm < 1400, `ICN-NRT 거리 ${flight.distanceKm}`);
  assert.equal(plan.legs[0].duplicate, false);
  assert.equal(plan.legs[0].unknownAirport, '');
});

test('이름 · 예약번호는 비행 기록에 들어가지 않는다 (이름은 확인용으로만)', () => {
  const plan = planBoardingPass(M1, data, [], { now: NOW });
  assert.equal(plan.passengerName, 'KIM/MINSU');
  const text = JSON.stringify(plan.legs.map((l) => l.flight));
  assert.ok(!text.includes('KIM'), '이름이 비행 기록에 들어가면 안 된다');
  assert.ok(!text.includes('ABC123'), '예약번호가 비행 기록에 들어가면 안 된다');
});

test('여러 구간: 이미 있는 비행은 duplicate 로 표시한다 (flightDupKey 재사용)', () => {
  const first = planBoardingPass(M2, data, [], { now: NOW }).legs[0].flight;
  const plan = planBoardingPass(M2, data, [{ date: first.date, dep: 'YUL', arr: 'FRA', flightNo: 'ac 834' }], { now: NOW });
  assert.equal(plan.legs.length, 2);
  assert.equal(plan.legs[0].duplicate, true);
  assert.equal(plan.legs[1].duplicate, false);
  assert.ok(plan.legs[1].flight.distanceKm > 300);
});

test('공항 목록에 없는 코드는 거리 0 + unknownAirport 로 알린다', () => {
  const plan = planBoardingPass(M1.replace('ICNNRT', 'ICNZZZ'), data, [], { now: NOW });
  assert.equal(plan.legs[0].unknownAirport, 'ZZZ');
  assert.equal(plan.legs[0].flight.distanceKm, 0);
});

test('탑승권이 아니면 오류를 돌려준다', () => {
  assert.ok(planBoardingPass('hello', data, [], { now: NOW }).error);
});

test('밝기 변환 · 90도 회전', () => {
  const img = { width: 2, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]) };
  const lum = toLuminance(img);
  assert.deepEqual([...lum], [255, 0]);
  assert.deepEqual([...rotateLuminance(lum, 2, 1)], [255, 0]);   // 1×2 로 세워진다
  const sq = new Uint8ClampedArray([1, 2, 3, 4]);                // 2×2: [1 2 / 3 4] → [3 1 / 4 2]
  assert.deepEqual([...rotateLuminance(sq, 2, 2)], [3, 1, 4, 2]);
});

// ---- 실제 바코드 읽기 (ZXing 이 있을 때만) ----
let zx = null;
try { zx = createRequire(import.meta.url)('@zxing/library'); } catch { /* 없으면 건너뜀 */ }

/** ZXing 으로 Aztec 바코드를 그려 RGBA 픽셀로 만든다 (scale 배 확대 + 여백) */
function renderAztec(text, scale = 4, quiet = 8) {
  const m = zx.AztecEncoder.encode(new TextEncoder().encode(text), 33, 0).getMatrix();
  const w = (m.getWidth() + quiet * 2) * scale; const hgt = (m.getHeight() + quiet * 2) * scale;
  const px = new Uint8ClampedArray(w * hgt * 4).fill(255);
  for (let y = 0; y < m.getHeight(); y += 1) {
    for (let x = 0; x < m.getWidth(); x += 1) {
      if (!m.get(x, y)) continue;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const p = (((y + quiet) * scale + dy) * w + (x + quiet) * scale + dx) * 4;
          px[p] = 0; px[p + 1] = 0; px[p + 2] = 0;
        }
      }
    }
  }
  return { data: px, width: w, height: hgt };
}

test('사진 픽셀 → 바코드 글자 → 비행 계획 (Aztec)', { skip: !zx && '@zxing/library 없음' }, () => {
  const raw = decodePixels(zx, renderAztec(M1));
  assert.equal(raw, M1);
  assert.equal(planBoardingPass(raw, data, [], { now: NOW }).legs[0].flight.flightNo, 'KE703');
});

test('바코드가 없는 사진은 null', { skip: !zx && '@zxing/library 없음' }, () => {
  const blank = { data: new Uint8ClampedArray(60 * 60 * 4).fill(255), width: 60, height: 60 };
  assert.equal(decodePixels(zx, blank), null);
});
