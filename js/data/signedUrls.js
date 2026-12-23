// 비공개 사진의 임시 주소(서명 URL) 보관함. 주소는 메모리에만 두고 저장 · 기록하지 않는다.
//   - 같은 순간에 필요한 사진은 모아서 한 번에 요청한다
//   - 만료가 가까우면 새로 만든다. 파일이 없으면 null
// 브라우저 API 없이 쓰는 순수 함수라 node 테스트에서도 돈다 (tests/signedUrls.test.mjs).
export const SIGNED_TTL_SEC = 3600;            // 1시간. 개인정보 처리방침(PrivacyView.js)에 적은 시간과 같아야 한다
const RENEW_BEFORE_MS = 5 * 60 * 1000;
const MAX_BATCH = 100;

/** sign(paths, ttlSec) → Map(path → url | null) */
export function createSignedUrls(sign, { now = Date.now, ttlSec = SIGNED_TTL_SEC } = {}) {
  let cache = new Map();       // path → { url, renewAt }
  let waiting = new Map();     // path → { promise, resolve, reject }

  function flush() {
    const all = [...waiting];
    waiting = new Map();
    const target = cache;      // 요청하는 동안 clear() 되면 옛 보관함에만 남고 버려진다
    for (let i = 0; i < all.length; i += MAX_BATCH) {
      const part = all.slice(i, i + MAX_BATCH);
      const renewAt = now() + ttlSec * 1000 - RENEW_BEFORE_MS;
      Promise.resolve().then(() => sign(part.map(([path]) => path), ttlSec)).then((urls) => {
        for (const [path, job] of part) {
          const url = urls.get(path) || null;
          if (url) target.set(path, { url, renewAt });
          job.resolve(url);
        }
      }).catch((err) => part.forEach(([, job]) => job.reject(err)));
    }
  }

  return {
    /** fresh: 보관한 주소를 버리고 새로 (이미지가 안 열렸을 때) */
    get(path, { fresh = false } = {}) {
      const hit = cache.get(path);
      if (!fresh && hit && now() < hit.renewAt) return Promise.resolve(hit.url);
      const same = waiting.get(path);
      if (same) return same.promise;
      const job = {};
      job.promise = new Promise((resolve, reject) => { job.resolve = resolve; job.reject = reject; });
      if (!waiting.size) queueMicrotask(flush);
      waiting.set(path, job);
      return job.promise;
    },
    clear() { cache = new Map(); },
  };
}
