-- 여행 기록장 · 여행 하나에 여러 지역 (1/3: 표 · 접근 규칙 · 저장 함수)
-- entries 한 행 = 여행 하나. 그 여행에 들른 지역은 trip_regions 에 순서대로 (오사카 → 교토 → 나라).
-- entries 의 scope · region_id · region_name 은 지우지 않고 '첫 번째 지역'으로 계속 맞춰 둔다
--   → 아직 업데이트 전 앱도 첫 지역은 그대로 보이고, 되돌리기도 쉽다.
-- 이 파일은 기존 기록을 바꾸지 않는다. Supabase 대시보드 > SQL Editor 에서 실행. 여러 번 실행해도 안전하다.
-- 다음 순서: trip_regions_migrate.sql (기존 기록 옮기기)

-- ── 표 ───────────────────────────────────────────────────
create table if not exists public.trip_regions (
  entry_id    uuid     not null references public.entries (id) on delete cascade,   -- 여행이 지워지면 함께
  user_id     uuid     not null references auth.users (id) on delete cascade,       -- 계정이 지워지면 함께
  position    smallint not null check (position >= 0),                              -- 0 = 첫 지역
  scope       text     not null check (scope in ('domestic', 'world')),             -- 한 여행에 국내 · 해외를 섞을 수 있다
  region_id   text     not null,
  region_name text     not null,
  visit_date  date,                                                                 -- 그 지역에 간 날 (선택)
  primary key (entry_id, position),
  unique (entry_id, scope, region_id)                                               -- 한 여행에 같은 지역은 한 번
);

create index if not exists trip_regions_user_id_idx on public.trip_regions (user_id);

-- ── 행 단위 보안(RLS): 자기 행만, 그리고 자기 여행에만 ─────
alter table public.trip_regions enable row level security;

drop policy if exists "trip_regions own select" on public.trip_regions;
drop policy if exists "trip_regions own insert" on public.trip_regions;
drop policy if exists "trip_regions own update" on public.trip_regions;
drop policy if exists "trip_regions own delete" on public.trip_regions;

create policy "trip_regions own select" on public.trip_regions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "trip_regions own insert" on public.trip_regions
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid()))
  );
create policy "trip_regions own update" on public.trip_regions
  for update to authenticated using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid()))
  );
create policy "trip_regions own delete" on public.trip_regions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ── 저장 함수: 여행의 지역 목록을 한 번에 바꾼다 (지우고 다시 넣기가 한 묶음이라 반만 저장되는 일이 없다) ──
-- p_regions: [{ "scope": "world", "region_id": "jpn-1830", "region_name": "오사카부 · 일본", "visit_date": "2026-03-02" }, …]
create or replace function public.save_trip_regions(p_entry_id uuid, p_regions jsonb)
returns void
language plpgsql
security invoker                       -- 부른 사람 권한으로 (RLS 그대로 적용)
set search_path = ''
as $$
begin
  if jsonb_typeof(p_regions) <> 'array' or jsonb_array_length(p_regions) = 0 then
    raise exception '지역이 하나 이상 있어야 해요';
  end if;
  if not exists (select 1 from public.entries where id = p_entry_id and user_id = (select auth.uid())) then
    raise exception '여행 기록을 찾을 수 없어요';
  end if;

  delete from public.trip_regions where entry_id = p_entry_id;
  insert into public.trip_regions (entry_id, user_id, position, scope, region_id, region_name, visit_date)
  select p_entry_id, (select auth.uid()), (r.ord - 1)::smallint,
         r.v ->> 'scope', r.v ->> 'region_id', r.v ->> 'region_name', nullif(r.v ->> 'visit_date', '')::date
  from jsonb_array_elements(p_regions) with ordinality as r(v, ord);

  -- entries 의 지역 칸은 첫 지역으로 (업데이트 전 앱 · 백업과 맞추기)
  update public.entries
     set scope = p_regions -> 0 ->> 'scope', region_id = p_regions -> 0 ->> 'region_id', region_name = p_regions -> 0 ->> 'region_name'
   where id = p_entry_id
     and (scope, region_id, region_name) is distinct from (p_regions -> 0 ->> 'scope', p_regions -> 0 ->> 'region_id', p_regions -> 0 ->> 'region_name');
end;
$$;

revoke all on function public.save_trip_regions(uuid, jsonb) from public, anon;
grant execute on function public.save_trip_regions(uuid, jsonb) to authenticated;

-- ── 업데이트 전 앱 대비: entries 만 쓰는 앱이 기록을 만들거나 지역을 바꿔도 첫 지역이 따라가게 ──
create or replace function public.trip_regions_follow_entry()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.trip_regions (entry_id, user_id, position, scope, region_id, region_name)
    values (new.id, new.user_id, 0, new.scope, new.region_id, new.region_name)
    on conflict do nothing;
  elsif (new.scope, new.region_id, new.region_name) is distinct from (old.scope, old.region_id, old.region_name) then
    -- 첫 지역만 맞춘다. 바뀐 지역이 이미 뒤쪽에 있으면 그 줄을 빼서 겹치지 않게.
    delete from public.trip_regions where entry_id = new.id and position > 0 and scope = new.scope and region_id = new.region_id;
    update public.trip_regions set scope = new.scope, region_id = new.region_id, region_name = new.region_name
     where entry_id = new.id and position = 0;
  end if;
  return new;
end;
$$;

drop trigger if exists trip_regions_follow_entry on public.entries;
create trigger trip_regions_follow_entry
  after insert or update of scope, region_id, region_name on public.entries
  for each row execute function public.trip_regions_follow_entry();
