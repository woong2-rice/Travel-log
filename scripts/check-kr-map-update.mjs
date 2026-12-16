// 국내 지도 새 버전 확인 (1월 · 7월 정기 점검용, 읽기만 한다)
//
// 쓰는 법 (저장소 루트에서):  node scripts/check-kr-map-update.mjs
//   지금 지도(data/kr-map.meta.json 의 version)와 vuski/admdongkor 의 가장 새 verYYYYMMDD 폴더를 비교해서 알려 준다.
//   새 버전이 있으면 README '국내 지도 갱신' 순서대로 build-kr-map.mjs 를 돌린다. 이 스크립트는 아무것도 바꾸지 않는다.
//   GitHub 공개 API(로그인 없이 시간당 60번)를 쓴다. GITHUB_TOKEN 이 있으면 함께 보낸다.
// 세계 지도(나라 단위)는 자동으로 확인할 원자료가 없어 docs/행정구역-점검.md 의 목록으로 사람이 확인한다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_API = 'https://api.github.com/repos/vuski/admdongkor/contents';

/** 폴더 이름 목록 → 가장 새 'YYYYMMDD' (없으면 null) */
export function latestVersion(names) {
  const vers = names.map((n) => (/^ver(\d{8})$/.exec(n) || [])[1]).filter(Boolean).sort();
  return vers.at(-1) || null;
}

/** 지금 버전 · 가장 새 버전 → { status: 'new' | 'same' | 'unknown', message } */
export function compareVersions(current, latest) {
  const fmt = (v) => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
  if (!latest) return { status: 'unknown', message: '원자료 저장소에서 verYYYYMMDD 폴더를 찾지 못했어요. 저장소 구조가 바뀌었는지 직접 확인해 주세요.' };
  if (!/^\d{8}$/.test(current || '')) return { status: 'unknown', message: `지금 지도의 기준일을 읽지 못했어요 (data/kr-map.meta.json version: ${current}). 가장 새 원자료는 ${fmt(latest)} 이에요.` };
  if (latest > current) return { status: 'new', message: `새 행정구역 자료가 있어요: ${fmt(latest)} (지금 지도는 ${fmt(current)}). README '국내 지도 갱신' 순서대로 다시 만들어 주세요.` };
  return { status: 'same', message: `지금 지도(${fmt(current)})가 가장 새 자료예요. 바꿀 것 없음.` };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const meta = JSON.parse(fs.readFileSync(path.join(root, 'data/kr-map.meta.json'), 'utf8'));
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'travel-log-map-check' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(REPO_API, { headers });
  if (!res.ok) { console.error(`원자료 목록을 받지 못했어요 (HTTP ${res.status}). 잠시 뒤 다시 돌리거나 https://github.com/vuski/admdongkor 를 직접 열어 보세요.`); process.exit(2); }
  const list = await res.json();
  const names = (Array.isArray(list) ? list : []).filter((x) => x.type === 'dir').map((x) => x.name);
  const r = compareVersions(meta.version, latestVersion(names));
  console.log(r.message);
  if (r.status === 'new') process.exitCode = 1;     // 새 버전이 있으면 1 (나중에 자동 점검에 붙일 때 알림 조건으로 쓸 수 있게)
}

// 윈도우(드라이브 문자 · 한글 경로)에서도 맞도록 URL 로 바꿔 비교한다
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
