// CSV → 기록. 'CSV 내려받기'로 받은 파일을 그대로 다시 올릴 수 있고,
// 같은 열 이름을 쓴 엑셀 파일이나 예전 버전에서 받은 CSV(지역ID 열 없음)도 받는다.
// 여러 지역 여행: '경로ID' 열(domestic:11140|world:jpn-1852)이 있으면 그대로, 없으면 '지역' 열의 'A > B > C'를 이름으로 찾는다.
//
// 결과는 바로 저장하지 않고 '계획'으로 돌려준다 → 화면에서 미리 보여주고 확인을 받은 뒤 저장.
//   { ready: [기록…], duplicates: n, skipped: [{ line, reason }] }
import { parseCsv } from '../lib/csv.js';
import { COST_KEYS } from '../lib/format.js';

// 열 이름(여러 표기 허용) → 필드
const COLUMNS = {
  startDate: ['시작일', '떠난 날', '시작'],
  endDate: ['종료일', '돌아온 날', '종료'],
  scope: ['구분', '국내/해외'],
  status: ['상태'],
  region: ['지역', '지역명'],
  regionId: ['지역ID', '지역id', '지역 ID'],
  routeIds: ['경로ID', '경로 ID', '지역ID목록'],
  companion: ['동행'],
  place: ['세부장소', '세부 장소'],
  note: ['메모'],
  flight: ['항공료', '항공'],
  lodging: ['숙박비', '숙박'],
  transport: ['교통비', '교통'],
  food: ['식비'],
  other: ['기타비용', '기타'],
};

const STATUS = {
  visited: ['다녀옴', '다녀왔어요', 'visited', '방문'],
  planned: ['예정', '계획 중', '계획중', '계획', 'planned'],
  wishlist: ['위시리스트', '가고 싶어요', '가고싶어요', 'wishlist'],
};

const norm = (t) => String(t ?? '').trim();
const digits = (v) => Number(String(v ?? '').replace(/[^\d]/g, '')) || 0;

/** '2025-5-3', '2025.05.03', '2025/05/03', '20250503' → '2025-05-03' (아니면 null) */
export function normalizeDate(v) {
  const t = norm(v);
  if (!t) return null;
  const m = t.match(/^(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})일?$/) || t.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (!m) return undefined;                              // 적혀 있지만 읽을 수 없음
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return undefined;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 지역 이름 → id. 같은 이름이 여러 곳(예: 중구)이면 '부산 중구'처럼 시·도를 앞에 붙여야 한다. */
function buildResolver(maps) {
  const byName = { domestic: new Map(), world: new Map() };
  // 띄어쓰기는 무시하고 찾는다 ('전주시 완산구' = '전주시완산구')
  const add = (scope, name, id) => {
    const key = name.replace(/\s+/g, '');
    if (!byName[scope].has(key)) byName[scope].set(key, new Set());
    byName[scope].get(key).add(id);
  };
  maps.kr.forEach((r) => {
    add('domestic', r.name, r.id);
    if (r.prov) add('domestic', `${r.prov} ${r.name}`, r.id);
    if (r.city) add('domestic', `${r.city.replace(/(특별)?시$/, '')} ${r.name}`, r.id);    // '광주 동구', '부산 수영구'
    const l = maps.label('domestic', r.id);
    add('domestic', l.full, r.id);                                                  // '부산시 수영구' (내려받기 표기)
  });
  maps.world.forEach((r) => {
    add('world', r.name, r.id);                          // '후쿠오카현 · 일본'
    const short = r.name.includes('·') ? r.name.split('·')[0].trim() : r.name;
    add('world', short, r.id);                            // '후쿠오카현'
    if (r.name.includes('·')) add('world', `${r.name.split('·')[1].trim()} ${short}`, r.id);   // '일본 후쿠오카현' (내려받기 표기)
  });

  return function resolve(scope, name, id, extra = {}) {
    if (id && scope && maps.region(scope, id)) return { id };
    if (id && !scope) {                                  // 국내/해외를 모르면 양쪽에서 (섞인 여행의 경로ID)
      const sc = ['domestic', 'world'].find((s2) => maps.region(s2, id));
      if (sc) return { scope: sc, id };
    }
    // 예전에 받은 CSV 의 옛 지역ID (행정구역 개편 전) → 새 id
    if (id && scope !== 'world') {
      const moved = maps.migrate({ scope: 'domestic', regionId: id, place: extra.place, note: extra.note });
      if (moved) return { scope: 'domestic', id: moved.regionId };
    }
    const scopes = scope ? [scope] : ['domestic', 'world'];
    let key = norm(name).replace(/\s+/g, ' ');
    // '부산광역시 중구' → '부산 중구'
    key = key.replace(/^전남광주\S*\s/, '전남광주 ').replace(/^(?!전남광주)(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)\S*\s/, '$1 ');
    // 옛 표기: '전남 여수시' → 전남광주, '광주 동구'는 위 '광주 동구' 별칭으로 찾는다
    key = key.replace(/^전남 /, '전남광주 ');
    const found = [];
    key = key.replace(/\s+/g, '');
    scopes.forEach((sc) => (byName[sc].get(key) || []).forEach((rid) => found.push({ scope: sc, id: rid })));
    if (found.length === 1) return found[0];
    if (found.length > 1) return { error: `'${name}' 지역이 여러 곳이에요. '부산 중구'처럼 시·도를 붙이거나 지역ID 열을 넣어 주세요.` };
    return { error: `'${name}' 지역을 지도에서 찾지 못했어요.` };
  };
}

