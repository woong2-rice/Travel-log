// '여기서 무엇을 남길까' 질문 한 줄: 국내 시·군·구 → data/region-prompts.json, 해외 도시 → data/city-prompts.json
//   node scripts/build-region-prompts.mjs          다시 만들기
//   node scripts/build-region-prompts.mjs --check  만든 파일이 표와 같은지만 본다(다르면 종료 코드 1)
// 표는 data/research/korea_regions.csv (피클, 2026-12-31 확인, 256곳). region_id는 data/kr-map.json의 id 그대로다.
// 해외 표는 data/research/world_cities.csv (120곳, 2027-01-01 확인. 칸 설명은 docs/해외-도시-질문.md).
// 앱은 질문만 쓴다. 물건 · 풍경 칸은 뮤즈 도장 그림을 위해 표에만 남긴다.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const KR = { csv: new URL('data/research/korea_regions.csv', ROOT), out: new URL('data/region-prompts.json', ROOT) };
const WORLD = { csv: new URL('data/research/world_cities.csv', ROOT), out: new URL('data/city-prompts.json', ROOT) };

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = ''; if (row.some((v) => v !== '')) rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((k, j) => [k.replace(/^\uFEFF/, ''), (r[j] ?? '').trim()])));
}

export function buildPrompts(csvText) {
  const out = {};
  for (const r of parseCsv(csvText)) out[r.region_id] = r.question_ko;
  return out;
}

const list = (text) => String(text || '').split('|').map((t) => t.trim()).filter(Boolean);

/** 해외 도시: [{ name, also?, ids, byRegion?, q }] — 이름 칸은 js/data/stamps.js 의 도장과 같은 모양 */
export function buildCities(csvText) {
  return parseCsv(csvText).map((r) => ({
    name: r.name,
    ...(r.also ? { also: list(r.also) } : {}),
    ids: list(r.region_id),
    ...(r.show_by_region ? { byRegion: true } : {}),
    q: r.question_ko,
  }));
}

const krJson = () => JSON.stringify(buildPrompts(readFileSync(KR.csv, 'utf8')), null, 1) + '\n';
/** 도시 하나에 한 줄 */
const worldJson = () => `[\n${buildCities(readFileSync(WORLD.csv, 'utf8')).map((c) => ` ${JSON.stringify(c)}`).join(',\n')}\n]\n`;

// 직접 돌렸을 때만 (윈도우 경로와 한글 폴더 이름도 맞게 견준다)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = [['국내', KR.out, krJson()], ['해외', WORLD.out, worldJson()]];
  if (process.argv.includes('--check')) {
    // 윈도우 git 은 줄 끝을 CRLF 로 바꿔 둔다
    const wrong = files.filter(([, out, json]) => readFileSync(out, 'utf8').replaceAll('\r\n', '\n') !== json).map(([name]) => name);
    console.log(wrong.length ? `${wrong.join(' · ')} 질문 파일이 표와 달라요. node scripts/build-region-prompts.mjs 를 돌리세요` : '질문 파일이 표와 같아요');
    process.exit(wrong.length ? 1 : 0);
  }
  files.forEach(([name, out, json]) => {
    writeFileSync(out, json);
    console.log(`${name} 질문 ${Object.keys(JSON.parse(json)).length}곳을 썼어요`);
  });
}
