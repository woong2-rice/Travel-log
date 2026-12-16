// 국내 지도 새 버전 확인 스크립트의 비교 부분 테스트.  node --test tests/krMapCheck.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { latestVersion, compareVersions } from '../scripts/check-kr-map-update.mjs';

test('verYYYYMMDD 폴더 중 가장 새 것을 고른다 (다른 폴더는 무시)', () => {
  assert.equal(latestVersion(['ver20250401', 'ver20261001', 'docs', 'ver20260701', 'verX']), '20261001');
  assert.equal(latestVersion(['docs']), null);
});

test('지금 지도와 비교', () => {
  assert.equal(compareVersions('20261001', '20270101').status, 'new');
  assert.equal(compareVersions('20261001', '20261001').status, 'same');
  assert.equal(compareVersions('20261001', '20260701').status, 'same');
  assert.equal(compareVersions('20261001', null).status, 'unknown');
  assert.equal(compareVersions('unknown', '20261001').status, 'unknown');
  assert.match(compareVersions('20261001', '20270101').message, /2027-01-01/);
});
