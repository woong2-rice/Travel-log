// 지도 데이터 로딩 + 지역 조회. data/*.json 을 쓴다.

const BASE = new URL('../../data/', import.meta.url);

// 국내 지역(data/kr-map.json)은 scripts/build-kr-map.mjs 로 만든다. 지역마다
//   prov: 시·도 약칭('부산', '전남광주'), city: 특별·광역시면 '부산시' 같은 시 이름(아니면 '')
// 행정구역 개편으로 없어진 옛 id 는 data/kr-legacy-ids.json 으로 새 id 를 찾는다.

/**
 * 화면에 보이는 국내 지역 이름. 저장된 기록(region_name)은 바꾸지 않고 보여줄 때만 다듬는다.
 *   수영구(부산)      → { name: '부산시 수영구', parent: '' }
 *   수원시팔달구(경기) → { name: '수원시 팔달구', parent: '경기' }
 *   강릉시(강원)      → { name: '강릉시',       parent: '강원' }
 */
export function domesticLabel(region, raw) {
  const name = region?.name || raw || '';
  if (!region) return { name, parent: '' };
  if (region.city) return { name: `${region.city} ${name}`, parent: '' };
  if (region.prov === '세종') return { name, parent: '' };
  const m = name.match(/^(.+?시)(.+[구])$/);                              // 수원시팔달구 → 수원시 팔달구
  return { name: m ? `${m[1]} ${m[2]}` : name, parent: region.prov || '' };
}

async function getJson(file) {
  const res = await fetch(new URL(file, BASE));
  if (!res.ok) throw new Error(`${file} 을(를) 불러오지 못했어요 (${res.status})`);
  return res.json();
}

/** path d 문자열의 좌표에서 경계 상자 계산 (데이터는 절대좌표 M/L/Z 만 쓴다) */
export function bboxOfPath(d) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  const re = /(-?\d+\.?\d*)[ ,](-?\d+\.?\d*)/g;
  let m;
  while ((m = re.exec(d))) {
    const x = +m[1]; const y = +m[2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return { x: minX, y: minY, w: Math.max(maxX - minX, 1), h: Math.max(maxY - minY, 1) };
}

// ---------------------------------------------------------------- 세계지도 투영
// world-map.json 은 위도 85°~-58° 를 자른 등장방형(가로 1000 = 경도 360°) 좌표라
// 고위도가 납작하고 가로로 늘어나 보인다. 불러올 때 밀러 원통 도법으로 다시 투영한다.
// 밀러 도법: 사각형 그대로인 평면 지도이면서, 메르카토르처럼 극지방이 지나치게 커지지 않는다.
// 원본 JSON은 기존 앱도 쓰므로 건드리지 않는다.
const SRC = { degPerUnit: 0.36, lonLeft: -180, latTop: 85 };
const RAD = Math.PI / 180;

function miller(lon, lat) {
  const phi = Math.max(-89, Math.min(89, lat)) * RAD;
  return [lon * RAD, 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * phi))];
}

const PAIR = /(-?\d+\.?\d*)[ ,](-?\d+\.?\d*)/g;
const WIDTH = 1000;
const K = WIDTH / (2 * Math.PI);                 // 경도 ±180° 가 가로 1000 이 되게

function projectPoint(x, y) {
  const lon = SRC.lonLeft + x * SRC.degPerUnit;
  const lat = SRC.latTop - y * SRC.degPerUnit;
  const [px, py] = miller(lon, lat);
  return [WIDTH / 2 + px * K, -py * K];           // 화면 y 는 아래로
}

function reprojectWorld(world, outlines) {
  let minY = Infinity; let maxY = -Infinity;
  const mapD = (d) => d.replace(PAIR, (_, x, y) => {
    const [px, py] = projectPoint(+x, +y);
    if (py < minY) minY = py; if (py > maxY) maxY = py;
    return `${px.toFixed(1)},${py.toFixed(1)}`;
  });
  const w2 = world.map((r) => {
    const [cx, cy] = projectPoint(r.cx, r.cy);
    return { ...r, d: mapD(r.d), cx, cy };
  });
  const o2 = outlines.map((o) => ({ ...o, d: mapD(o.d) }));
  // 위쪽 여백을 0으로 당긴다
  const shift = (d) => d.replace(PAIR, (_, x, y) => `${x},${(+y - minY).toFixed(1)}`);
  w2.forEach((r) => { r.d = shift(r.d); r.cy -= minY; });
  o2.forEach((o) => { o.d = shift(o.d); });
  return { world: w2, outlines: o2, viewBox: `0 0 ${WIDTH} ${(maxY - minY).toFixed(1)}`, minY };
}

let loading = null;
/** 지도는 한 번만 불러온다 (main 과 store 가 같이 기다린다) */
export function loadMaps() {
  if (!loading) loading = load().catch((err) => { loading = null; throw err; });
  return loading;
}

