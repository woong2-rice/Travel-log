// 사진 위치로 다녀온 곳 찾기 — 위도·경도 → 지도 지역, 그리고 사진 묶음 → 기록 후보.
// 사진은 서버에 올리지 않는다. 브라우저가 사진 파일에서 위치·날짜만 읽고(js/lib/exif.js), 여기서 지역을 찾는다.
// 브라우저 API 없이 쓰는 순수 함수라 node 테스트에서도 돈다 (tests/photoLocate.test.mjs).

import { COST_KEYS } from '../lib/format.js';

// 국내 지도(kr-map.json)는 메르카토르로 투영한 좌표다 (scripts/build-kr-map.mjs).
// 그 변환값을 kr-map.meta.json 의 projection 에 둔다. 없으면 아래 값 — 지도 끝점(옹진 · 독도 · 고성 · 마라도)과
// 시청 · 관광지 38곳으로 맞춘 값이라 경계 근처(약 1km 안)는 이웃 지역으로 잡힐 수 있다. 미리보기에서 고칠 수 있다.
export const KR_PROJ_FALLBACK = { west: 124.59, east: 131.8722, north: 38.6246, margin: 8, width: 900 };

const RAD = Math.PI / 180;
const mercDeg = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
const PAIR = /(-?\d+\.?\d*)[ ,](-?\d+\.?\d*)/g;

function ringsOf(d) {
  return d.split(/[Zz]/).map((part) => [...part.matchAll(PAIR)].map((m) => [+m[1], +m[2]])).filter((r) => r.length > 2);
}

function shapeOf(r) {
  const rings = ringsOf(r.d);
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  rings.forEach((ring) => ring.forEach(([x, y]) => {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }));
  return { r, rings, x0, y0, x1, y1 };
}

function inRing([px, py], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function segDist2([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax; const dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  const qx = ax + t * dx - px; const qy = ay + t * dy - py;
  return qx * qx + qy * qy;
}

/** 점이 든 지역, 없으면 maxDist 안에서 가장 가까운 지역 (바닷가 · 다리 위 사진) */
function findIn(shapes, pt, maxDist, prefer = () => 0) {
  const hits = shapes.filter((s) => pt[0] >= s.x0 && pt[0] <= s.x1 && pt[1] >= s.y0 && pt[1] <= s.y1
    && s.rings.reduce((acc, ring) => acc !== inRing(pt, ring), false));
  if (hits.length) return hits.sort((a, b) => prefer(b.r) - prefer(a.r))[0].r;
  let best = null; let bestD = maxDist * maxDist;
  for (const s of shapes) {
    if (pt[0] < s.x0 - maxDist || pt[0] > s.x1 + maxDist || pt[1] < s.y0 - maxDist || pt[1] > s.y1 + maxDist) continue;
    for (const ring of s.rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const d = segDist2(pt, ring[j], ring[i]);
        if (d < bestD || (d === bestD && best && prefer(s.r) > prefer(best))) { bestD = d; best = s.r; }
      }
    }
  }
  return best;
}

/** 한국 땅 대략 범위 (규슈 북부 · 쓰시마는 뺀다) */
export const inKorea = (lat, lon) => lat > 33 && lat < 38.7 && lon > 124.5 && lon < 131.9 && !(lat < 34.8 && lon >= 129.6);

/**
 * maps: loadMaps() 결과 (kr, world, projectWorld, krMeta). 무거운 준비(경로 → 좌표 배열)는 처음 한 번만.
 * 돌려주는 locate(lat, lon, { home }) → { scope, regionId, regionName } 또는 null
 */
export function createLocator(maps) {
  let kr = null; let world = null;
  const p = { ...KR_PROJ_FALLBACK, ...(maps.krMeta?.projection || {}) };
  const K = p.width / (p.east - p.west);
  const northM = mercDeg(p.north);
  const toKr = (lat, lon) => [p.margin + (lon - p.west) * K, p.margin + (northM - mercDeg(lat)) * K];

  return function locate(lat, lon, { home = 'KR' } = {}) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (home === 'KR' && inKorea(lat, lon)) {
      kr ||= maps.kr.map(shapeOf);
      const r = findIn(kr, toKr(lat, lon), 8);                   // 지도 8 = 약 7km
      if (r) return { scope: 'domestic', regionId: r.id, regionName: r.name };
    }
    world ||= maps.world.map(shapeOf);
    const r = findIn(world, maps.projectWorld(lon, lat), 0.8, (x) => (x.kind === 'state' ? 1 : 0));   // 주 · 현 우선
    return r ? { scope: 'world', regionId: r.id, regionName: r.name } : null;
  };
}

const dayNum = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
const isoOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);

/**
 * photos: [{ lat, lon, date: 'YYYY-MM-DD' | null }] (위치 없는 사진은 넣지 않는다)
 * existing: 지금 기록들. 같은 지역 · 겹치는 날짜(앞뒤 하루)의 '다녀왔어요' 기록이 있으면 already.
 * 돌려주는 것: { trips: [후보…], undated, outside }
 *   후보: { key, scope, regionId, regionName, startDate, endDate, count, already, seenBefore }
 *   같은 지역에서 이틀 넘게 비는 날이 있으면 다른 여행으로 나눈다.
 */
export function planPhotoTrips(photos, locate, existing = [], { home = 'KR', gapDays = 1 } = {}) {
  const byRegion = new Map(); let undated = 0; let outside = 0;
  for (const ph of photos) {
    const hit = locate(ph.lat, ph.lon, { home });
    if (!hit) { outside += 1; continue; }
    if (!ph.date) { undated += 1; continue; }
    const k = `${hit.scope}:${hit.regionId}`;
    if (!byRegion.has(k)) byRegion.set(k, { ...hit, days: [] });
    byRegion.get(k).days.push(dayNum(ph.date));
  }
  const visited = existing.filter((e) => e.status === 'visited');
  const trips = [];
  for (const [k, g] of byRegion) {
    const days = g.days.sort((a, b) => a - b);
    let start = days[0]; let prev = days[0]; let count = 0;
    const flush = () => {
      const s = isoOf(start); const e = isoOf(prev);
      const mine = visited.filter((v) => (v.regions || [v]).some((r) => `${r.scope}:${r.regionId}` === k));
      const already = mine.some((v) => v.startDate && dayNum(v.startDate) - 1 <= prev && dayNum(v.endDate || v.startDate) + 1 >= start);
      trips.push({ key: `${k}:${s}`, scope: g.scope, regionId: g.regionId, regionName: g.regionName, startDate: s, endDate: e, count, already, seenBefore: !already && mine.length > 0 });
    };
    for (const d of days) {
      if (d - prev > gapDays + 1) { flush(); start = d; count = 0; }
      prev = d; count += 1;
    }
    flush();
  }
  trips.sort((a, b) => b.startDate.localeCompare(a.startDate) || a.regionName.localeCompare(b.regionName));
  return { trips, undated, outside };
}

/** 후보 → importEntries() 가 받는 기록 */
export function tripToEntry(t) {
  return {
    scope: t.scope, regionId: t.regionId, regionName: t.regionName, status: 'visited',
    startDate: t.startDate, endDate: t.endDate,
    companion: '', place: '', note: '', costs: Object.fromEntries(COST_KEYS.map((c) => [c, 0])),
  };
}
