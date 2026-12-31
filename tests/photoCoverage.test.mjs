import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoCoverage, photoHint } from '../js/data/photoCoverage.js';

const m = (...rows) => new Map(rows.map((r, i) => [`k${i}`, r]));

test('사진 있는 단위만 센다', () => {
  assert.deepEqual(photoCoverage(m({ photoUrl: 'a' }, { photoUrl: null }, { photoUrl: 'b' })), { visited: 3, withPhoto: 2 });
  assert.deepEqual(photoCoverage(m({ photoUrl: 'a' }), 4), { visited: 4, withPhoto: 1 });   // 사진 없는 3곳은 Map 에 없다
  assert.deepEqual(photoCoverage(new Map(), 9), { visited: 9, withPhoto: 0 });
  assert.deepEqual(photoCoverage(null), { visited: 0, withPhoto: 0 });
  assert.deepEqual(photoCoverage(new Map()), { visited: 0, withPhoto: 0 });
});

test('안내 문구: 다녀온 곳이 없을 때', () => {
  assert.match(photoHint({ visited: 0, withPhoto: 0 }, 'domestic'), /아직 다녀온 곳이 없어요/);
});

test('안내 문구: 로그인 전 예시 지도', () => {
  assert.match(photoHint({ visited: 9, withPhoto: 0 }, 'domestic', true), /^예시 지도에는 사진이 없어요/);
});

test('안내 문구: 사진이 하나도 없을 때', () => {
  assert.equal(photoHint({ visited: 3, withPhoto: 0 }, 'domestic'), '다녀온 3개 시·도에 아직 사진이 없어요. 기록에 사진을 넣으면 그 자리에 보여요.');
  assert.equal(photoHint({ visited: 5, withPhoto: 0 }, 'world'), '다녀온 5곳에 아직 사진이 없어요. 기록에 사진을 넣으면 그 자리에 보여요.');
});

test('안내 문구: 일부·전부 사진이 있을 때', () => {
  assert.equal(photoHint({ visited: 4, withPhoto: 1 }, 'domestic'), '사진이 있는 시·도 1곳. 나머지 3곳은 사진을 넣으면 채워져요.');
  assert.equal(photoHint({ visited: 2, withPhoto: 2 }, 'world'), '사진이 있는 곳 2곳. 다녀온 곳 모두 사진이 있어요.');
});
