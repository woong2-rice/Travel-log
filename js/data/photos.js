// 지도 사진 모드용 썸네일 로더.
//   1) 캐시(Cache Storage, 없으면 IndexedDB)에 있으면 바로
//   2) 없으면 썸네일(<uid>/thumbs/<uuid>.webp)을 임시 주소로 받는다
//   3) 썸네일이 아직 없는 예전 사진이면, 원본으로 512px 썸네일을 만들어 올리고(내 사진일 때만) 캐시에 넣는다
// 결과는 { url: blob: URL, w, h } — 같은 사진은 앱이 켜져 있는 동안 한 번만 처리한다.
import * as api from './api.js';
import { makeThumbnail } from '../lib/image.js';
import { createSignedUrls } from './signedUrls.js';

export const THUMB_CACHE = 'travel-log-thumbs';     // sw.js 도 같은 이름을 쓴다 (버전 없음: 앱 업데이트에도 유지, 로그아웃하면 지움)
const IDB_NAME = 'travel-log-thumbs';
const MAX_PARALLEL = 4;

// ------------------------------------------------------------ 저장소 (Cache Storage → IndexedDB)
const hasCaches = (() => { try { return typeof caches !== 'undefined' && !!caches.open; } catch { return false; } })();

let idbPromise = null;
function idb() {
  if (!idbPromise) {
    idbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('thumbs');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch(() => null);
  }
  return idbPromise;
}
function idbDo(mode, fn) {
  return idb().then((db) => db && new Promise((resolve) => {
    try {
      const tx = db.transaction('thumbs', mode);
      const req = fn(tx.objectStore('thumbs'));
      tx.oncomplete = () => resolve(req?.result ?? null);
      tx.onerror = () => resolve(null);
    } catch { resolve(null); }
  }));
}

async function readCache(url) {
  try {
    if (hasCaches) {
      const res = await (await caches.open(THUMB_CACHE)).match(url);
      return res ? await res.blob() : null;
    }
    return (await idbDo('readonly', (st) => st.get(url))) || null;
  } catch { return null; }
}
async function writeCache(url, blob) {
  try {
    if (hasCaches) {
      await (await caches.open(THUMB_CACHE)).put(url, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/webp' } }));
    } else await idbDo('readwrite', (st) => st.put(blob, url));
  } catch { /* 캐시를 못 써도 표시는 된다 */ }
}

// ------------------------------------------------------------ 동시 요청 제한 (모바일 회선 보호)
let running = 0;
const queue = [];
function limited(task) {
  return new Promise((resolve, reject) => {
    const run = () => {
      running += 1;
      task().then(resolve, reject).finally(() => { running -= 1; queue.shift()?.(); });
    };
    if (running < MAX_PARALLEL) run(); else queue.push(run);
  });
}

async function fetchBlob(url) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    return res.ok ? await res.blob() : null;
  } catch { return null; }
}

async function measure(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const out = { w: bmp.width, h: bmp.height };
    bmp.close?.();
    return out;
  } catch { return { w: 0, h: 0 }; }
}

// ------------------------------------------------------------ 공개 함수
const signed = createSignedUrls(api.signPhotoPaths);
let generation = 0;         // 로그아웃할 때마다 +1. 그 전에 시작한 요청은 캐시에 남기지 않는다

/** 사진 주소(기록에 적힌 값) → 화면에 쓸 주소. 버킷 밖 사진은 그대로, 파일이 없으면 null */
export function photoSrc(photoUrl, opts) {
  const path = api.photoPathFromUrl(photoUrl);
  return path ? signed.get(path, opts) : Promise.resolve(photoUrl || null);
}

/** 로그아웃 · 계정 전환: 이 기기에 남은 사진(임시 주소 · 썸네일)을 지운다 */
export async function clearPhotoCache() {
  generation += 1;
  signed.clear();
  const old = [...memo.values()];
  memo.clear();
  old.forEach((p) => p.then((t) => { if (t) URL.revokeObjectURL(t.url); }));
  try {
    if (hasCaches) await caches.delete(THUMB_CACHE);
    else await idbDo('readwrite', (st) => st.clear());
  } catch { /* 캐시를 못 쓰는 브라우저 */ }
}

const memo = new Map();     // photoUrl → Promise<{ url, w, h } | null>

/** 원본 사진 URL → 지도용 썸네일. userId: 지금 로그인한 사용자 (내 사진만 썸네일을 만들어 올린다) */
export function loadThumb(photoUrl, userId) {
  if (!photoUrl) return Promise.resolve(null);
  if (!memo.has(photoUrl)) {
    const p = limited(() => resolveThumb(photoUrl, userId)).catch((err) => {
      console.warn('썸네일을 불러오지 못했어요', err);
      memo.delete(photoUrl);          // 다음에 다시 시도
      return null;
    });
    memo.set(photoUrl, p);
  }
  return memo.get(photoUrl);
}

async function resolveThumb(photoUrl, userId) {
  const path = api.photoPathFromUrl(photoUrl);
  const startedIn = generation;
  let blob = null;
  if (path) {
    const thumbPath = api.thumbPathFor(path);
    const cacheKey = api.photoRefFor(thumbPath);      // 임시 주소가 아니라 바뀌지 않는 이름표로 보관
    blob = await readCache(cacheKey);
    if (!blob) {
      const thumbUrl = await signed.get(thumbPath);
      blob = thumbUrl && await fetchBlob(thumbUrl);
      if (!blob || !blob.type.startsWith('image/')) {
        // 썸네일이 없는 예전 사진: 원본으로 만든다
        const src = await photoSrc(photoUrl);
        if (!src) return null;
        blob = await makeThumbnail(src);
        if (userId && path.startsWith(`${userId}/`)) {
          api.uploadThumb(path, blob).catch((err) => console.warn('썸네일 업로드 실패(무시)', err));
        }
      }
      if (startedIn === generation) await writeCache(cacheKey, blob);
    }
  } else {
    // 버킷 밖 사진(예시 등)은 원본을 줄여서 화면에만 쓴다
    blob = await makeThumbnail(photoUrl);
  }
  const { w, h } = await measure(blob);
  return { url: URL.createObjectURL(blob), w, h };
}