async function load() {
  const [kr, krMeta, legacy, rawWorld, rawOutlines, krOutlines] = await Promise.all([
    getJson('kr-map.json'), getJson('kr-map.meta.json'), getJson('kr-legacy-ids.json'),
    getJson('world-map.json'),
    getJson('world-borders.json').catch(() => getJson('world-outlines.json')),   // 나라끼리 맞닿은 국경만 (해안선 제외) — scripts/build-borders.py
    getJson('kr-sido.json').catch(() => []),          // 시·도끼리 맞닿은 경계만. 없어도 지도는 열린다 — scripts/build-borders.py
  ]);
  const { world, outlines, viewBox: worldViewBox, minY: worldTop } = reprojectWorld(rawWorld, rawOutlines);

  const index = { domestic: new Map(kr.map((r) => [r.id, r])), world: new Map(world.map((r) => [r.id, r])) };

  // 해외 진행률은 '나라' 단위: 주/현으로 나뉜 나라도 하나로 센다.
  const countryOf = (r) => (r.kind === 'state' ? r.country : r.name);
  const countries = new Set(world.map(countryOf));

  const bboxCache = new Map();
  function bbox(scope, id) {
    const key = `${scope}:${id}`;
    if (bboxCache.has(key)) return bboxCache.get(key);
    const r = index[scope].get(id);
    if (!r) return null;
    const box = r.bw ? { x: r.bx, y: r.by, w: r.bw, h: r.bh } : bboxOfPath(r.d);
    bboxCache.set(key, box);
    return box;
  }

  return {
    kr, world, outlines, krOutlines,
    krMeta,
    viewBox: { domestic: krMeta.viewBox, world: worldViewBox },
    region: (scope, id) => index[scope].get(id) || null,
    bbox,
    countryOf: (id) => { const r = index.world.get(id); return r ? countryOf(r) : null; },
    /** 위도·경도 → 세계지도(viewBox.world) 좌표 [x, y]. 비행 경로와 공항 위치에 쓴다. */
    projectWorld(lon, lat) { const [px, py] = miller(lon, lat); return [WIDTH / 2 + px * K, -py * K - worldTop]; },
    /** 지역 가운데의 { lat, lon } (거리 어림용). 모르는 지역이면 null */
    lonLat(scope, id) {
      const r = index[scope]?.get(id);
      if (!r) return null;
      if (scope === 'world') return { lon: (r.cx - WIDTH / 2) / K / RAD, lat: ((Math.atan(Math.exp((-(r.cy + worldTop) / K) / 1.25)) - Math.PI / 4) / 0.4) / RAD };
      const p = krMeta.projection;                    // 국내 지도는 메르카토르 (photoLocate.js 와 같은 값)
      const k = p.width / (p.east - p.west);
      const merc = Math.log(Math.tan(Math.PI / 4 + (p.north * RAD) / 2)) - ((r.cy - p.margin) / k) * RAD;
      return { lon: p.west + (r.cx - p.margin) / k, lat: (2 * Math.atan(Math.exp(merc)) - Math.PI / 2) / RAD };
    },
    /** 화면용 이름: { name, parent, full } — 국내는 '부산시 수영구', 해외는 '후쿠오카현' + '일본' */
    label(scope, id, fallback = '') {
      const r = index[scope]?.get(id);
      const raw = r?.name || fallback;
      let out;
      if (scope === 'domestic') out = domesticLabel(r, raw);
      else {
        const [name, parent = ''] = raw.split('·').map((t) => t.trim());
        out = { name, parent };
      }
      out.full = out.parent ? `${out.parent} ${out.name}` : out.name;
      return out;
    },
    /** 국내 지역의 시·도 약칭 ('부산') */
    provinceOf: (id) => index.domestic.get(id)?.prov || '',
    /**
     * 옛 행정구역 id 로 남은 기록 → 새 id. 바꿀 게 없으면 null.
     * 둘로 나뉜 곳(예: 인천 중구 → 제물포구·영종구)은 세부장소·메모에 든 동네 이름으로 고르고, 없으면 기본값.
     */
    migrate(entry) {
      if (entry.scope !== 'domestic' || index.domestic.has(entry.regionId)) return null;
      let id = entry.regionId;
      for (let hop = 0; hop < 4 && !index.domestic.has(id); hop += 1) {
        const to = legacy[id];
        if (!to) return null;
        if (typeof to === 'string') { id = to; continue; }
        const text = `${entry.place || ''} ${entry.note || ''}`;
        const hit = Object.keys(to.keywords || {}).find((k) => text.includes(k));
        id = hit ? to.keywords[hit] : to.default;
      }
      const r = index.domestic.get(id);
      return r ? { ...entry, regionId: r.id, regionName: r.name } : null;
    },
    totals: { domestic: kr.length, world: countries.size },
  };
}
