-- 여행 기록장 · 다른 이동수단 기록 (기차 · 버스 · 자동차 · 배) — 2026-12-14 작성
-- Supabase 대시보드 > SQL Editor 에 붙여넣어 한 번 실행하세요. (여러 번 실행해도 안전합니다)
-- 비행(flights)과 테이블을 나눈 이유: 출발 · 도착이 공항 코드가 아니라 역 · 터미널 · 지역 이름(자유 입력)이고,
-- 비행 통계 · 업적(누적 비행시간 등)에 기차 · 버스 시간이 섞이지 않게 하려는 것. 기존 flights 테이블은 바뀌지 않는다.
-- 실행 전에도 앱은 열린다 (이동 기록만 비어 보이고, 저장하려 하면 오류가 난다).
-- 되돌리기: drop table if exists public.journeys;  (저장한 이동 기록이 모두 지워진다)

-- ── 테이블 ───────────────────────────────────────────────
create table if not exists public.journeys (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null references auth.users (id) on delete cascade,
  mode          text        not null check (mode in ('train', 'bus', 'car', 'ferry')),  -- 기차 · 버스 · 자동차 · 배
  journey_date  date        not null,
  from_place    text        not null,                 -- 출발 역 · 터미널 · 항구 · 지역 이름 (예: 서울역)
  to_place      text        not null,                 -- 도착 (예: 부산역)
  operator      text,                                 -- 회사 · 노선 · 차량 (예: KTX, 고속버스, 렌터카). 선택
  service_no    text,                                 -- 열차번호 · 노선번호 · 항차 (예: 101). 선택
  duration_min  integer     check (duration_min is null or duration_min >= 0),   -- 걸린 시간(분). 선택
  distance_km   integer     check (distance_km is null or distance_km >= 0),     -- 거리(km). 선택, 사용자가 적은 값
  note          text,
  created_at    timestamptz default now()
);

create index if not exists journeys_user_id_idx on public.journeys (user_id);

-- ── 행 단위 보안(RLS): 로그인한 사용자는 자기 행만 ────────
alter table public.journeys enable row level security;

drop policy if exists "journeys own select" on public.journeys;
drop policy if exists "journeys own insert" on public.journeys;
drop policy if exists "journeys own update" on public.journeys;
drop policy if exists "journeys own delete" on public.journeys;

create policy "journeys own select" on public.journeys
  for select using (auth.uid() = user_id);
create policy "journeys own insert" on public.journeys
  for insert with check (auth.uid() = user_id);
create policy "journeys own update" on public.journeys
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "journeys own delete" on public.journeys
  for delete using (auth.uid() = user_id);
