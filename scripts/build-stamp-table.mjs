// 도장을 찍을 수 있는 도시의 표 만들기 → js/data/stampTable.js
//   node scripts/build-stamp-table.mjs          다시 만들기
//   node scripts/build-stamp-table.mjs --check  만든 파일이 표와 같은지만 본다(다르면 종료 코드 1)
// 국내: data/research/stamp_cities_kr.csv (도장 이름, 도시, 시·도) + data/kr-map.json 의 지역 id. 구가 나뉜 시는 구를 모두 묶는다.
// 해외: data/research/world_cities.csv (도장 이름 = city_id) + 아래 EXTRA. 지도에 없는 곳(마카오 · 괌 · 홍콩 · 싱가포르)은 넣을 수 없다.
// 그림이 들어왔는지는 여기 적지 않는다. js/data/stampFiles.js (scripts/import-stamps.py 가 만든다)에 있는 것만 화면에 나온다.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './build-region-prompts.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8');
const OUT = new URL('js/data/stampTable.js', ROOT);

// 지도 지역이 곧 그 도시인 해외 도시: 이름을 안 적어도 찍는다. 현 · 주처럼 도시보다 넓은 곳은 넣지 않는다 (틀린 도장이 나온다)
const WHOLE = new Set(['tokyo', 'london', 'shanghai', 'beijing', 'kualalumpur', 'bali', 'berlin', 'vienna', 'prague', 'brussels']);
// 질문 표에는 없지만 도장이 있는 도시
const EXTRA = [{ city_id: 'saga', name: '사가', also: '', region_id: 'jpn-1827' }];
// 도장에서만 더 알아듣는 이름
const ALSO = { taipei: ['타이페이'] };
const METRO = new Set(['서울', '부산', '대구', '인천', '대전', '울산', '세종', '제주']);

const split = (t) => String(t || '').split('|').map((v) => v.trim()).filter(Boolean);

export function krRows(csvText, krMap) {
  return parseCsv(csvText).map(({ key, name, prov }) => {
    const ids = krMap.filter((r) => r.prov === prov && (METRO.has(prov) || (r.city || r.name).startsWith(name))).map((r) => r.id);
    return { key, name, scope: 'domestic', ids, whole: true };
  });
}

export function worldRows(csvText) {
  return [...parseCsv(csvText), ...EXTRA].map((r) => {
    const also = [...new Set([...split(r.also), ...(ALSO[r.city_id] || [])])];
    return { key: r.city_id, name: r.name, ...(also.length ? { also } : {}), scope: 'world', ids: split(r.region_id), whole: WHOLE.has(r.city_id) };
  });
}

export function tableText() {
  const rows = [...krRows(read('data/research/stamp_cities_kr.csv'), JSON.parse(read('data/kr-map.json'))), ...worldRows(read('data/research/world_cities.csv'))];
  return `// 도장을 찍을 수 있는 도시와 지도 지역. scripts/build-stamp-table.mjs 가 만든다 (손으로 고치지 않는다).
// whole: 지도 지역이 곧 그 도시. 아니면 '세부 장소'에 도시 이름을 적었을 때만 찍는다. 그림이 있는 도장은 stampFiles.js 에 있다.
export const STAMP_TABLE = [
${rows.map((r) => `  ${JSON.stringify(r)},`).join('\n')}
];
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = tableText();
  if (process.argv.includes('--check')) {
    const same = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === text;
    console.log(same ? '도장 표가 원본과 같습니다.' : '도장 표가 원본과 다릅니다. node scripts/build-stamp-table.mjs 로 다시 만드세요.');
    if (!same) process.exitCode = 1;
  } else {
    writeFileSync(OUT, text);
    console.log(`도장 표 ${text.split('\n').filter((l) => l.startsWith('  {')).length}곳을 만들었습니다.`);
  }
}
