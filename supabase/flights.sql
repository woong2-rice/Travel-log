-- 여행 기록장 · 비행 기록 테이블
-- Supabase 대시보드 > SQL Editor 에 붙여넣어 한 번 실행하세요. (여러 번 실행해도 안전합니다)
-- flights: 비행 한 번당 한 행. 공항·항공사는 코드만 저장하고 이름·좌표는 앱의 data/airports.json, airlines.json 에서 찾습니다.

-- ── 테이블 ───────────────────────────────────────────────
create table if not exists public.flights (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null references auth.users (id) on delete cascade,
  flight_date   date        not null,
  dep_code      text        not null,                 -- 출발 공항 IATA 코드 (예: ICN)
  arr_code      text        not null,                 -- 도착 공항 IATA 코드 (예: NRT)
  airline_code  text,                                 -- 항공사 IATA 코드 (예: KE). 선택
  flight_no     text,                                 -- 편명 (예: KE703). 선택
  duration_min  integer,                              -- 비행시간(분). 비워 두면 앱이 거리로 추정해 '약'으로 표시
  distance_km   integer,                              -- 대권 거리(km). 앱이 하버사인으로 계산해 저장
  seat_class    text,                                 -- 'economy' | 'premium' | 'business' | 'first'. 선택
  note          text,
  created_at    timestamptz default now()
);

create index if not exists flights_user_id_idx on public.flights (user_id);

-- ── 행 단위 보안(RLS): 로그인한 사용자는 자기 행만 ────────
alter table public.flights enable row level security;

drop policy if exists "flights own select" on public.flights;
drop policy if exists "flights own insert" on public.flights;
drop policy if exists "flights own update" on public.flights;
drop policy if exists "flights own delete" on public.flights;

create policy "flights own select" on public.flights
  for select using (auth.uid() = user_id);
create policy "flights own insert" on public.flights
  for insert with check (auth.uid() = user_id);
create policy "flights own update" on public.flights
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "flights own delete" on public.flights
  for delete using (auth.uid() = user_id);
