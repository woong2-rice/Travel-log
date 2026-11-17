// 사진을 긴 변 1080px · JPEG로 줄여 업로드 용량을 아낀다. (기존 앱은 480px — 슬라이드에서 흐려져 키움)

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';         // 공개 버킷 사진을 canvas 로 다시 그려도 오염(taint)되지 않게
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('사진을 읽지 못했어요.'));
    img.src = src;
  });
}

async function resize(source, maxSide, type, quality) {
  const blobUrl = source instanceof Blob ? URL.createObjectURL(source) : null;
  try {
    const img = await loadImage(blobUrl || source);
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    if (!blob) throw new Error('사진을 변환하지 못했어요.');
    return blob;
  } finally {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  }
}

export function compressImage(file, maxSide = 1080, quality = 0.72) {
  return resize(file, maxSide, 'image/jpeg', quality);
}

/**
 * 지도용 썸네일: 긴 변 512px WebP. source 는 Blob 또는 사진 URL.
 * WebP 인코딩을 못 하는 브라우저(구형 Safari)는 PNG 를 돌려주므로, 그때는 JPEG 로 다시 만든다.
 */
export async function makeThumbnail(source, maxSide = 512) {
  const webp = await resize(source, maxSide, 'image/webp', 0.75);
  if (webp.type === 'image/webp') return webp;
  return resize(source, maxSide, 'image/jpeg', 0.75);
}
