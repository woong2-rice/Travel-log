// 비공개 사진 임시 주소 보관함 테스트. 저장소 루트에서:  node --test tests/signedUrls.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSignedUrls } from '../js/data/signedUrls.js';
import { photoRefFor, photoPathFromUrl, thumbPathFor } from '../js/data/api.js';

function setup({ missing = [], fail = false } = {}) {
  const calls = []; let t = 0; let n = 0;
  const state = { fail };
  const urls = createSignedUrls(async (paths, ttl) => {
    calls.push({ paths, ttl });
    if (state.fail) throw new Error('offline');
    n += 1;
    return new Map(paths.map((p) => [p, missing.includes(p) ? null : `${p}?t=${n}`]));
  }, { now: () => t });
  return { urls, calls, state, tick: (ms) => { t += ms; } };
}

test('같은 순간의 사진은 한 번에 묶고, 같은 사진은 한 번만 요청한다', async () => {
  const { urls, calls } = setup();
  assert.deepEqual(await Promise.all(['a', 'b', 'a'].map((p) => urls.get(p))), ['a?t=1', 'b?t=1', 'a?t=1']);
  assert.deepEqual(calls, [{ paths: ['a', 'b'], ttl: 3600 }]);
});

test('100장이 넘으면 나눠 요청한다', async () => {
  const { urls, calls } = setup();
  await Promise.all(Array.from({ length: 150 }, (_, i) => urls.get(`p${i}`)));
  assert.deepEqual(calls.map((c) => c.paths.length), [100, 50]);
});

test('만료 5분 전부터 새 주소를 만들고, fresh 는 바로 새로 만든다', async () => {
  const { urls, calls, tick } = setup();
  await urls.get('a');
  tick(54 * 60 * 1000); assert.equal(await urls.get('a'), 'a?t=1');
  tick(60 * 1000); assert.equal(await urls.get('a'), 'a?t=2');
  assert.equal(await urls.get('a', { fresh: true }), 'a?t=3');
  assert.equal(calls.length, 3);
});

test('없는 파일은 null 이고 보관하지 않는다', async () => {
  const { urls, calls } = setup({ missing: ['x'] });
  assert.equal(await urls.get('x'), null);
  await urls.get('x');
  assert.equal(calls.length, 2);
});

test('요청이 실패하면 오류를 알리고 다음에 다시 시도한다', async () => {
  const { urls, state } = setup({ fail: true });
  await assert.rejects(urls.get('a'));
  state.fail = false;
  assert.ok(await urls.get('a'));
});

test('로그아웃하면 비우고, 그 전에 시작한 요청은 남지 않는다', async () => {
  const { urls, calls } = setup();
  await urls.get('a');
  const pending = urls.get('b');
  await Promise.resolve();
  urls.clear();
  await pending;
  await urls.get('a'); await urls.get('b');
  assert.equal(calls.length, 4);
});

test('사진 이름표 ↔ 경로: 임시 주소에서도 같은 경로를 뽑는다', () => {
  const path = 'uid-1/abc.jpg';
  assert.equal(photoPathFromUrl(photoRefFor(path)), path);
  assert.equal(photoPathFromUrl(`https://x.supabase.co/storage/v1/object/sign/trip-photos/${path}?token=zz`), path);
  assert.equal(photoPathFromUrl('blob:https://a/b'), null);
  assert.equal(thumbPathFor(path), 'uid-1/thumbs/abc.webp');
});
