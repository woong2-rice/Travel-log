// Supabase 연결부. 이전 버전(script.js)과 같은 프로젝트·테이블·스토리지·세션 키를 쓴다.
// → 이전 버전에서 로그인해 두었다면 그 세션을 그대로 이어받는다.
// 서버 모듈을 못 불러오면(오프라인 등) null 을 돌려주고, 앱은 예시 기록으로 동작한다.

const SUPABASE_URL = 'https://vqmdcyoldsosvonlagdv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_Q5LoKBKG0YtgZivMORFTsQ_jXfF_0pB';
const SUPABASE_ESM = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const PHOTO_BUCKET = 'trip-photos';

let sb = null;

const withTimeout = (promise, ms) => Promise.race([
  promise, new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), ms); }),
]);

export async function connect() {
  try {
    const { createClient } = await withTimeout(import(SUPABASE_ESM), 6000);
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
        flowType: 'pkce',          // SNS 로그인에서 돌아올 때 주소에 토큰 대신 짧은 코드(?code=)만 남는다
        storage: window.localStorage, storageKey: 'travel-log-auth',
      },
    });
    const { data } = await withTimeout(sb.auth.getSession(), 6000);
    return { available: true, session: data.session };
  } catch (err) {
    console.warn('서버 모듈을 불러오지 못했어요 — 예시 기록으로 엽니다.', err);
    sb = null;
    return { available: false, session: null };
  }
}

export function onAuthChange(callback) {
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((event, session) => callback(event, session));
  return () => data.subscription.unsubscribe();
}

// ---------- 행 ↔ 기록 변환 (schema.sql 의 entries 테이블 + trip_regions.sql 의 여행 지역) ----------
/** trip_regions 행들 → 지역 목록 (순서대로). 없으면 null (entries 의 첫 지역 하나로 본다) */
function regionsFromRows(rows) {
  if (!Array.isArray(rows) || !rows.length) return null;
  return [...rows].sort((a, b) => a.position - b.position)
    .map((t) => ({ scope: t.scope, regionId: t.region_id, regionName: t.region_name, visitDate: t.visit_date || null, photo: t.photo_url || null }));
}

export function rowToEntry(r) {
  const regions = regionsFromRows(r.trip_regions);
  const first = regions?.[0];
  return {
    id: r.id,
    // 첫 지역: 여행 지역 목록이 있으면 그것, 없으면 entries 칸 (업데이트 전 앱이 바꾼 값이 맞으면 같다)
    scope: first?.scope || r.scope, regionId: first?.regionId || r.region_id, regionName: first?.regionName || r.region_name,
    ...(regions ? { regions } : {}),
    status: r.status,
    startDate: r.start_date, endDate: r.end_date || r.start_date,
    companion: r.companion || '', place: r.place || '', note: r.note || '',
    costs: {
      flight: r.cost_flight || 0, lodging: r.cost_lodging || 0, transport: r.cost_transport || 0,
      food: r.cost_food || 0, other: r.cost_other || 0,
    },
    photo: r.photo_url || null,
  };
}

function entryToRow(entry, userId) {
  const isWish = entry.status === 'wishlist';
  return {
    user_id: userId, scope: entry.scope, region_id: entry.regionId, region_name: entry.regionName,
    status: entry.status,
    start_date: isWish ? null : entry.startDate,
    end_date: isWish ? null : (entry.endDate && entry.endDate !== entry.startDate ? entry.endDate : null),
    companion: entry.companion || null, place: entry.place || null, note: entry.note || null,
    cost_flight: entry.costs.flight || 0, cost_lodging: entry.costs.lodging || 0,
    cost_transport: entry.costs.transport || 0, cost_food: entry.costs.food || 0, cost_other: entry.costs.other || 0,
    photo_url: entry.photo || null,
  };
}

// ---------- 기록 CRUD ----------
// trip_regions 표(supabase/trip_regions.sql)가 있으면 여행마다 지역 목록을 함께 받는다. 없으면 첫 지역만으로 동작.
let regionsReady = false;
/** 여러 지역 여행을 저장할 수 있는가 (trip_regions 표와 save_trip_regions 함수가 있다) */
export const tripRegionsReady = () => regionsReady;

