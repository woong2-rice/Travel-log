// 여행 기록장 · 회원 탈퇴 (Supabase Edge Function: delete-account)
// 앱의 설정 > 회원 탈퇴가 로그인한 사용자 토큰으로 부른다. 순서를 꼭 지킨다:
//   1) 토큰으로 본인 확인
//   2) 그 사용자의 사진 폴더 전체(원본 + thumbs/ 썸네일) 삭제 → 비었는지 다시 확인 (남으면 여기서 멈춤)
//   3) 마이그레이션 백업 표의 그 사용자 행 삭제 (표가 없으면 건너뜀)
//   4) 계정(auth.users) 삭제 → 기록 · 비행 · 업적 · 지역 · 대표 사진 행은 on delete cascade 로 함께 지워진다
// 관리자 키(SUPABASE_SERVICE_ROLE_KEY)는 Supabase 가 이 함수 안에서만 넣어 준다 — 앱 코드 · GitHub 에는 없다.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const BUCKET = 'trip-photos';
const BACKUP_TABLES = ['entries_backup_20261201'];
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

type Storage = ReturnType<ReturnType<typeof createClient>['storage']['from']>;

/** 폴더 안 모든 파일 경로 (하위 폴더까지). list 는 한 단계만 보여주고 폴더는 id 가 null */
async function listAllFiles(storage: Storage, prefix: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await storage.list(prefix, { limit: 1000, offset });
    if (error) throw error;
    for (const f of data || []) {
      const path = `${prefix}/${f.name}`;
      if (f.id === null || f.id === undefined) out.push(...await listAllFiles(storage, path));
      else out.push(path);
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'POST 만 받아요.' });

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: '로그인이 필요해요.' });
  let body: { confirm?: string } = {};
  try { body = await req.json(); } catch { /* 본문 없음 */ }
  if (body.confirm !== '탈퇴') return reply(400, { error: "'탈퇴'를 입력해야 해요." });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1) 본인 확인
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return reply(401, { error: '로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.' });
  const userId = who.user.id;

  try {
    // 2) 사진 폴더 전체 → 비었는지 확인
    const storage = admin.storage.from(BUCKET);
    const paths = await listAllFiles(storage, userId);
    for (let i = 0; i < paths.length; i += 1000) {
      const { error } = await storage.remove(paths.slice(i, i + 1000));
      if (error) throw error;
    }
    const left = await listAllFiles(storage, userId);
    if (left.length) return reply(500, { error: `사진 ${left.length}개를 지우지 못해 탈퇴를 멈췄어요. 잠시 후 다시 시도해 주세요.` });

    // 3) 백업 표의 그 사용자 행 (표가 이미 지워졌으면 건너뜀)
    for (const table of BACKUP_TABLES) {
      const { error } = await admin.from(table).delete().eq('user_id', userId);
      if (error && !/does not exist|schema cache|42P01|PGRST205/i.test(`${error.code} ${error.message}`)) throw error;
    }

    // 4) 계정 (기록 · 비행 · 업적 · 지역 행은 함께 지워진다)
    const { error: delErr } = await admin.auth.admin.deleteUser(userId);
    if (delErr) throw delErr;
    return reply(200, { ok: true, removedFiles: paths.length });
  } catch (err) {
    console.error('delete-account failed', userId, err);
    return reply(500, { error: '탈퇴 처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.' });
  }
});
