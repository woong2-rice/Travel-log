-- 여행 기록장 · 여행 하나에 여러 지역 (3/3: 되돌리기)
-- trip_regions 를 없애고 '기록 1건 = 지역 1곳'으로 돌아간다. entries 는 건드리지 않으므로 기록 · 날짜 · 메모 · 비용은 그대로다.
-- 단, 여러 지역을 넣은 여행은 첫 지역만 남는다 (entries 에는 늘 첫 지역이 들어 있다).
-- 앱도 이전 버전으로 되돌리지 않아도 된다: 새 앱은 trip_regions 가 없으면 첫 지역만으로 동작한다.

drop trigger if exists trip_regions_follow_entry on public.entries;
drop function if exists public.trip_regions_follow_entry();
drop function if exists public.save_trip_regions(uuid, jsonb);
drop table if exists public.trip_regions;

-- (만약 entries 자체가 잘못됐다면) 백업에서 되살리기 — 필요할 때만, 내용을 확인한 뒤 실행:
-- insert into public.entries select * from public.entries_backup_20261201 b
--   where not exists (select 1 from public.entries e where e.id = b.id);

-- 백업 지우기 — 새 구조가 잘 동작하는 것을 확인한 뒤(예: 1주일 뒤)에만:
-- drop table if exists public.entries_backup_20261201;
