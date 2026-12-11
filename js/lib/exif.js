// 사진 파일에서 위치(GPS)와 찍은 날짜만 읽는다. 사진은 어디에도 올리지 않는다.
// 읽기 도구(exifr, MIT)는 '사진으로 찾기'를 처음 누를 때만 받아 온다 (앱 첫 화면을 무겁게 하지 않게).
// 안드로이드는 사진 고르기 화면(갤러리)으로 넘긴 사진의 위치를 0으로 지워서 준다 → 'blanked' 로 구분해 안내한다.

const EXIFR = 'https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/full.esm.mjs';
let lib = null;

async function load() {
  if (!lib) lib = import(EXIFR).then((m) => m.default || m).catch((err) => { lib = null; throw err; });
  return lib;
}

const pad = (n) => String(n).padStart(2, '0');
/** EXIF 시각은 찍은 곳의 시계 그대로다 → 그 날짜 숫자를 그대로 쓴다 */
const dayOf = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : null);

/** → { status: 'ok' | 'blanked' | 'none', lat, lon, date } */
export async function readPhoto(file) {
  const exifr = await load();
  let raw = null;
  try {
    raw = await exifr.parse(file, { gps: true, exif: true, tiff: true, ifd0: true, pick: ['GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'DateTimeOriginal', 'CreateDate'] });
  } catch { raw = null; }
  const date = dayOf(raw?.DateTimeOriginal) || dayOf(raw?.CreateDate);
  const gps = await exifr.gps(file).catch(() => null);
  const lat = gps?.latitude; const lon = gps?.longitude;
  if (Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0)) return { status: 'ok', lat, lon, date };
  if (raw && (raw.GPSLatitude !== undefined || raw.GPSLatitudeRef !== undefined)) return { status: 'blanked', lat: null, lon: null, date };
  return { status: 'none', lat: null, lon: null, date };
}

/** 여러 장을 차례로 읽는다. onProgress(done, total) */
export async function readPhotos(files, onProgress) {
  await load();
  const out = [];
  for (let i = 0; i < files.length; i += 1) {
    out.push(await readPhoto(files[i]));
    onProgress?.(i + 1, files.length);
  }
  return out;
}
