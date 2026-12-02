// CSV 가져오기 단위 테스트 (여행 · 비행) + 편명으로 지난 비행 찾기. 저장소 루트에서:  node --test tests/csv.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planImport } from '../js/data/csvImport.js';
import { planFlightImport, parseMinutes, flightCsvRow, FLIGHT_CSV_HEAD } from '../js/data/flightCsv.js';
import { domesticLabel } from '../js/data/maps.js';
import { toCsv } from '../js/lib/csv.js';
import { routeForFlightNo } from '../js/data/store.js';

const json = (file) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const kr = json('kr-map.json');
const world = json('world-map.json');
const airports = json('airports.json');

// 가져오기에 필요한 만큼만 흉내 낸 지도 (실제 지도 데이터 · 실제 이름 규칙)
const index = { domestic: new Map(kr.map((r) => [r.id, r])), world: new Map(world.map((r) => [r.id, r])) };
const maps = {
  kr, world,
  region: (scope, id) => index[scope]?.get(id) || null,
  label(scope, id, fallback = '') {
    const r = index[scope]?.get(id);
    const raw = r?.name || fallback;
    const out = scope === 'domestic' ? domesticLabel(r, raw) : (() => { const [name, parent = ''] = raw.split('·').map((t) => t.trim()); return { name, parent }; })();
    out.full = out.parent ? `${out.parent} ${out.name}` : out.name;
    return out;
  },
  migrate: () => null,
};
const airportBy = new Map(airports.map((a) => [a.iata, a]));
const data = { airport: (c) => airportBy.get(c) || null };

const HEAD = ['시작일', '종료일', '구분', '상태', '지역', '동행', '세부장소', '메모', '항공료', '숙박비', '교통비', '식비', '기타비용', '합계', '지역ID', '경로ID'];
const csv = (rows) => toCsv([HEAD, ...rows]);

// ---------------------------------------------------------------- 여행 CSV
test('여행 CSV: 경로ID 로 여러 지역 · 국내와 해외 섞인 여행을 그대로 되살린다', () => {
  const plan = planImport(csv([
    ['2025-04-03', '2025-04-07', '해외', '다녀옴', '일본 오사카부 > 일본 교토부 > 일본 나라현', '', '', '', 500000, 0, 0, 0, 0, 500000, 'jpn-1852', 'world:jpn-1852|world:jpn-1850|world:jpn-1851'],
    ['2025-08-01', '2025-08-03', '국내', '다녀옴', '제주 제주시 > 일본 오사카부', '', '', '', 300000, 0, 0, 0, 0, 300000, '50110', 'domestic:50110|world:jpn-1852'],
  ]), maps, []);
  assert.deepEqual(plan.skipped, []);
  assert.deepEqual(plan.ready[0].regions.map((r) => `${r.scope}:${r.regionId}`), ['world:jpn-1852', 'world:jpn-1850', 'world:jpn-1851']);
  const mixed = plan.ready[1];
  assert.equal(mixed.scope, 'domestic');
  assert.deepEqual(mixed.regions.map((r) => r.scope), ['domestic', 'world']);
  assert.equal(mixed.costs.flight, 300000);          // 해외 지역이 있으니 항공료를 지키고
});

test('여행 CSV: 경로ID 없이도 지역 열의 "A > B"를 이름으로 찾는다', () => {
  const plan = planImport(toCsv([['시작일', '구분', '지역'], ['2025-04-03', '해외', '오사카부 > 교토부']]), maps, []);
  assert.deepEqual(plan.skipped, []);
  assert.deepEqual(plan.ready[0].regions.map((r) => r.regionId), ['jpn-1852', 'jpn-1850']);
});

test('여행 CSV: 지역 하나뿐인 예전 파일은 지금처럼 (regions 없음), 해외 없는 여행은 항공료 0', () => {
  const plan = planImport(toCsv([['시작일', '구분', '지역', '항공료', '지역ID'], ['2024-01-01', '국내', '부산시 수영구', '120000', '26500']]), maps, []);
  assert.equal(plan.ready[0].regionId, '26500');
  assert.equal(plan.ready[0].regions, undefined);
  assert.equal(plan.ready[0].costs.flight, 0);
});

test('여행 CSV: 경로ID 의 국내/해외 표시가 없어도 양쪽에서 찾는다', () => {
  const plan = planImport(toCsv([['시작일', '지역', '경로ID'], ['2025-04-03', 'x', '50110|jpn-1852']]), maps, []);
  assert.deepEqual(plan.skipped, []);
  assert.deepEqual(plan.ready[0].regions.map((r) => r.scope), ['domestic', 'world']);
});

