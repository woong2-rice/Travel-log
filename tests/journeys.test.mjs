// 다른 이동수단 기록(기차 · 버스 · 자동차 · 배) 단위 테스트. 저장소 루트에서:  node --test tests/journeys.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkJourney, journeyDupKey, placeSuggestions, journeyGroups, journeyStats, modeInfo, MODES } from '../js/data/journeys.js';
import { rowToJourney, journeyToRow } from '../js/data/api.js';

const base = { mode: 'train', date: '2025-05-03', from: '서울역', to: '부산역', operator: 'KTX', serviceNo: '101', durationMin: 160, distanceKm: '', note: '' };

test('checkJourney: 빈칸 · 같은 출발/도착 · 엉뚱한 값은 막는다', () => {
  assert.ok(checkJourney({ ...base, mode: 'plane' }).error);
  assert.ok(checkJourney({ ...base, date: '' }).error);
  assert.ok(checkJourney({ ...base, from: '  ' }).error);
  assert.ok(checkJourney({ ...base, to: '' }).error);
  assert.ok(checkJourney({ ...base, to: ' 서울 역 ' }).error, '띄어쓰기만 다른 같은 곳');
  assert.ok(checkJourney({ ...base, durationMin: 8 * 24 * 60 }).error);
  assert.ok(checkJourney({ ...base, distanceKm: 99999 }).error);
});

test('checkJourney: 공백 정리 · 숫자 변환 · 자동차는 번호를 비운다 · 자동차는 같은 곳 왕복 허용', () => {
  const { journey } = checkJourney({ ...base, from: '  서울   역 ', serviceNo: 'ktx 101', distanceKm: '417km' });
  assert.equal(journey.from, '서울 역');
  assert.equal(journey.serviceNo, 'KTX 101');
  assert.equal(journey.distanceKm, 417);
  assert.equal(journey.durationMin, 160);
  const car = checkJourney({ ...base, mode: 'car', from: '집', to: '집', serviceNo: '12가3456' }).journey;
  assert.equal(car.serviceNo, '');
  assert.equal(car.from, '집');
  assert.equal(checkJourney({ ...base, durationMin: '' }).journey.durationMin, null);
});

test('journeyDupKey: 띄어쓰기 · 대소문자만 다르면 같은 이동, 수단이 다르면 다른 이동', () => {
  assert.equal(journeyDupKey(base), journeyDupKey({ ...base, from: '서울 역', serviceNo: ' 101 ' }));
  assert.notEqual(journeyDupKey(base), journeyDupKey({ ...base, mode: 'bus' }));
});

test('placeSuggestions: 전에 적은 장소, 같은 수단 · 자주 쓴 곳 먼저, 검색어로 거르기', () => {
  const list = [
    { ...base, from: '서울역', to: '부산역' },
    { ...base, from: '부산역', to: '서울역' },
    { ...base, mode: 'bus', from: '동서울터미널', to: '속초' },
    { ...base, mode: 'bus', from: '동서울 터미널', to: '강릉' },
  ];
  assert.deepEqual(placeSuggestions(list, { mode: 'bus' }).slice(0, 1), ['동서울터미널']);   // 띄어쓰기만 다른 두 이름은 하나로
  assert.equal(placeSuggestions(list, { mode: 'train' })[0], '부산역');                     // 같은 횟수면 가나다순
  assert.deepEqual(placeSuggestions(list, { query: '서울' }).sort(), ['동서울터미널', '서울역'].sort());
  assert.equal(placeSuggestions(list, { limit: 2 }).length, 2);
});

test('journeyGroups · journeyStats: 연도별 묶음과 수단별 합계 (적은 시간 · 거리만 더한다)', () => {
  const list = [
    { ...base, date: '2024-01-01', durationMin: 160, distanceKm: 417 },
    { ...base, date: '2025-01-01', from: '부산역', to: '서울역', durationMin: null, distanceKm: null },
    { ...base, mode: 'ferry', date: '2025-06-01', from: '목포항', to: '제주항', durationMin: 270, distanceKm: null },
  ];
  const groups = journeyGroups(list);
  assert.deepEqual(groups.map((g) => [g.year, g.count, g.min]), [['2025', 2, 270], ['2024', 1, 160]]);
  const s = journeyStats(list);
  assert.equal(s.count, 3); assert.equal(s.totalMin, 430); assert.equal(s.timed, 2);
  assert.equal(s.totalKm, 417); assert.equal(s.measured, 1);
  assert.equal(s.places, 4);
  assert.deepEqual(s.byMode.map((m) => [m.mode, m.count]), [['train', 2], ['ferry', 1]]);
  assert.equal(s.topRoute.count, 2, '서울역 ⇄ 부산역 (방향 무관)');
  assert.equal(journeyStats([]).topRoute, null);
});

test('modeInfo: 모르는 값은 기차로, 자동차는 번호 칸이 없다', () => {
  assert.equal(modeInfo('???').value, 'train');
  assert.equal(modeInfo('car').number, null);
  assert.deepEqual(MODES.map((m) => m.value), ['train', 'bus', 'car', 'ferry']);   // supabase/journeys.sql 의 check 와 같다
});

test('api 변환: 행 ↔ 이동 기록 (빈 선택 칸은 null 로 보낸다)', () => {
  const row = journeyToRow({ ...base, operator: '', serviceNo: '', durationMin: null, distanceKm: null }, 'u1');
  assert.equal(row.user_id, 'u1'); assert.equal(row.journey_date, '2025-05-03');
  assert.equal(row.from_place, '서울역'); assert.equal(row.operator, null); assert.equal(row.duration_min, null);
  const back = rowToJourney({ id: 'x', ...row });
  assert.equal(back.from, '서울역'); assert.equal(back.date, '2025-05-03'); assert.equal(back.operator, ''); assert.equal(back.distanceKm, null);
});
