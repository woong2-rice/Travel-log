// 로그인 전이나 서버에 닿지 않을 때 보여주는 예시 기록.
// 실제 지역 id(data/*.json)를 쓰고, 금액은 항목별로만 적어 합계는 항상 계산으로 낸다.
// ⚠️ 출시 전 확인: 이 파일의 이름·금액·메모는 모두 예시입니다.

const e = (id, scope, regionId, regionName, status, startDate, endDate, companion, costs = {}, extra = {}) => ({
  id: `sample-${id}`, scope, regionId, regionName, status, startDate, endDate: endDate || startDate,
  companion, place: extra.place || '', note: extra.note || '',
  costs: { flight: 0, lodging: 0, transport: 0, food: 0, other: 0, ...costs },
  photo: null,
});

export const SAMPLE_ENTRIES = [
  e(1, 'domestic', '51150', '강릉시', 'visited', '2021-07-24', '2021-07-26', '가족', { lodging: 240000, transport: 86000, food: 132000, other: 30000 }, { note: '경포 바다, 초당순두부' }),
  e(2, 'domestic', '41820', '가평군', 'visited', '2021-10-09', null, '대학 동기', { transport: 24000, food: 58000 }),
  e(3, 'domestic', '50110', '제주시', 'visited', '2022-02-11', '2022-02-13', '민수', { lodging: 210000, transport: 140000, food: 168000 }, { place: '애월, 협재' }),
  e(4, 'domestic', '50130', '서귀포시', 'visited', '2022-02-13', '2022-02-14', '민수', { lodging: 120000, food: 64000 }),
  e(5, 'domestic', '47130', '경주시', 'visited', '2022-05-05', '2022-05-06', '가족', { lodging: 160000, transport: 92000, food: 110000, other: 26000 }, { place: '불국사, 황리단길' }),
  e(6, 'domestic', '12130', '여수시', 'visited', '2022-08-15', '2022-08-17', '지윤', { lodging: 230000, transport: 118000, food: 154000 }),
  e(7, 'domestic', '12150', '순천시', 'visited', '2022-08-17', null, '지윤', { food: 42000, other: 8000 }, { place: '순천만 습지' }),
  e(8, 'domestic', '11110', '종로구', 'visited', '2022-11-19', null, '', { food: 23000, other: 15000 }, { place: '창덕궁 후원' }),
  e(9, 'world', 'jpn-1829', '후쿠오카현 · 일본', 'visited', '2023-01-14', '2023-01-16', '민수', { flight: 389000, lodging: 264000, transport: 46000, food: 210000, other: 72000 }),
  e(10, 'domestic', '43800', '단양군', 'visited', '2023-04-08', '2023-04-09', '가족', { lodging: 98000, transport: 54000, food: 76000 }, { place: '도담삼봉' }),
  e(11, 'domestic', '51210', '속초시', 'visited', '2023-06-03', '2023-06-04', '대학 동기', { lodging: 140000, transport: 64000, food: 126000 }),
  e(12, 'domestic', '51830', '양양군', 'visited', '2023-06-04', null, '대학 동기', { food: 38000, other: 40000 }, { note: '처음 서핑' }),
  e(13, 'domestic', '47130', '경주시', 'visited', '2023-09-27', '2023-09-30', '가족', { lodging: 180000, transport: 88000, food: 136000 }),
  e(14, 'domestic', '48220', '통영시', 'visited', '2024-03-01', '2024-03-03', '지윤', { lodging: 170000, transport: 102000, food: 148000 }),
  e(15, 'domestic', '48310', '거제시', 'visited', '2024-03-03', null, '지윤', { food: 52000, other: 12000 }),
  e(16, 'world', 'vietnam-qungnam', '꽝남 · 베트남', 'visited', '2024-07-26', '2024-07-30', '민수, 지윤', { flight: 412000, lodging: 286000, transport: 38000, food: 164000, other: 58000 }, { place: '다낭, 호이안' }),
  e(17, 'domestic', '51110', '춘천시', 'visited', '2024-10-12', null, '가족', { transport: 30000, food: 64000 }),
  e(18, 'world', 'jpn-1827', '사가현 · 일본', 'visited', '2025-02-08', '2025-02-10', '가족', { flight: 318000, lodging: 342000, transport: 52000, food: 186000 }, { note: '우레시노 온천' }),
  e(19, 'domestic', '51150', '강릉시', 'visited', '2025-05-03', '2025-05-05', '지윤', { lodging: 198000, transport: 92000, food: 141000 }),
  e(20, 'domestic', '26350', '해운대구', 'visited', '2025-08-14', '2025-08-16', '민수', { lodging: 220000, transport: 108000, food: 172000 }),
  e(21, 'domestic', '47170', '안동시', 'visited', '2025-11-22', null, '가족', { transport: 41000, food: 48000 }, { place: '하회마을' }),
  e(22, 'world', 'jpn-1847', '홋카이도 · 일본', 'visited', '2026-01-17', '2026-01-20', '민수', { flight: 486000, lodging: 412000, transport: 96000, food: 238000, other: 64000 }, { place: '삿포로, 오타루' }),
  e(23, 'domestic', '48840', '남해군', 'visited', '2026-04-11', '2026-04-12', '지윤', { lodging: 150000, transport: 96000, food: 118000 }),
  e(24, 'domestic', '51150', '강릉시', 'visited', '2026-06-06', '2026-06-07', '가족', { lodging: 210000, transport: 84000, food: 120000 }),
  e(25, 'domestic', '44760', '부여군', 'visited', '2026-09-26', '2026-09-28', '가족', { lodging: 130000, transport: 62000, food: 96000 }),
  e(26, 'domestic', '51750', '영월군', 'planned', '2026-12-19', '2026-12-21', '지윤'),
  e(27, 'world', 'thailand-northern', '북부 · 태국', 'planned', '2027-02-10', '2027-02-14', '민수', {}, { place: '치앙마이' }),
  e(28, 'world', 'france-ledefrance', '일드프랑스 · 프랑스', 'wishlist', null, null, ''),
  e(29, 'domestic', '47940', '울릉군', 'wishlist', null, null, ''),
  // 여러 지역 여행 예시: 오사카 → 교토 → 나라 (첫 지역이 여행의 대표, 지역마다 간 날은 선택)
  {
    ...e(30, 'world', 'jpn-1852', '오사카부 · 일본', 'visited', '2025-04-03', '2025-04-07', '가족',
      { flight: 520000, lodging: 610000, transport: 98000, food: 340000 }, { note: '벚꽃이 한창일 때' }),
    regions: [
      { scope: 'world', regionId: 'jpn-1852', regionName: '오사카부 · 일본', visitDate: '2025-04-03' },
      { scope: 'world', regionId: 'jpn-1850', regionName: '교토부 · 일본', visitDate: '2025-04-05' },
      { scope: 'world', regionId: 'jpn-1851', regionName: '나라현 · 일본', visitDate: '2025-04-06' },
    ],
  },
];

