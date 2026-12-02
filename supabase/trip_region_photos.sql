-- 여행 기록장 · 지역마다 사진 (6단계)
-- 여행 하나에 '대표 사진 1장'(entries.photo_url) 또는 '지역마다 사진'(trip_regions.photo_url)을 고른다.
-- 기존 데이터는 바뀌지 않는다 (칸을 하나 더할 뿐). 여러 번 실행해도 안전하다.
-- 되돌리기: alter table public.trip_regions drop column if exists photo_url;  (그 뒤 trip_regions.sql 의 저장 함수를 다시 실행)

alter table public.trip_regions add column if not exists photo_url text;

-- 저장 함수: 지역마다 photo_url 을 받는다.
-- 업데이트 전 앱은 photo_url 을 보내지 않으므로, 그 키가 아예 없는 지역은 원래 사진을 그대로 둔다 (사진이 지워지지 않게).
-- 사진을 빼려면 "photo_url": null 을 보낸다.
create or replace function public.save_trip_regions(p_entry_id uuid, p_regions jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  old_photos jsonb;
begin
  if jsonb_typeof(p_regions) <> 'array' or jsonb_array_length(p_regions) = 0 then
    raise exception '지역이 하나 이상 있어야 해요';
  end if;
  if not exists (select 1 from public.entries where id = p_entry_id and user_id = (select auth.uid())) then
    raise exception '여행 기록을 찾을 수 없어요';
  end if;

  select coalesce(jsonb_object_agg(scope || ':' || region_id, photo_url), '{}'::jsonb) into old_photos
    from public.trip_regions where entry_id = p_entry_id and photo_url is not null;

  delete from public.trip_regions where entry_id = p_entry_id;
  insert into public.trip_regions (entry_id, user_id, position, scope, region_id, region_name, visit_date, photo_url)
  select p_entry_id, (select auth.uid()), (r.ord - 1)::smallint,
         r.v ->> 'scope', r.v ->> 'region_id', r.v ->> 'region_name', nullif(r.v ->> 'visit_date', '')::date,
         case when r.v ? 'photo_url' then nullif(r.v ->> 'photo_url', '')
              else old_photos ->> ((r.v ->> 'scope') || ':' || (r.v ->> 'region_id')) end
  from jsonb_array_elements(p_regions) with ordinality as r(v, ord);

  update public.entries
     set scope = p_regions -> 0 ->> 'scope', region_id = p_regions -> 0 ->> 'region_id', region_name = p_regions -> 0 ->> 'region_name'
   where id = p_entry_id
     and (scope, region_id, region_name) is distinct from (p_regions -> 0 ->> 'scope', p_regions -> 0 ->> 'region_id', p_regions -> 0 ->> 'region_name');
end;
$$;

revoke all on function public.save_trip_regions(uuid, jsonb) from public, anon;
grant execute on function public.save_trip_regions(uuid, jsonb) to authenticated;