export async function fetchEntries(userId) {
  const withRegions = await sb.from('entries')
    .select('*, trip_regions(position, scope, region_id, region_name, visit_date, photo_url)')
    .eq('user_id', userId).order('start_date', { ascending: true });
  if (!withRegions.error) {
    regionsReady = true;
    return (withRegions.data || []).map(rowToEntry);
  }
  // 표가 아직 없으면(관계를 못 찾음) 예전처럼 — 다른 오류는 그대로 알린다
  const missing = /trip_regions|relationship|PGRST200|42P01/i.test(`${withRegions.error.code} ${withRegions.error.message}`);
  if (!missing) throw withRegions.error;
  console.warn('여러 지역 여행 표가 아직 없어요 — supabase/trip_regions.sql 을 실행하면 켜져요.');
  regionsReady = false;
  const { data, error } = await sb.from('entries').select('*').eq('user_id', userId).order('start_date', { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToEntry);
}

/** 여행의 지역 목록을 한 번에 저장 (DB 함수: 지우고 다시 넣기를 한 묶음으로). regions: [{ scope, regionId, regionName, visitDate }] */
export async function saveTripRegions(entryId, regions) {
  const { error } = await sb.rpc('save_trip_regions', {
    p_entry_id: entryId,
    // photo_url 은 늘 보낸다 (null = 사진 없음). 키를 빼면 DB 함수가 원래 사진을 그대로 둔다(업데이트 전 앱용).
    p_regions: regions.map((r) => ({
      scope: r.scope, region_id: r.regionId, region_name: r.regionName, visit_date: r.visitDate || null, photo_url: r.photo || null,
    })),
  });
  if (error) throw error;
}

export async function insertEntry(entry, userId) {
  const { data, error } = await sb.from('entries').insert(entryToRow(entry, userId)).select().single();
  if (error) throw error;
  return rowToEntry(data);
}

/** 여러 기록을 한 번에 (CSV 가져오기) */
export async function insertEntries(entries, userId) {
  const { data, error } = await sb.from('entries').insert(entries.map((e) => entryToRow({ ...e, photo: null }, userId))).select();
  if (error) throw error;
  return (data || []).map(rowToEntry);
}

export async function updateEntry(id, entry, userId) {
  const { data, error } = await sb.from('entries').update(entryToRow(entry, userId)).eq('id', id).select().single();
  if (error) throw error;
  return rowToEntry(data);
}

export async function deleteEntry(id) {
  const { error } = await sb.from('entries').delete().eq('id', id);
  if (error) throw error;
}

// ---------- 비행 기록 (supabase/flights.sql 의 flights 테이블) ----------
export function rowToFlight(r) {
  return {
    id: r.id, date: r.flight_date, dep: r.dep_code, arr: r.arr_code,
    airline: r.airline_code || '', flightNo: r.flight_no || '',
    durationMin: r.duration_min ?? null, distanceKm: r.distance_km || 0,
    seatClass: r.seat_class || '', note: r.note || '',
  };
}

function flightToRow(f, userId) {
  return {
    user_id: userId, flight_date: f.date, dep_code: f.dep, arr_code: f.arr,
    airline_code: f.airline || null, flight_no: f.flightNo || null,
    duration_min: f.durationMin || null, distance_km: f.distanceKm || 0,
    seat_class: f.seatClass || null, note: f.note || null,
  };
}

export async function fetchFlights(userId) {
  const { data, error } = await sb.from('flights').select('*').eq('user_id', userId).order('flight_date', { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToFlight);
}

export async function insertFlight(flight, userId) {
  const { data, error } = await sb.from('flights').insert(flightToRow(flight, userId)).select().single();
  if (error) throw error;
  return rowToFlight(data);
}

/** 여러 비행을 한 번에 (CSV 가져오기) */
export async function insertFlights(flights, userId) {
  const { data, error } = await sb.from('flights').insert(flights.map((f) => flightToRow(f, userId))).select();
  if (error) throw error;
  return (data || []).map(rowToFlight);
}

export async function updateFlight(id, flight, userId) {
  const { data, error } = await sb.from('flights').update(flightToRow(flight, userId)).eq('id', id).select().single();
  if (error) throw error;
  return rowToFlight(data);
}

export async function deleteFlight(id) {
  const { error } = await sb.from('flights').delete().eq('id', id);
  if (error) throw error;
}

// ---------- 다른 이동수단 기록 (supabase/journeys.sql 의 journeys 테이블: 기차 · 버스 · 자동차 · 배) ----------
export function rowToJourney(r) {
  return {
    id: r.id, mode: r.mode, date: r.journey_date, from: r.from_place, to: r.to_place,
    operator: r.operator || '', serviceNo: r.service_no || '',
    durationMin: r.duration_min ?? null, distanceKm: r.distance_km ?? null, note: r.note || '',
  };
}

export function journeyToRow(j, userId) {
  return {
    user_id: userId, mode: j.mode, journey_date: j.date, from_place: j.from, to_place: j.to,
    operator: j.operator || null, service_no: j.serviceNo || null,
    duration_min: j.durationMin || null, distance_km: j.distanceKm || null, note: j.note || null,
  };
}

export async function fetchJourneys(userId) {
  const { data, error } = await sb.from('journeys').select('*').eq('user_id', userId).order('journey_date', { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToJourney);
}

export async function insertJourney(journey, userId) {
  const { data, error } = await sb.from('journeys').insert(journeyToRow(journey, userId)).select().single();
  if (error) throw error;
  return rowToJourney(data);
}

export async function updateJourney(id, journey, userId) {
  const { data, error } = await sb.from('journeys').update(journeyToRow(journey, userId)).eq('id', id).select().single();
  if (error) throw error;
  return rowToJourney(data);
}

export async function deleteJourney(id) {
  const { error } = await sb.from('journeys').delete().eq('id', id);
  if (error) throw error;
}

// ---------- 업적 달성 기록 (supabase/user_achievements.sql 의 user_achievements 테이블) ----------
/** 이미 달성한 (업적 id, 단계, 달성 시각) 목록 */
export async function fetchAchievements(userId) {
  const { data, error } = await sb.from('user_achievements').select('achievement_id, tier, unlocked_at').eq('user_id', userId);
  if (error) throw error;
  return (data || []).map((r) => ({ id: r.achievement_id, tier: r.tier, unlockedAt: r.unlocked_at || null }));
}

/** 새로 달성한 것을 남긴다. 다른 기기에서 먼저 남긴 행은 건너뛴다. */
export async function insertAchievements(pairs, userId) {
  const rows = pairs.map((p) => ({ user_id: userId, achievement_id: p.id, tier: p.tier }));
  const { error } = await sb.from('user_achievements').upsert(rows, { onConflict: 'user_id,achievement_id,tier', ignoreDuplicates: true });
  if (error) throw error;
}

// ---------- 마지막 접속 기록 (휴면 계정 정리용, supabase/inactive-accounts.sql) ----------
/** 접속했다고 남긴다. 안내 메일을 받았던 계정이면 삭제 예정도 이때 풀린다. 실패해도 앱 사용에는 영향 없음. */
export async function touchActivity() {
  if (!sb) return;
  const { error } = await sb.rpc('touch_activity');
  if (error) console.warn('접속 기록을 남기지 못했어요(무시)', error.message);
}

// ---------- 사진 (trip-photos 버킷, 비공개 — supabase/private_photos.sql) ----------
// 원본: `<user_id>/<uuid>.jpg`   썸네일(지도용, 긴 변 512px): `<user_id>/thumbs/<uuid>.webp`
// 썸네일 경로는 원본 경로에서 정해지므로 DB에 따로 적지 않는다.
// DB 의 photo_url 은 '어느 파일인지' 알려 주는 이름표다. 이 주소로는 열리지 않고, 보여줄 때 signPhotoPaths 로 임시 주소를 만든다.
const PHOTO_REF_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/${PHOTO_BUCKET}/`;

/** 사진 URL → 버킷 안 경로. 이 버킷 사진이 아니면 null */
export function photoPathFromUrl(url) {
  if (!url) return null;
  const marker = `/${PHOTO_BUCKET}/`;
  const i = url.indexOf(marker);
  return i === -1 ? null : decodeURIComponent(url.slice(i + marker.length).split('?')[0]);
}
/** 버킷 안 경로 → DB 에 적는 이름표 (photoPathFromUrl 의 반대) */
export const photoRefFor = (path) => PHOTO_REF_PREFIX + path.split('/').map(encodeURIComponent).join('/');
/** 원본 경로 → 썸네일 경로 */
export function thumbPathFor(photoPath) {
  const parts = photoPath.split('/');
  const file = parts.pop().replace(/\.[^.]+$/, '');
  return `${parts.join('/')}/thumbs/${file}.webp`;
}

export async function uploadThumb(photoPath, blob) {
  if (!sb) throw new Error('offline');
  const { error } = await sb.storage.from(PHOTO_BUCKET)
    .upload(thumbPathFor(photoPath), blob, { contentType: blob.type || 'image/webp', upsert: true, cacheControl: '3600' });
  if (error) throw error;
}

/** thumbBlob 을 주면 썸네일도 같이 올린다 (실패해도 원본 저장은 그대로 — 처음 표시될 때 다시 만든다) */
export async function uploadPhoto(blob, userId, thumbBlob = null) {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  if (thumbBlob) await uploadThumb(path, thumbBlob).catch((err) => console.warn('썸네일 업로드 실패(나중에 다시 만듦)', err));
  return photoRefFor(path);
}

/** 경로들 → Map(경로 → 임시 주소). 내 폴더의 파일만 만들어지고, 없는 파일은 null */
export async function signPhotoPaths(paths, ttlSec) {
  if (!sb) throw new Error('offline');
  const { data, error } = await sb.storage.from(PHOTO_BUCKET).createSignedUrls(paths, ttlSec);
  if (error) throw error;
  return new Map((data || []).map((d, i) => [d.path || paths[i], d.error ? null : d.signedUrl || null]));
}

export async function deletePhoto(url) {
  const path = photoPathFromUrl(url);
  if (!path) return;
  const { error } = await sb.storage.from(PHOTO_BUCKET).remove([path, thumbPathFor(path)]);
  if (error) console.warn('사진 파일 삭제 실패(무시)', error);
}

/** 내 사진 사용량: 내 폴더(원본 + thumbs/)의 파일 수와 바이트. 하위 폴더까지 따라간다 */
export async function myPhotoUsage(userId) {
  if (!sb) return { files: 0, bytes: 0 };
  const bucket = sb.storage.from(PHOTO_BUCKET);
  let files = 0; let bytes = 0;
  async function walk(prefix) {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await bucket.list(prefix, { limit: 1000, offset });
      if (error) throw error;
      for (const f of data || []) {
        if (f.id === null || f.id === undefined) await walk(`${prefix}/${f.name}`);
        else { files += 1; bytes += Number(f.metadata?.size) || 0; }
      }
      if (!data || data.length < 1000) break;
    }
  }
  await walk(userId);
  return { files, bytes };
}

// ---------- 회원 탈퇴 (supabase/functions/delete-account) ----------
/** 서버 함수가 내 사진 폴더 → 백업 행 → 계정 순서로 지운다. 기록 · 비행 · 업적은 계정과 함께 지워진다 */
export async function deleteMyAccount() {
  if (!sb) throw new Error('서버에 연결되어 있지 않아요.');
  const { data, error } = await sb.functions.invoke('delete-account', { body: { confirm: '탈퇴' } });
  if (error) {
    let detail = '';
    try { detail = (await error.context?.json?.())?.error || ''; } catch { /* 본문 없음 */ }
    throw new Error(detail || error.message || '탈퇴하지 못했어요.');
  }
  await sb.auth.signOut();
  return data;
}

// ---------- 지역 대표 사진 (supabase/region_covers.sql) ----------
/** Map(region_code → { photoPath, fx, fy }). 테이블이 아직 없으면 빈 Map */
export async function fetchRegionCovers(userId) {
  if (!sb) return new Map();
  const { data, error } = await sb.from('region_covers').select('region_code, photo_path, focal_x, focal_y').eq('user_id', userId);
  if (error) {
    console.warn('대표 사진을 불러오지 못했어요. supabase/region_covers.sql 을 실행했는지 확인하세요.', error.message);
    return new Map();
  }
  return new Map((data || []).map((r) => [r.region_code, { photoPath: r.photo_path, fx: r.focal_x ?? 0.5, fy: r.focal_y ?? 0.5 }]));
}

// ---------- 거주 국가 (계정의 user_metadata.home_country — 테이블 없이 계정에 붙여 둔다) ----------
export async function saveHomeCountry(iso) {
  if (!sb) throw new Error('offline');
  const { error } = await sb.auth.updateUser({ data: { home_country: iso } });
  if (error) throw error;
}

// ---------- 로그인 (이메일 8자리 코드) ----------
export async function sendCode(email) {
  const { error } = await sb.auth.signInWithOtp({ email });
  if (error) throw error;
}
export async function verifyCode(email, token) {
  const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
}
export async function signOut() { await sb?.auth.signOut(); }

// ---------- SNS 로그인 (카카오 · 구글 · 애플 · 네이버) ----------
// 버튼은 Supabase 대시보드(Authentication > Sign In / Providers)에서 켠 것만 보인다 — 공개 설정(/auth/v1/settings)으로 확인.
// 네이버는 Supabase 기본 목록에 없어서 '사용자 지정 OAuth 공급자'로 만든 뒤, 그 이름(예: 'custom:naver')을 아래에 적는다.
export const NAVER_PROVIDER = '';          // 네이버를 연결했으면 'custom:naver' 처럼 적기 (비어 있으면 버튼 숨김)
const SOCIAL_ORDER = ['kakao', 'naver', 'google', 'apple'];
let socialCache = null;

/** 켜진 SNS 로그인 목록 ['kakao', 'google', …] (서버에 못 닿으면 빈 목록) */
export function enabledSocialProviders() {
  if (!socialCache) {
    socialCache = fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } })
      .then((r) => (r.ok ? r.json() : {}))
      .then((j) => SOCIAL_ORDER.filter((p) => (p === 'naver' ? !!NAVER_PROVIDER : j?.external?.[p] === true)))
      .catch(() => { socialCache = null; return []; });
  }
  return socialCache;
}

/** SNS 로그인 창으로 이동. 로그인하고 돌아오면 detectSessionInUrl 이 세션을 받아 onAuthChange 가 불린다 */
export async function signInWithProvider(provider) {
  if (!sb) throw new Error('서버에 연결할 수 없어요.');
  const id = provider === 'naver' ? NAVER_PROVIDER : provider;
  const { error } = await sb.auth.signInWithOAuth({
    provider: id,
    options: { redirectTo: `${location.origin}${location.pathname}` },
  });
  if (error) throw error;
}

/** 인증 오류를 사용자에게 보여줄 문장으로 (기존 앱 describeAuthError 이식) */
export function describeAuthError(error, step) {
  const status = error.status || 0;
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();
  if (!navigator.onLine) return '인터넷에 연결되어 있지 않아요. 네트워크를 확인하고 다시 시도해 주세요.';
  if (error.name === 'AuthRetryableFetchError' || status === 0 || msg.includes('failed to fetch')) {
    return '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.';
  }
  if (status === 429 || code.includes('rate_limit')) {
    return step === 'send' ? '요청이 너무 잦아요. 1분 뒤에 다시 코드를 받아 주세요.' : '시도가 너무 많아요. 잠시 후 다시 입력해 주세요.';
  }
  if (status >= 500) {
    // 서버가 준 원인을 같이 보여준다 (예: 'Error sending magic link email' = 메일 발송 설정 문제,
    // 'Database error saving new user' = 새 계정 저장 중 DB 오류). 원인을 알아야 고칠 수 있다.
    return `서버에서 처리하지 못했어요. 잠시 후 다시 시도하고, 계속되면 이 문구를 알려 주세요: ${error.message || status}`;
  }
  if (step === 'send') {
    if (code === 'email_address_invalid' || code === 'validation_failed') return '이메일 주소 형식을 다시 확인해 주세요.';
    return `코드를 보내지 못했어요: ${error.message}`;
  }
  if (code === 'otp_expired' || msg.includes('expired')) return '코드가 만료됐거나 맞지 않아요. 새 코드를 받아 주세요.';
  return `코드를 확인하지 못했어요: ${error.message}`;
}