// 예시 비행 기록 — 위 해외 여행(후쿠오카 · 다낭 · 사가)과 날짜를 맞췄다. 거리는 하버사인 값.
const f = (id, date, dep, arr, airline, flightNo, distanceKm, durationMin = null) => ({
  id: `sample-flight-${id}`, date, dep, arr, airline, flightNo, distanceKm, durationMin, seatClass: '', note: '',
});

export const SAMPLE_FLIGHTS = [
  f(1, '2023-01-14', 'ICN', 'FUK', '7C', '7C1402', 563, 80),
  f(2, '2023-01-16', 'FUK', 'ICN', '7C', '7C1403', 563),
  f(3, '2024-07-26', 'ICN', 'DAD', 'KE', 'KE461', 2981, 285),
  f(4, '2024-07-30', 'DAD', 'ICN', 'KE', 'KE462', 2981),
  f(5, '2025-02-08', 'ICN', 'HSG', 'TW', 'TW295', 594),
  f(6, '2025-02-10', 'HSG', 'ICN', 'TW', 'TW296', 594, 85),
];

// 다른 이동수단 예시 (기차 · 버스 · 배) — 로그인 전 '다른 이동' 화면용
const j = (id, mode, date, from, to, operator, serviceNo, durationMin = null, distanceKm = null) => ({
  id: `sample-journey-${id}`, mode, date, from, to, operator, serviceNo, durationMin, distanceKm, note: '',
});

export const SAMPLE_JOURNEYS = [
  j(1, 'train', '2024-03-09', '서울역', '부산역', 'KTX', '', 165),
  j(2, 'train', '2024-03-10', '부산역', '서울역', 'KTX', '', 170),
  j(3, 'bus', '2024-10-05', '동서울터미널', '속초', '고속버스', '', 150),
  j(4, 'ferry', '2025-06-14', '목포항', '제주항', '', '', 270),
];
