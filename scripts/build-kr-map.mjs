// 국내 시·군·구 지도 만들기 — data/kr-map.json · data/kr-map.meta.json · data/kr-legacy-ids.json
//
// 원자료: vuski/admdongkor 의 행정동 경계 (통계청 SGIS, 공공누리 1유형 → CC BY 4.0)
//   https://github.com/vuski/admdongkor  (verYYYYMMDD/HangJeongDong_verYYYYMMDD.geojson)
//
// 쓰는 법 (1월·7월 행정구역 점검 때):
//   git clone --depth 1 https://github.com/vuski/admdongkor /tmp/admdongkor   (GIT_LFS_SKIP_SMUDGE=1)
//   npm install --no-save mapshaper@0.6.102
//   node scripts/build-kr-map.mjs /tmp/admdongkor/ver20261001/HangJeongDong_ver20261001.geojson
//
// 하는 일
//   1) 행정동을 시·군·구(sgg 코드)로 합치고, 아주 작은 섬(3만㎡ 미만)을 뺀 뒤 — 원본 면적 기준이라 독도는 남는다 —
//      이웃 경계를 공유한 채 400m 간격으로 단순화 (mapshaper)
//   2) 메르카토르로 투영해 SVG 경로로 저장 (앱 지도 좌표, 가로 약 916)
//   3) 예전 지역 id → 새 id 대응표를 갱신 (저장된 기록이 새 지도에서도 같은 곳을 칠하도록)
//
// 지역 id 는 행정안전부 시·군·구 코드(sgg)다. 코드가 바뀌거나 지역이 나뉘면
// kr-legacy-ids.json 에 옛 id → 새 id 를 남긴다. 나뉜 지역은 기록의 '세부 장소·메모'에
// 새 지역의 행정동 이름이 있으면 그쪽으로, 없으면 default 로 옮긴다.

import fs from 'node:fs';
import path from 'node:path';
import mapshaper from 'mapshaper';

const SRC = process.argv[2];
if (!SRC) { console.error('사용법: node scripts/build-kr-map.mjs <HangJeongDong_verYYYYMMDD.geojson>'); process.exit(1); }
const VERSION = (SRC.match(/ver(\d{8})/) || [])[1] || 'unknown';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'data');

// ---------------------------------------------------------------- 시·도 표기
const SIDO_SHORT = {
  서울특별시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주', 대전광역시: '대전',
  울산광역시: '울산', 세종특별자치시: '세종', 경기도: '경기', 강원특별자치도: '강원', 강원도: '강원', 충청북도: '충북',
  충청남도: '충남', 전북특별자치도: '전북', 전라북도: '전북', 전라남도: '전남', 전남광주통합특별시: '전남광주',
  경상북도: '경북', 경상남도: '경남', 제주특별자치도: '제주',
};
// 특별·광역시의 구·군은 '부산시 수영구'처럼 시 이름을 붙여 보여준다
const METRO_CITY = { 서울: '서울시', 부산: '부산시', 대구: '대구시', 인천: '인천시', 광주: '광주시', 대전: '대전시', 울산: '울산시' };
// 전남광주통합특별시(2026.7.1~)의 옛 광주광역시 자치구: 약칭 '광주특별시'를 붙인다
const JEONNAM_GWANGJU_GU = new Set(['동구', '서구', '남구', '북구', '광산구']);

// ---------------------------------------------------------------- 1) 합치고 단순화
const input = fs.readFileSync(SRC, 'utf8');
const cmd = `-i in.geojson -dissolve sgg copy-fields=sggnm,sidonm,sido
  -filter-islands min-area=30000
  -simplify interval=400 keep-shapes
  -o out.geojson format=geojson precision=0.00001`;
const result = await mapshaper.applyCommands(cmd.replace(/\s+/g, ' '), { 'in.geojson': input });
const gj = JSON.parse(result['out.geojson'].toString());

// 독도는 너무 작아 400m 단순화에서 사라진다 → 울릉군만 촘촘하게(60m) 다시 단순화해 바꿔 끼운다
{
  const cmdU = `-i in.geojson -filter "sggnm === '울릉군'" -dissolve sgg copy-fields=sggnm,sidonm,sido
    -simplify interval=60 keep-shapes -o out.geojson format=geojson precision=0.00001`;
  const ul = JSON.parse((await mapshaper.applyCommands(cmdU.replace(/\s+/g, ' '), { 'in.geojson': input }))['out.geojson'].toString());
  const target = gj.features.find((f) => f.properties.sggnm === '울릉군');
  if (!target || !ul.features[0]) throw new Error('울릉군을 찾지 못했어요');
  target.geometry = ul.features[0].geometry;
  const polys = target.geometry.type === 'MultiPolygon' ? target.geometry.coordinates.length : 1;
  if (polys < 3) throw new Error(`울릉군 조각이 ${polys}개뿐이에요 (독도가 빠졌을 수 있음)`);
}

