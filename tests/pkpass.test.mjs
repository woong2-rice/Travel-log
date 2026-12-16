// 애플 지갑 탑승권 파일(.pkpass) 읽기 테스트. 저장소 루트에서:  node --test tests/pkpass.test.mjs
// 진짜 .pkpass 는 서명된 ZIP 이다. 여기서는 node 의 zlib 로 같은 모양의 ZIP 을 직접 만들어 읽는다
// (앱은 서명을 확인하지 않는다 — 바코드 글자만 꺼내고, 그 뒤는 사진으로 읽었을 때와 같은 확인 단계를 거친다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readPkpassBytes, barcodeMessages, isPkpassFile, listZip } from '../js/lib/pkpass.js';
import { planBoardingPasses } from '../js/data/boardingPassImport.js';

const M1 = 'M1DESMARAIS/LUC       EABC123 YULFRAAC 0834 326J001A0025 100';
const M1B = 'M1DESMARAIS/LUC       EABC123 FRAGVALH 3664 327C012C0002 100';

/** 이름 → 내용 으로 ZIP 만들기 (stored=true 면 압축 안 함) */
function makeZip(files, { stored = false } = {}) {
  const enc = new TextEncoder();
  const locals = []; const centrals = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = typeof content === 'string' ? enc.encode(content) : content;
    const data = stored ? raw : deflateRawSync(raw);
    const nameB = enc.encode(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameB.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(stored ? 0 : 8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameB.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameB, data); centrals.push(central, nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

const passJson = (message, extra = {}) => JSON.stringify({
  formatVersion: 1, passTypeIdentifier: 'pass.example', boardingPass: { transitType: 'PKTransitTypeAir' },
  barcodes: [{ format: 'PKBarcodeFormatPDF417', message, messageEncoding: 'iso-8859-1' }], ...extra,
});

test('pass.json 의 barcodes[].message 를 꺼낸다 (압축된 ZIP)', async () => {
  const zip = makeZip({ 'manifest.json': '{}', 'pass.json': passJson(M1), 'icon.png': new Uint8Array([1, 2, 3]) });
  assert.deepEqual(await readPkpassBytes(zip), { messages: [M1] });
});

test('압축 안 한 ZIP 도 읽는다', async () => {
  const zip = makeZip({ 'pass.json': passJson(M1) }, { stored: true });
  assert.deepEqual(await readPkpassBytes(zip), { messages: [M1] });
});

test('옛 형식 barcode.message, QR 보다 PDF417 · Aztec 을 먼저, 같은 글자는 한 번만', () => {
  assert.deepEqual(barcodeMessages(JSON.stringify({ barcode: { format: 'PKBarcodeFormatQR', message: 'X' } })), ['X']);
  const both = JSON.stringify({
    barcodes: [{ format: 'PKBarcodeFormatQR', message: 'QR' }, { format: 'PKBarcodeFormatAztec', message: M1 }],
    barcode: { format: 'PKBarcodeFormatAztec', message: M1 },
  });
  assert.deepEqual(barcodeMessages(both), [M1, 'QR']);
  assert.deepEqual(barcodeMessages('﻿' + passJson(M1)), [M1]);      // BOM 이 붙어도
  assert.deepEqual(barcodeMessages('not json'), []);
});

test('.pkpasses (여러 장 묶음) 는 안의 .pkpass 를 모두 읽는다', async () => {
  const outer = makeZip({ 'a.pkpass': makeZip({ 'pass.json': passJson(M1) }), 'b.pkpass': makeZip({ 'pass.json': passJson(M1B) }) }, { stored: true });
  assert.deepEqual(await readPkpassBytes(outer), { messages: [M1, M1B] });
});

test('ZIP 이 아니거나 pass.json 이 없으면 오류', async () => {
  assert.deepEqual(await readPkpassBytes(new TextEncoder().encode('hello')), { error: 'not-zip' });
  assert.deepEqual(await readPkpassBytes(makeZip({ 'readme.txt': 'x' })), { error: 'no-pass' });
  assert.equal(listZip(new Uint8Array(10)), null);
});

test('파일 이름 · 종류로 알아본다', () => {
  assert.equal(isPkpassFile({ name: 'Boarding.PKPASS', type: '' }), true);
  assert.equal(isPkpassFile({ name: 'x', type: 'application/vnd.apple.pkpass' }), true);
  assert.equal(isPkpassFile({ name: 'photo.jpg', type: 'image/jpeg' }), false);
});

test('여러 장을 한 계획으로: 겹치는 구간은 한 번만, 못 읽은 장은 빼고', () => {
  const data = { airport: (code) => ({ YUL: { lat: 45.47, lon: -73.74 }, FRA: { lat: 50.03, lon: 8.56 }, GVA: { lat: 46.24, lon: 6.11 } })[code] };
  const now = new Date('2026-12-08T00:00:00Z');
  const plan = planBoardingPasses([M1, M1B, M1, 'garbage'], data, [], { now });
  assert.equal(plan.legs.length, 2);
  assert.equal(plan.passengerName, 'DESMARAIS/LUC');
  assert.deepEqual(plan.legs.map((l) => l.flight.flightNo), ['AC834', 'LH3664']);
  assert.ok(planBoardingPasses(['garbage'], data, [], { now }).error);
});
