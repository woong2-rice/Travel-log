// 오프라인에서도 열리려면 앱이 쓰는 파일이 모두 서비스워커 저장 목록에 있어야 한다.
// 새 파일을 만들고 sw.js 에 넣는 것을 잊거나, 없는 파일을 넣으면(설치 전체가 실패한다) 여기서 걸린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const sw = readFileSync(new URL('sw.js', root), 'utf8');
const shell = [...sw.match(/const SHELL_ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const filesIn = (dir, ext) => readdirSync(new URL(`${dir}/`, root), { recursive: true })
  .map((f) => `${dir}/${String(f).replaceAll('\\', '/')}`).filter((f) => f.endsWith(ext));

test('저장 목록: 모든 JS 모듈과 CSS 파일이 들어 있다', () => {
  const missing = [...filesIn('js', '.js'), ...filesIn('styles', '.css')].filter((f) => !shell.includes(f));
  assert.deepEqual(missing, []);
});

test('저장 목록: 적힌 파일이 모두 있고 두 번 적힌 것이 없다', () => {
  const gone = shell.filter((f) => f !== './' && !existsSync(new URL(f.split('?')[0], root)));
  assert.deepEqual(gone, []);
  assert.equal(new Set(shell).size, shell.length);
});
