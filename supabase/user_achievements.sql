-- 여행 기록장 · 업적(메달) 달성 기록
-- user_achievements: 달성한 (업적, 단계) 하나당 한 행. 단계형 업적은 단계마다 행이 따로 생깁니다.
-- 업적 정의는 앱의 data/achievements.json 에 있고, 여기에는 '누가 무엇을 언제 달성했는지'만 남깁니다.
-- Supabase 대시보드 > SQL Editor 에 붙여넣어 한 번 실행하세요. (여러 번 실행해도 안전합니다)

create table if not exists public.user_achievements (
  user_id        uuid        not null references auth.users (id) on delete cascade,
  achievement_id text        not null,
  tier           text        not null,                 -- 'bronze' | 'silver' | 'gold' | … | 단일 업적은 'complete'
  unlocked_at    timestamptz not null default now(),
  primary key (user_id, achievement_id, tier)
);

-- ── 행 단위 보안(RLS): 로그인한 사용자는 자기 행만 ────────
alter table public.user_achievements enable row level security;

drop policy if exists "user_achievements own select" on public.user_achievements;
drop policy if exists "user_achievements own insert" on public.user_achievements;
drop policy if exists "user_achievements own update" on public.user_achievements;
drop policy if exists "user_achievements own delete" on public.user_achievements;

create policy "user_achievements own select" on public.user_achievements
  for select using (auth.uid() = user_id);
create policy "user_achievements own insert" on public.user_achievements
  for insert with check (auth.uid() = user_id);
create policy "user_achievements own update" on public.user_achievements
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "user_achievements own delete" on public.user_achievements
  for delete using (auth.uid() = user_id);