// ---------------------------------------------------------------- 2) 투영 → SVG
const R = Math.PI / 180;
const merc = ([lon, lat]) => [lon, (Math.log(Math.tan(Math.PI / 4 + (lat * R) / 2)) / R)];
let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
const rings = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
gj.features.forEach((f) => rings(f.geometry).forEach((poly) => poly.forEach((ring) => ring.forEach((pt) => {
  const [x, y] = merc(pt);
  if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
}))));
const MARGIN = 8; const WIDTH = 900;
const K = WIDTH / (maxX - minX);
const toSvg = (pt) => { const [x, y] = merc(pt); return [MARGIN + (x - minX) * K, MARGIN + (maxY - y) * K]; };
const VIEW_W = +(WIDTH + MARGIN * 2).toFixed(1);
const VIEW_H = +((maxY - minY) * K + MARGIN * 2).toFixed(1);

const regions = gj.features.map((f) => {
  const p = f.properties;
  const prov = SIDO_SHORT[p.sidonm] || p.sidonm;
  const name = String(p.sggnm).replace(/\s+/g, '');
  let city = METRO_CITY[prov] || '';
  if (prov === '전남광주' && JEONNAM_GWANGJU_GU.has(name)) city = '광주특별시';
  let bx = Infinity; let by = Infinity; let ex = -Infinity; let ey = -Infinity; let sx = 0; let sy = 0; let n = 0;
  const parts = [];
  rings(f.geometry).forEach((poly) => poly.forEach((ring) => {
    const pts = ring.map(toSvg);
    pts.forEach(([x, y]) => {
      if (x < bx) bx = x; if (x > ex) ex = x; if (y < by) by = y; if (y > ey) ey = y;
      sx += x; sy += y; n += 1;
    });
    parts.push(`M ${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L ')} Z`);
  }));
  return {
    id: String(p.sgg), name, prov, sido: p.sidonm, city,
    d: parts.join(' '),
    cx: +(sx / n).toFixed(1), cy: +(sy / n).toFixed(1),
    bx: +bx.toFixed(1), by: +by.toFixed(1), bw: +(ex - bx).toFixed(1), bh: +(ey - by).toFixed(1),
  };
}).sort((a, b) => a.id.localeCompare(b.id));

// ---------------------------------------------------------------- 3) 옛 id → 새 id
// 옛 지도(2018 이전 통계청 코드, 251곳)의 시·도 앞자리
const OLD_PROV = { 11: '서울', 21: '부산', 22: '대구', 23: '인천', 24: '광주', 25: '대전', 26: '울산', 29: '세종', 31: '경기', 32: '강원', 33: '충북', 34: '충남', 35: '전북', 36: '전남', 37: '경북', 38: '경남', 39: '제주' };
const MERGED_PROV = { 광주: '전남광주', 전남: '전남광주' };   // 2026.7.1 통합
const byKey = new Map(regions.map((r) => [`${r.prov}|${r.name}`, r]));
const byName = new Map();
regions.forEach((r) => byName.set(r.name, [...(byName.get(r.name) || []), r]));

// 이름이 바뀌거나 나뉜 곳 (자동으로 못 찾는 것만). 첫 번째가 기본값.
const MANUAL = {
  23030: ['미추홀구'],                         // 인천 남구 → 미추홀구 (2018.7)
  23010: ['제물포구', '영종구'],               // 인천 중구 → 제물포구(내륙) / 영종구(영종도·용유) (2026.7)
  23020: ['제물포구'],                         // 인천 동구 → 제물포구 (2026.7)
  23080: ['서해구', '검단구'],                 // 인천 서구 → 서해구 / 검단구 (2026.7)
  31240: ['화성시만세구', '화성시효행구', '화성시병점구', '화성시동탄구'],   // 화성시 → 4개 구 (2026.2)
  33310: ['청주시청원구', '청주시상당구', '청주시서원구', '청주시흥덕구'], // 충북 청원군 → 청주시에 통합 (2014.7)
};
const EXTRA_KEYWORDS = { 영종구: ['인천공항', '공항', '을왕', '무의', '실미', '왕산'] };

// 행정동 이름 → 지역 (나뉜 지역을 '세부 장소' 글자로 고를 때 쓴다)
const GENERIC = new Set(['중앙', '중', '신', '신흥', '시내', '본', '역전', '대신', '신촌']);
const dongsBySgg = new Map();
JSON.parse(input).features.forEach((f) => {
  const { sgg, adm_nm: nm } = f.properties;
  const dong = nm.split(' ').pop().replace(/제?\d+(?:\.\d+)?(?=동$)/, '').replace(/(동|읍|면|가)$/, '');
  // '중앙'·'신' 처럼 메모에 흔히 나오는 말은 빼고, 지역을 가려낼 수 있는 이름만 쓴다
  if (dong.length >= 2 && !GENERIC.has(dong) && !/[·.]/.test(dong)) dongsBySgg.set(sgg, new Set([...(dongsBySgg.get(sgg) || []), dong]));
});