// ---------------------------------------------------------------- 비행 CSV
const fcsv = (rows) => toCsv([FLIGHT_CSV_HEAD, ...rows]);

test('비행 CSV: 내보낸 파일을 그대로 다시 올리면 모두 "이미 있음"', () => {
  const flights = [
    { id: 'f1', date: '2025-04-03', dep: 'ICN', arr: 'KIX', airline: 'KE', flightNo: 'KE721', durationMin: 110, distanceKm: 846, seatClass: 'economy', note: '' },
    { id: 'f2', date: '2025-04-07', dep: 'KIX', arr: 'ICN', airline: 'KE', flightNo: 'KE722', durationMin: null, distanceKm: 846, seatClass: '', note: '창가' },
  ];
  const plan = planFlightImport(fcsv(flights.map(flightCsvRow)), data, flights);
  assert.equal(plan.ready.length, 0);
  assert.equal(plan.duplicates, 2);
});

test('비행 CSV: 거리는 비면 계산, 시간은 분 · 2:05 · 2시간 5분, 코드는 대문자로', () => {
  const plan = planFlightImport(fcsv([
    ['2025.05.03', 'icn', 'nrt', 'ke', 'ke 703', '2:20', '', '비즈니스', ''],
    ['2025-05-07', 'NRT', 'ICN', 'KE', 'KE704', '2시간 40분', '1300', '', ''],
  ]), data, []);
  assert.deepEqual(plan.skipped, []);
  const [a, b] = plan.ready;
  assert.equal(a.dep, 'ICN'); assert.equal(a.flightNo, 'KE703'); assert.equal(a.durationMin, 140); assert.equal(a.seatClass, 'business');
  assert.ok(a.distanceKm > 1000 && a.distanceKm < 1400);      // 인천–나리타 대권 거리
  assert.equal(b.durationMin, 160); assert.equal(b.distanceKm, 1300);
});

test('비행 CSV: 잘못된 줄은 이유와 함께 건너뛰고, 파일 안의 중복도 하나만', () => {
  const plan = planFlightImport(fcsv([
    ['2025-05-03', 'ICN', 'XXX', '', '', '', '', '', ''],
    ['2025-13-40', 'ICN', 'NRT', '', '', '', '', '', ''],
    ['2025-05-03', 'ICN', 'ICN', '', '', '', '', '', ''],
    ['2025-05-03', 'ICN', 'NRT', 'KOREAN', '', '', '', '', ''],
    ['2025-05-03', 'ICN', 'NRT', '', '', '두 시간', '', '', ''],
    ['2025-05-04', 'ICN', 'NRT', 'KE', 'KE703', '', '', '', ''],
    ['2025-05-04', 'ICN', 'NRT', 'KE', 'KE703', '', '', '', ''],
  ]), data, []);
  assert.deepEqual(plan.skipped.map((x) => x.line), [2, 3, 4, 5, 6]);
  assert.match(plan.skipped[0].reason, /XXX/);
  assert.equal(plan.ready.length, 1);
  assert.equal(plan.duplicates, 1);
});

test('비행 CSV: 날짜 · 출발 · 도착 열이 없으면 안내', () => {
  assert.match(planFlightImport(toCsv([['편명'], ['KE703']]), data, []).error, /날짜/);
});

test('시간 읽기', () => {
  assert.equal(parseMinutes('125'), 125);
  assert.equal(parseMinutes('2:05'), 125);
  assert.equal(parseMinutes('2h 5m'), 125);
  assert.equal(parseMinutes(''), null);
  assert.equal(parseMinutes('몰라요'), undefined);
});

// ---------------------------------------------------------------- 편명 → 지난 비행
test('편명으로 내 지난 비행의 공항 찾기: 가장 최근 것, 고치는 비행은 빼고, 띄어쓰기 · 대소문자 무시', () => {
  const flights = [
    { id: 'a', date: '2023-01-01', dep: 'ICN', arr: 'NRT', airline: 'KE', flightNo: 'KE703' },
    { id: 'b', date: '2025-01-01', dep: 'GMP', arr: 'HND', airline: 'KE', flightNo: 'KE703' },
    { id: 'c', date: '2025-02-01', dep: 'ICN', arr: 'FUK', airline: '7C', flightNo: '7C1402' },
  ];
  assert.deepEqual(routeForFlightNo(flights, 'ke 703'), { dep: 'GMP', arr: 'HND', airline: 'KE', date: '2025-01-01' });
  assert.equal(routeForFlightNo(flights, 'KE703', 'b').dep, 'ICN');
  assert.equal(routeForFlightNo(flights, 'OZ101'), null);
  assert.equal(routeForFlightNo(flights, 'hello'), null);
});
