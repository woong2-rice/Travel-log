// 시·군·구 질문 256곳: 지도와 같은 id인지, 표와 파일이 같은지, 고르는 규칙
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPrompts, parseCsv } from '../scripts/build-region-prompts.mjs';
import { promptFor } from '../js/data/regionPrompts.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const csv = read('data/research/korea_regions.csv');
const prompts = JSON.parse(read('data/region-prompts.json'));
const mapIds = JSON.parse(read('data/kr-map.json')).map((r) => r.id);

test('지도의 256곳마다 질문이 하나씩 있다', () => {
  assert.equal(mapIds.length, 256);
  assert.deepEqual(Object.keys(prompts).sort(), [...mapIds].sort());
});

test('질문 파일은 표에서 그대로 만든 것이다', () => {
  assert.deepEqual(prompts, buildPrompts(csv));
});

test('표의 칸이 비지 않고 질문은 짧은 한 문장이다', () => {
  const rows = parseCsv(csv);
  assert.equal(rows.length, 256);
  for (const r of rows) {
    for (const k of ['region_id', 'name', 'object_1', 'object_2', 'landscape', 'season_best', 'question_ko', 'source_url', 'checked_on', 'status']) {
      assert.ok(r[k], `${r.region_id} ${k}`);
    }
    assert.ok(r.question_ko.endsWith('?') && r.question_ko.length <= 30, r.region_id);
  }
});

test('목록에서 처음 나오는 국내 지역의 질문을 고른다', () => {
  const data = { 11110: '종로 질문?', 26110: '부산 중구 질문?' };
  assert.equal(promptFor([{ scope: 'world', regionId: 'JP' }, { scope: 'domestic', regionId: '26110' }, { scope: 'domestic', regionId: '11110' }], data), '부산 중구 질문?');
  assert.equal(promptFor([{ scope: 'world', regionId: 'JP' }], data), '');
  assert.equal(promptFor([{ scope: 'domestic', regionId: '11110' }], null), '');
});
