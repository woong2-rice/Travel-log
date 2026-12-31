// 시·군·구마다 '여기서 무엇을 남길까' 질문 한 줄 → data/region-prompts.json
//   node scripts/build-region-prompts.mjs          다시 만들기
//   node scripts/build-region-prompts.mjs --check  만든 파일이 표와 같은지만 본다(다르면 종료 코드 1)
// 표는 data/research/korea_regions.csv (피클, 2026-12-31 확인, 256곳). region_id는 data/kr-map.json의 id 그대로다.
// 앱은 질문만 쓴다. 물건 · 풍경 칸은 뮤즈 도장 그림을 위해 표에만 남긴다.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const CSV = new URL('data/research/korea_regions.csv', ROOT);
const OUT = new URL('data/region-prompts.json', ROOT);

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

// 직접 돌렸을 때만 (윈도우 경로와 한글 폴더 이름도 맞게 견준다)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const json = JSON.stringify(buildPrompts(readFileSync(CSV, 'utf8')), null, 1) + '\n';
  if (process.argv.includes('--check')) {
    const same = readFileSync(OUT, 'utf8').replaceAll('\r\n', '\n') === json;   // 윈도우 git 은 줄 끝을 CRLF 로 바꿔 둔다
    console.log(same ? '질문 파일이 표와 같아요' : '질문 파일이 표와 달라요. node scripts/build-region-prompts.mjs 를 돌리세요');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(OUT, json);
  console.log(`질문 ${Object.keys(JSON.parse(json)).length}곳을 썼어요`);
}
