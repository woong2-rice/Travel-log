// 애플 지갑 탑승권 파일(.pkpass) → 바코드 글자(raw 문자열). 파일은 이 기기 안에서만 읽고 어디에도 올리지 않는다.
// .pkpass 는 ZIP 파일이고, 그 안의 pass.json 에 바코드 내용이 글자로 들어 있다 (barcodes[].message, 옛 형식은 barcode.message).
// 그래서 사진처럼 바코드 그림을 읽을 필요가 없고, ZXing 도 받지 않는다 → 오프라인에서도 된다.
// ZIP 풀기는 브라우저 기본 기능(DecompressionStream 'deflate-raw')만 쓴다. 외부 라이브러리 없음.
//   지원: 아이폰 사파리 16.4+, 안드로이드 크롬 80+ (그보다 옛 브라우저는 '파일을 열 수 없어요' 안내)
// 여러 장이 묶인 .pkpasses 파일(ZIP 안에 .pkpass 여러 개)도 받아서 모두 읽는다.

const SIG_EOCD = 0x06054b50;      // ZIP 끝 표시 (End of central directory)
const SIG_CENTRAL = 0x02014b50;   // 파일 목록 한 줄
const SIG_LOCAL = 0x04034b50;     // 파일 본문 앞 머리

/** 파일 이름이나 종류로 .pkpass(.pkpasses)인지 */
export function isPkpassFile(file) {
  const name = (file?.name || '').toLowerCase();
  const type = (file?.type || '').toLowerCase();
  return name.endsWith('.pkpass') || name.endsWith('.pkpasses') || type.includes('pkpass');
}

/** ZIP 바이트 → [{ name, method, offset, compressedSize }] (목록만, 풀지 않음). ZIP 이 아니면 null */
export function listZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // 끝 표시는 맨 뒤 22바이트 + 주석(최대 65535) 안에 있다
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i -= 1) {
    if (view.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const out = [];
  for (let n = 0; n < count; n += 1) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== SIG_CENTRAL) return null;
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const offset = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    out.push({ name, method, offset, compressedSize });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** 목록 한 줄 → 풀린 바이트 */
async function readEntry(bytes, entry) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const p = entry.offset;
  if (view.getUint32(p, true) !== SIG_LOCAL) throw new Error('zip: bad local header');
  const start = p + 30 + view.getUint16(p + 26, true) + view.getUint16(p + 28, true);
  const data = bytes.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return data;                       // 압축 안 함
  if (entry.method !== 8) throw new Error(`zip: method ${entry.method}`);
  if (typeof DecompressionStream === 'undefined') throw new Error('zip: no DecompressionStream');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** pass.json 글자 → 바코드 글자 목록 (PDF417 · Aztec 먼저). 탑승권이 아니어도 바코드가 있으면 돌려준다 */
export function barcodeMessages(passJsonText) {
  let pass;
  try { pass = JSON.parse(passJsonText.replace(/^﻿/, '')); } catch { return []; }
  const codes = [...(Array.isArray(pass?.barcodes) ? pass.barcodes : []), pass?.barcode].filter((b) => b && typeof b.message === 'string' && b.message);
  const rank = (b) => (/PDF417|Aztec/i.test(b.format || '') ? 0 : 1);
  const seen = new Set();
  return codes.sort((a, b) => rank(a) - rank(b))
    .map((b) => b.message)
    .filter((m) => (seen.has(m) ? false : (seen.add(m), true)));
}

/**
 * .pkpass(.pkpasses) 바이트 → 바코드 글자 목록.
 *   { messages: ['M1…', …] } 또는 { error: 'not-zip' | 'no-pass' | 'unsupported' }
 */
export async function readPkpassBytes(bytes, depth = 0) {
  const entries = listZip(bytes);
  if (!entries) return { error: 'not-zip' };
  try {
    const pass = entries.find((e) => e.name === 'pass.json');
    if (pass) {
      const text = new TextDecoder().decode(await readEntry(bytes, pass));
      return { messages: barcodeMessages(text) };
    }
    // .pkpasses: 안에 든 .pkpass 를 하나씩 (한 겹만)
    const inner = depth === 0 ? entries.filter((e) => e.name.toLowerCase().endsWith('.pkpass')) : [];
    if (!inner.length) return { error: 'no-pass' };
    const messages = [];
    for (const e of inner) {
      const r = await readPkpassBytes(await readEntry(bytes, e), depth + 1);
      if (r.messages) messages.push(...r.messages.filter((m) => !messages.includes(m)));
    }
    return { messages };
  } catch (err) {
    console.error(err);
    return { error: 'unsupported' };
  }
}

/** 파일 → 바코드 글자 목록 (readPkpassBytes 와 같은 모양) */
export async function readPkpassFile(file) {
  return readPkpassBytes(new Uint8Array(await file.arrayBuffer()));
}
