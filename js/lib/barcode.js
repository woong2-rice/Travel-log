// 사진 → 탑승권 바코드 글자(raw 문자열). 사진은 이 기기 안에서만 읽고 어디에도 올리지 않는다.
// 바코드 읽기는 ZXing(@zxing/library)을 쓴다 — 아이폰 사파리는 BarcodeDetector 가 없어서,
// 안드로이드 크롬도 같은 길로 통일했다 (기기마다 갈라지지 않게 구현은 하나).
// 라이브러리는 api.js 의 supabase-js 처럼 jsDelivr 의 +esm 경로로, 처음 쓸 때 한 번만 받는다
// (sw.js 가 cdn.jsdelivr.net 을 런타임 캐시하므로 두 번째부터는 오프라인에서도 열린다).
const ZXING_ESM = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.23.0/+esm';

let pending = null;

/** ZXing 을 불러온다 (한 번만). 실패하면 다음에 다시 시도한다. */
export function loadZxing() {
  pending ||= import(ZXING_ESM)
    .then((mod) => (mod.MultiFormatReader ? mod : mod.default))
    .catch((err) => { pending = null; throw err; });
  return pending;
}

/** RGBA 픽셀({ data, width, height }) → 밝기 한 칸씩 (ZXing 이 받는 모양) */
export function toLuminance({ data, width, height }) {
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < out.length; i += 1, p += 4) {
    out[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
  }
  return out;
}

/** 밝기 배열을 시계 방향으로 90도 돌린다 (세로로 찍힌 PDF417 탑승권용) */
export function rotateLuminance(lum, width, height) {
  const out = new Uint8ClampedArray(lum.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) out[x * height + (height - 1 - y)] = lum[y * width + x];
  }
  return out;
}

/**
 * 픽셀 → 바코드 글자. 못 찾으면 null.
 *   zx: loadZxing() 결과 (테스트에서는 node 의 @zxing/library 를 넣는다)
 *   탑승권은 PDF417(가로로 긴 것) · Aztec(정사각형)이 대부분이고, 항공사 앱 화면은 QR 도 있다.
 */
export function decodePixels(zx, img) {
  const hints = new Map([
    [zx.DecodeHintType.POSSIBLE_FORMATS, [zx.BarcodeFormat.PDF_417, zx.BarcodeFormat.AZTEC, zx.BarcodeFormat.QR_CODE, zx.BarcodeFormat.DATA_MATRIX]],
    [zx.DecodeHintType.TRY_HARDER, true],
  ]);
  const reader = new zx.MultiFormatReader();
  const lum = toLuminance(img);
  const tries = [[lum, img.width, img.height], [rotateLuminance(lum, img.width, img.height), img.height, img.width]];
  for (const [l, w, hgt] of tries) {
    try {
      const bitmap = new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(l, w, hgt)));
      const text = reader.decode(bitmap, hints)?.getText();
      if (text) return text;
    } catch { /* 이 방향에서는 못 찾음 → 다음 방향 */ }
  }
  return null;
}

/** 사진 파일 → 바코드 글자 (못 찾으면 null). 큰 사진은 줄여 읽고, 안 되면 조금 더 크게 다시 읽는다. */
export async function readBarcodeFromFile(file) {
  const zx = await loadZxing();
  const bitmap = await createImageBitmap(file);
  try {
    const sides = [1600, 2600];
    for (const max of sides) {
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const w = Math.round(bitmap.width * scale); const hgt = Math.round(bitmap.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = hgt;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0, w, hgt);
      const text = decodePixels(zx, ctx.getImageData(0, 0, w, hgt));
      if (text) return text;
      if (scale === 1) break;                      // 이미 원본 크기로 읽었다
    }
    return null;
  } finally {
    bitmap.close?.();
  }
}
