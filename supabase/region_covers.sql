-- 여행 기록장 · 지역 대표 사진 (사진 지도 모드)
-- 지역마다 대표 사진 한 장과 초점 위치. region_code 는
--   해외 지도: 지도 데이터의 지역 id (예: 'japan', 'aus-2651')
--   국내 지도: 시·도 단위 'kr:<시·도 약칭>' (예: 'kr:서울', 'kr:제주', 'kr:전남광주')
-- 행이 없으면 앱은 그 지역의 가장 최근 기록 사진을 대표로 쓴다.
-- photo_path 는 trip-photos 버킷 안의 원본 경로 (`<user_id>/<uuid>.jpg`). 썸네일은 `<user_id>/thumbs/<uuid>.webp`.
-- Supabase 대시보드 > SQL Editor 에 붙여넣어 한 번 실행하세요. 여러 번 실행해도 안전합니다.

create table if not exists public.region_covers (
  user_id     uuid        not null references auth.users (id) on delete cascade,
  region_code text        not null,
  photo_path  text        not null,
  focal_x     real        not null default 0.5 check (focal_x between 0 and 1),
  focal_y     real        not null default 0.5 check (focal_y between 0 and 1),
  updated_at  timestamptz not null default now(),
  primary key (user_id, region_code)
);

-- updated_at 자동 갱신
create or replace function public.region_covers_touch()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists region_covers_touch on public.region_covers;
create trigger region_covers_touch
  before update on public.region_covers
  for each row execute function public.region_covers_touch();

-- ── 행 단위 보안(RLS): 로그인한 사용자는 자기 행만 ────────
alter table public.region_covers enable row level security;

drop policy if exists "region_covers own select" on public.region_covers;
drop policy if exists "region_covers own insert" on public.region_covers;
drop policy if exists "region_covers own update" on public.region_covers;
drop policy if exists "region_covers own delete" on public.region_covers;

create policy "region_covers own select" on public.region_covers
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "region_covers own insert" on public.region_covers
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "region_covers own update" on public.region_covers
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "region_covers own delete" on public.region_covers
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ── Storage: 썸네일 덮어쓰기(upsert) 허용 ─────────────────
-- 썸네일은 `<user_id>/thumbs/<uuid>.webp` 에 upsert 로 올린다. 기존 정책(읽기·올리기·지우기)에 더해
-- 덮어쓰기(update)가 필요하다. 첫 폴더가 본인 uid 인 파일만.
drop policy if exists "trip-photos owner update" on storage.objects;
create policy "trip-photos owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'trip-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'trip-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