const dupKey = (e) => [e.scope, e.regionId, e.status, e.startDate || '', e.endDate || ''].join('|');

export function planImport(text, maps, existing) {
  const rows = parseCsv(text);
  if (!rows.length) return { error: '파일이 비어 있어요.' };
  const header = rows[0].map(norm);
  const col = {};
  Object.entries(COLUMNS).forEach(([field, names]) => {
    const i = header.findIndex((hd) => names.includes(hd));
    if (i !== -1) col[field] = i;
  });
  if (col.region === undefined && col.regionId === undefined) {
    return { error: "첫 줄에 '지역' 열이 없어요. 'CSV 내려받기'로 받은 파일 형식에 맞춰 주세요." };
  }

  const resolve = buildResolver(maps);
  const seen = new Set(existing.map(dupKey));
  const ready = []; const skipped = []; let duplicates = 0;
  const get = (r, f) => (col[f] === undefined ? '' : norm(r[col[f]]));

  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;                                 // 엑셀 행 번호와 맞춤 (머리글이 1행)
    const scopeText = get(r, 'scope');
    const scope = scopeText === '국내' ? 'domestic' : scopeText === '해외' ? 'world' : null;
    const statusText = get(r, 'status');
    const status = statusText ? Object.keys(STATUS).find((k) => STATUS[k].includes(statusText)) : 'visited';
    if (!status) { skipped.push({ line, reason: `상태 '${statusText}'를 알 수 없어요.` }); return; }

    // 지역 목록: 경로ID → 'A > B > C' 이름 → 지역 하나 순서로 찾는다
    const extra = { place: get(r, 'place'), note: get(r, 'note') };
    const routeText = get(r, 'routeIds');
    const names = get(r, 'region').split(/\s*>\s*/).filter(Boolean);
    let stops;
    if (routeText) {
      stops = routeText.split('|').map((t) => t.trim()).filter(Boolean).map((t) => {
        const [sc0, id] = t.includes(':') ? t.split(':') : [scope, t];
        const want = sc0 === 'world' || sc0 === 'domestic' ? sc0 : scope;
        const w = resolve(want, '', id, extra);
        return w.error ? w : { ...w, scope: w.scope || want };      // 맞는 id 면 resolve 는 범위를 안 돌려준다
      });
    } else if (names.length > 1 && !get(r, 'regionId')) {
      stops = names.map((n, i) => resolve(i === 0 ? scope : null, n, '', extra));    // 섞인 여행: 둘째부터는 국내 · 해외 모두에서
    } else {
      stops = [resolve(scope, names.length > 1 ? names[0] : get(r, 'region'), get(r, 'regionId'), extra)];
    }
    const bad = stops.find((w) => w.error || !w.id);
    if (bad) { skipped.push({ line, reason: bad.error || '경로ID 를 읽지 못했어요.' }); return; }
    const regions = [];
    stops.forEach((w) => {
      const sc0 = w.scope || scope || 'domestic';
      const reg = maps.region(sc0, w.id);
      if (reg && !regions.some((x) => x.scope === sc0 && x.regionId === reg.id)) regions.push({ scope: sc0, regionId: reg.id, regionName: reg.name, visitDate: null });
    });
    if (!regions.length) { skipped.push({ line, reason: '지역을 지도에서 찾지 못했어요.' }); return; }
    const [first] = regions;
    const sc = first.scope;

    let startDate = normalizeDate(get(r, 'startDate'));
    let endDate = normalizeDate(get(r, 'endDate'));
    if (startDate === undefined || endDate === undefined) { skipped.push({ line, reason: '날짜 형식을 읽지 못했어요. 2025-05-03 처럼 적어 주세요.' }); return; }
    if (status === 'wishlist') { startDate = null; endDate = null; }
    else if (!startDate) { skipped.push({ line, reason: '시작일이 비어 있어요.' }); return; }
    if (endDate && startDate && endDate < startDate) { skipped.push({ line, reason: '종료일이 시작일보다 빨라요.' }); return; }

    const costs = Object.fromEntries(COST_KEYS.map((k) => [k, digits(get(r, k))]));
    if (!regions.some((x) => x.scope === 'world')) costs.flight = 0;     // 항공료는 해외 지역이 있는 여행에만

    const entry = {
      scope: sc, regionId: first.regionId, regionName: first.regionName, status,
      ...(regions.length > 1 ? { regions } : {}),
      startDate, endDate: endDate || startDate,
      companion: get(r, 'companion'), place: get(r, 'place'), note: get(r, 'note'), costs,
    };
    const key = dupKey(entry);
    if (seen.has(key)) { duplicates += 1; return; }
    seen.add(key);
    ready.push(entry);
  });

  return { ready, duplicates, skipped, total: rows.length - 1 };
}