const legacyPath = path.join(OUT, 'kr-legacy-ids.json');
const legacy = fs.existsSync(legacyPath) ? JSON.parse(fs.readFileSync(legacyPath, 'utf8')) : {};
const oldMapPath = path.join(OUT, 'kr-map.json');
const oldMap = fs.existsSync(oldMapPath) ? JSON.parse(fs.readFileSync(oldMapPath, 'utf8')) : [];
const newIds = new Set(regions.map((r) => r.id));
const unresolved = [];

for (const old of oldMap) {
  if (newIds.has(old.id) || legacy[old.id]) continue;      // 그대로이거나 이미 대응표에 있음
  const oldProv = old.prov || OLD_PROV[old.id.slice(0, 2)] || '';
  const prov = MERGED_PROV[oldProv] || oldProv;
  const manual = MANUAL[old.id];
  let targets = [];
  if (manual) targets = manual.map((nm) => regions.find((r) => r.name === nm && (r.prov === prov || prov === '')) || regions.find((r) => r.name === nm));
  else {
    const exact = byKey.get(`${prov}|${old.name}`);
    if (exact) targets = [exact];
    else if ((byName.get(old.name) || []).length === 1) targets = byName.get(old.name);   // 군위군: 경북 → 대구
  }
  targets = targets.filter(Boolean);
  if (!targets.length) { unresolved.push(`${old.id} ${oldProv} ${old.name}`); continue; }
  if (targets.length === 1) { legacy[old.id] = targets[0].id; continue; }
  const keywords = {};
  targets.slice(1).forEach((t) => {
    [...(dongsBySgg.get(t.id) || []), ...(EXTRA_KEYWORDS[t.name] || [])].forEach((k) => { keywords[k] = t.id; });
  });
  legacy[old.id] = { default: targets[0].id, keywords };
}
// 대응표의 목적지가 또 바뀐 경우(다음 개편)를 따라간다
const follow = (id) => (typeof legacy[id] === 'string' && !newIds.has(id) ? follow(legacy[id]) : id);
for (const [k, v] of Object.entries(legacy)) {
  if (typeof v === 'string') legacy[k] = follow(v);
  else { v.default = follow(v.default); for (const kw of Object.keys(v.keywords)) v.keywords[kw] = follow(v.keywords[kw]); }
}

if (unresolved.length) {
  console.error(`옛 지역 ${unresolved.length}곳을 새 지도에서 찾지 못했어요. scripts/build-kr-map.mjs 의 MANUAL 에 넣어 주세요:\n  ${unresolved.join('\n  ')}`);
  process.exit(1);
}

// ---------------------------------------------------------------- 저장
fs.writeFileSync(path.join(OUT, 'kr-map.json'), JSON.stringify(regions));
fs.writeFileSync(legacyPath, `${JSON.stringify(legacy, null, 1)}\n`);
fs.writeFileSync(path.join(OUT, 'kr-map.meta.json'), `${JSON.stringify({
  version: VERSION,
  viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
  // 위도·경도 → 지도 좌표 변환값 (사진 위치로 지역 찾기 · js/data/photoLocate.js). 북쪽 끝은 메르카토르 y 를 위도로 되돌린 값
  projection: { west: +minX.toFixed(6), east: +maxX.toFixed(6), north: +((2 * Math.atan(Math.exp(maxY * R)) - Math.PI / 2) / R).toFixed(6), margin: MARGIN, width: WIDTH },
  count: regions.length,
  source: 'vuski/admdongkor (통계청 SGIS 행정동 경계)',
  attribution: '본 데이터는 통계청 통계지리정보서비스(SGIS, https://sgis.kostat.go.kr)에서 공공누리 제1유형으로 개방한 행정동 경계를 가공한 것이며(가공: vuski/admdongkor, https://github.com/vuski/admdongkor), CC BY 4.0으로 배포됩니다.',
  builtAt: new Date().toISOString().slice(0, 10),
}, null, 2)}\n`);

const size = (f) => `${(fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0)}KB`;
console.log(`시·군·구 ${regions.length}곳 (원자료 ver${VERSION}) · kr-map.json ${size('kr-map.json')} · viewBox 0 0 ${VIEW_W} ${VIEW_H}`);
console.log(`옛 id 대응: ${Object.keys(legacy).length}건`);
