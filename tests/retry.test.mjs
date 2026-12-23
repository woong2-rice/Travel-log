// 로그인 직후 거부된 요청 다시 시도. 저장소 루트에서:  node --test tests/retry.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { retryWhenTokenRefused } from '../js/lib/retry.js';

const run = async (errors) => {
  let calls = 0; const slept = [];
  const task = async () => { const e = errors[calls]; calls += 1; if (e) throw e; return 'ok'; };
  const out = await retryWhenTokenRefused(task, { sleep: async (ms) => { slept.push(ms); } }).catch((e) => e);
  return { out, calls, slept };
};
const refused = Object.assign(new Error('JWT issued at future'), { code: 'PGRST303' });

test('토큰이 거부되면 기다렸다가 다시 시도한다', async () => {
  assert.deepEqual(await run([refused]), { out: 'ok', calls: 2, slept: [1200] });
});
test('계속 거부되면 세 번째에서 오류를 알린다', async () => {
  assert.deepEqual(await run([refused, refused, refused]), { out: refused, calls: 3, slept: [1200, 2500] });
});
test('다른 오류는 바로 알린다', async () => {
  const other = Object.assign(new Error('x'), { code: '42P01' });
  assert.deepEqual(await run([other]), { out: other, calls: 1, slept: [] });
});
