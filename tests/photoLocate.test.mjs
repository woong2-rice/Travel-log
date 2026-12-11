// 사진 위치 → 지역 찾기 · 기록 후보 묶기 테스트. 저장소 루트에서:  node --test tests/photoLocate.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// maps.js 는 fetch 로 지도 JSON 을 읽는다 → node 에서는 파일을 바로 읽게 흉내 낸다
globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(new URL(url), 'utf8')) });
const { loadMaps } = await import('../js/data/maps.js');
const { createLocator, planPhotoTrips, tripToEntry, inKorea } = await import('../js/data/photoLocate.js');

const maps = await loadMaps();
const locate = createLocator(maps);
const nameAt = (lat, lon, home) => locate(lat, lon, { home })?.regionName || null;

test('국내: 시청 · 관광지 좌표가 맞는 시·군·구로', () => {
  const cases = [
    [37.5663, 126.9779, '중구'], [37.5796, 126.9770, '종로구'], [35.1587, 129.1604, '해운대구'],
    [35.7900, 129.3320, '경주시'], [37.2818, 127.0136, '수원시팔달구'], [35.8150, 127.1530, '전주시완산구'],
    [37.8848, 127.7167, '춘천시'], [34.7910, 126.3860, '목포시'], [37.4602, 126.4407, '영종구'],   // 인천공항: 2026 개편 뒤 영종구
    [33.2500, 126.4100, '서귀포시'], [37.2417, 131.8647, '울릉군'],                                // 독도
  ];
  for (const [lat, lon, want] of cases) assert.equal(nameAt(lat, lon), want, `${lat},${lon}`);
});

test('해외: 일본 현 · 다른 나라 주', () => {
  assert.equal(nameAt(34.6873, 135.5262), '오사카부 · 일본');
  assert.equal(nameAt(33.2643, 130.2975), '사가현 · 일본');       // 규슈는 한국 범위 판정에서 빠진다
  assert.equal(nameAt(26.2124, 127.6809), '오키나와현 · 일본');
  assert.equal(nameAt(48.8584, 2.2945), '일드프랑스 · 프랑스');
  assert.equal(nameAt(25.0330, 121.5654), '대만');
});

test('한국 범위: 쓰시마 · 규슈는 한국이 아니다', () => {
  assert.equal(inKorea(35.16, 129.16), true);     // 부산
  assert.equal(inKorea(33.59, 130.40), false);    // 후쿠오카
});

test('거주 국가가 한국이 아니면 한국 사진은 세계 지도로', () => {
  assert.equal(locate(37.5663, 126.9779, { home: 'JP' })?.scope, 'world');
});

test('묶기: 같은 지역 이틀 넘게 비면 다른 여행, 날짜 없는 사진은 뺀다, 이미 있는 기록은 표시', () => {
  const photos = [
    { lat: 34.6873, lon: 135.5262, date: '2024-03-02' }, { lat: 34.69, lon: 135.50, date: '2024-03-03' },
    { lat: 34.6873, lon: 135.5262, date: '2025-11-20' },                                     // 다른 여행
    { lat: 35.1587, lon: 129.1604, date: '2025-08-02' }, { lat: 35.1587, lon: 129.1604, date: null },
    { lat: 0.0001, lon: -160, date: '2025-01-01' },                                          // 태평양 한가운데
  ];
  const existing = [{ status: 'visited', scope: 'domestic', regionId: locate(35.1587, 129.1604).regionId, startDate: '2025-08-01', endDate: '2025-08-03' }];
  const { trips, undated, outside } = planPhotoTrips(photos, locate, existing);
  assert.equal(undated, 1);
  assert.equal(outside, 1);
  const osaka = trips.filter((t) => t.regionName.startsWith('오사카부'));
  assert.equal(osaka.length, 2);
  assert.deepEqual(osaka.map((t) => [t.startDate, t.endDate, t.count]).sort(), [['2024-03-02', '2024-03-03', 2], ['2025-11-20', '2025-11-20', 1]]);
  const busan = trips.find((t) => t.regionName === '해운대구');
  assert.equal(busan.already, true);
  const e = tripToEntry(osaka[0]);
  assert.equal(e.status, 'visited');
  assert.equal(e.scope, 'world');
  assert.equal(e.costs.flight, 0);
});
