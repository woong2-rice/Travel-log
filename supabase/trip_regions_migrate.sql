-- 여행 기록장 · 여행 하나에 여러 지역 (2/3: 기존 기록 옮기기)
-- 먼저 trip_regions.sql 을 실행해 둘 것. 아래 ①②③ 을 순서대로 하나씩 실행한다.
-- 기존 entries 행은 바꾸거나 지우지 않는다. trip_regions 에 '첫 지역' 행을 하나씩 더할 뿐이다.

-- ① 미리 보기: 옮길(새로 생길) 행 수. 아직 지역 행이 없는 기록 수와 같다.
select count(*) as rows_to_insert,
       count(*) filter (where scope = 'domestic') as domestic,
       count(*) filter (where scope = 'world') as world
from public.entries e
where not exists (select 1 from public.trip_regions t where t.entry_id = e.id);

-- ② 백업: 같은 DB 안에 entries 사본. RLS 를 켜고 정책을 두지 않아 앱(API)에서는 읽을 수 없다.
--    확인이 끝나면(예: 1주일 뒤) trip_regions_rollback.sql 맨 아래 줄로 지운다. 계정 삭제와 연결돼 있지 않아서 오래 두지 않는다.
create table if not exists public.entries_backup_20261201 as table public.entries;
alter table public.entries_backup_20261201 enable row level security;
select count(*) as backed_up from public.entries_backup_20261201;

-- ③ 옮기기: 기록마다 첫 지역 한 줄 (이미 있는 기록은 건너뛴다 — 여러 번 실행해도 같은 결과)
insert into public.trip_regions (entry_id, user_id, position, scope, region_id, region_name)
select e.id, e.user_id, 0, e.scope, e.region_id, e.region_name
from public.entries e
where not exists (select 1 from public.trip_regions t where t.entry_id = e.id);

-- 확인: 두 숫자가 같으면 끝 (기록 수 = 첫 지역 행 수)
select (select count(*) from public.entries) as entries,
       (select count(*) from public.trip_regions where position = 0) as first_regions;
