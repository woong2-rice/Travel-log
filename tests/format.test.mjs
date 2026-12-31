import test from 'node:test';
import assert from 'node:assert/strict';
import { yearSentence } from '../js/lib/format.js';
import { nextIndex } from '../js/lib/listKeys.js';

test('결산 첫 문장: 새해에 아직 떠나지 않았으면 0번이라고 하지 않는다', () => {
  assert.equal(yearSentence(0, 4), '올해는 아직 떠나지 않았어요, 작년에는 4번 다녀왔어요.');
  assert.equal(yearSentence(0, 0), '올해는 아직 떠나지 않았어요.');
  assert.equal(yearSentence(0, undefined), '올해는 아직 떠나지 않았어요.');
});

test('결산 첫 문장: 작년과 견준다', () => {
  assert.equal(yearSentence(3, undefined), '올해 3번 떠났어요.');
  assert.equal(yearSentence(3, 3), '올해 3번 떠났어요, 작년과 같아요.');
  assert.equal(yearSentence(5, 2), '올해 5번 떠났어요, 작년보다 3번 많아요.');
  assert.equal(yearSentence(1, 4), '올해 1번 떠났어요, 작년보다 3번 적어요.');
});

test('후보 목록: 화살표로 처음과 끝을 돌아가며 고른다', () => {
  assert.equal(nextIndex(-1, 'ArrowDown', 3), 0);
  assert.equal(nextIndex(-1, 'ArrowUp', 3), 2);
  assert.equal(nextIndex(2, 'ArrowDown', 3), 0);
  assert.equal(nextIndex(0, 'ArrowUp', 3), 2);
  assert.equal(nextIndex(-1, 'ArrowDown', 0), -1);
});
