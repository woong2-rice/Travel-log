// 기록이 없을 때 나오는 그림 (뮤즈 고무도장 그림, 투명 WebP). 뜻은 옆의 글이 전하므로 읽어주기에서는 뺀다.
import { h } from '../lib/dom.js';

const ART = {
  records: { src: 'img/empty/no-records.webp', width: 360, height: 340 },   // 빈 가방: 연표 · 결산 · 비행 목록
  map: { src: 'img/empty/no-map.webp', width: 440, height: 330 },           // 접은 지도와 연필: 비행 길 지도
};

export const EmptyArt = (kind) => h('img', { class: 'empty__art', alt: '', decoding: 'async', ...ART[kind] });
