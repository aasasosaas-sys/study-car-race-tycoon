-- Applied to the Supabase project "benkyo-quest" (shared with other apps; this game's tables start with circuit_,
-- because race_ is already used there). Migration name: circuit_saves_and_players (2026-12-01).
create table public.circuit_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  save_version integer not null,
  rev integer not null default 1,
  device text,
  updated_at timestamptz not null default now()
);
comment on table public.circuit_saves is '勉強サーキット: アカウントごとのセーブデータ（プロフィール・走行中の記録）。本人だけ読み書き';
alter table public.circuit_saves enable row level security;
create policy "circuit_saves own select" on public.circuit_saves for select to authenticated using ((select auth.uid()) = user_id);
create policy "circuit_saves own insert" on public.circuit_saves for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "circuit_saves own update" on public.circuit_saves for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.circuit_players (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 20),
  machine_id text,
  total_study_ms bigint not null default 0,
  updated_at timestamptz not null default now()
);
comment on table public.circuit_players is '勉強サーキット: 公開プレイヤー情報（名前・マシン・累計勉強時間）。ログインした人は誰でも読める・書けるのは本人だけ';
alter table public.circuit_players enable row level security;
create policy "circuit_players read" on public.circuit_players for select to authenticated using (true);
create policy "circuit_players own insert" on public.circuit_players for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "circuit_players own update" on public.circuit_players for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update on public.circuit_saves to authenticated;
grant select, insert, update on public.circuit_players to authenticated;
revoke all on public.circuit_saves from anon;
revoke all on public.circuit_players from anon;
