// 비공개 사진을 <img> 로 보여준다. 사진 주소(기록에 적힌 값) → 임시 주소를 받아 넣고, 안 열리면 한 번만 새 주소로 다시 시도한다.
import { h } from '../lib/dom.js';
import { photoSrc, loadThumb } from '../data/photos.js';

const latest = new WeakMap();      // img → 마지막 요청 (늦게 온 옛 응답이 다른 사진을 덮지 않게)

/** 보여주던 사진과 기다리던 요청을 지운다 */
export function clearPrivateSrc(img) { latest.delete(img); img.removeAttribute('src'); }

export async function setPrivateSrc(img, photoUrl) {
  const job = {};
  latest.set(img, job);
  const isCurrent = () => latest.get(img) === job;
  async function put(fresh) {
    try {
      const url = await photoSrc(photoUrl, { fresh });
      if (!url || !isCurrent()) return;
      img.addEventListener('error', () => {
        if (!fresh && isCurrent() && img.getAttribute('src') === url) put(true);
      }, { once: true });
      img.src = url;
    } catch (err) { console.warn('사진을 불러오지 못했어요', err); }
  }
  await put(false);
}

export function PrivateImage(photoUrl, props = {}) {
  const img = h('img', props);
  if (photoUrl) setPrivateSrc(img, photoUrl);
  return img;
}

/** 작은 자리(연표)용: 화면에 가까워졌을 때 512px 썸네일만 받는다 */
export function PrivateThumb(photoUrl, userId, props = {}) {
  const img = h('img', props);
  const show = () => loadThumb(photoUrl, userId).then((t) => { if (t) img.src = t.url; });
  if (typeof IntersectionObserver === 'undefined') { show(); return img; }
  const io = new IntersectionObserver((seen) => {
    if (!seen.some((x) => x.isIntersecting)) return;
    io.disconnect();
    show();
  }, { rootMargin: '300px' });
  io.observe(img);
  return img;
}
