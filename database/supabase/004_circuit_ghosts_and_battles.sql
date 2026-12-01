-- 勉強サーキット: time-attack ghosts and 2-day lap battles (run in the Supabase SQL Editor of benkyo-quest).
-- Nothing destructive. Same style as before: closed tables, SECURITY DEFINER functions with the session token.

-- ---------- time attack ghosts: each player's best 4-lap run per course ----------
create table if not exists public.circuit_ghosts (
  account_id text not null references public.circuit_accounts(id) on delete cascade,
  course_id text not null check (char_length(course_id) <= 60),
  total_ms integer not null check (total_ms > 0),
  lap_ms jsonb not null,
  machine_id text,
  look jsonb not null default '{}'::jsonb,
  trace jsonb not null,
  sim_version integer not null,
  updated_at timestamptz not null default now(),
  primary key (account_id, course_id)
);
create index if not exists circuit_ghosts_course on public.circuit_ghosts(course_id, total_ms);
comment on table public.circuit_ghosts is '勉強サーキット: タイムアタック（4周）のベスト記録とゴーストの走行データ';
alter table public.circuit_ghosts enable row level security;
revoke all on public.circuit_ghosts from anon, authenticated;

-- keeps the faster run (a run from a newer simulation version always replaces an older one)
create or replace function public.circuit_ghost_submit(p_id text, p_token text, p_course text, p_total_ms int, p_lap_ms jsonb, p_machine text, p_look jsonb, p_trace jsonb, p_sim_version int) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); cur record;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if pg_column_size(p_trace) > 600000 or pg_column_size(p_look) > 4000 then return json_build_object('error', '記録が大きすぎます'); end if;
  if p_total_ms is null or p_total_ms <= 0 then return json_build_object('error', '記録がありません'); end if;
  select total_ms, sim_version into cur from circuit_ghosts where account_id = uid and course_id = p_course;
  if cur.total_ms is not null and cur.sim_version = p_sim_version and cur.total_ms <= p_total_ms then
    return json_build_object('ok', true, 'best', false, 'total_ms', cur.total_ms);
  end if;
  insert into circuit_ghosts(account_id, course_id, total_ms, lap_ms, machine_id, look, trace, sim_version, updated_at)
       values (uid, p_course, p_total_ms, p_lap_ms, left(p_machine, 60), p_look, p_trace, p_sim_version, now())
  on conflict (account_id, course_id) do update set total_ms = excluded.total_ms, lap_ms = excluded.lap_ms, machine_id = excluded.machine_id,
       look = excluded.look, trace = excluded.trace, sim_version = excluded.sim_version, updated_at = now();
  return json_build_object('ok', true, 'best', true, 'total_ms', p_total_ms);
end $$;

-- the board of a course: top 20 overall plus me and my friends (no traces)
create or replace function public.circuit_ghost_board(p_id text, p_token text, p_course text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  return json_build_object('rows', coalesce((
    select json_agg(r order by r."totalMs") from (
      select g.account_id as id, a.display_name as name, g.total_ms as "totalMs", g.lap_ms as "lapMs", g.machine_id as machine,
             g.sim_version as "simVersion", g.updated_at as "updatedAt", g.account_id = uid as me,
             exists (select 1 from circuit_friends f where f.account_id = uid and f.friend_id = g.account_id) as friend,
             (select count(*) + 1 from circuit_ghosts g2 where g2.course_id = g.course_id and g2.total_ms < g.total_ms) as rank
      from circuit_ghosts g join circuit_accounts a on a.id = g.account_id
      where g.course_id = p_course
        and (g.account_id = uid
             or g.account_id in (select friend_id from circuit_friends where account_id = uid)
             or g.account_id in (select account_id from circuit_ghosts where course_id = p_course order by total_ms limit 20))
    ) r), '[]'::json));
end $$;

create or replace function public.circuit_ghost_get(p_id text, p_token text, p_course text, p_account text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare g circuit_ghosts; nm text;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  select * into g from circuit_ghosts where course_id = p_course and account_id = lower(trim(p_account));
  if g.account_id is null then return json_build_object('error', 'その記録はありません'); end if;
  select display_name into nm from circuit_accounts where id = g.account_id;
  return json_build_object('id', g.account_id, 'name', nm, 'totalMs', g.total_ms, 'lapMs', g.lap_ms, 'machine', g.machine_id,
    'look', g.look, 'trace', g.trace, 'simVersion', g.sim_version);
end $$;

-- ---------- 2-day lap battles ----------
create table if not exists public.circuit_battles (
  id uuid primary key default gen_random_uuid(),
  course_id text not null check (char_length(course_id) <= 60),
  title text not null default '' check (char_length(title) <= 30),
  created_by text not null references public.circuit_accounts(id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create table if not exists public.circuit_battle_members (
  battle_id uuid not null references public.circuit_battles(id) on delete cascade,
  account_id text not null references public.circuit_accounts(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (battle_id, account_id)
);
create index if not exists circuit_battle_members_account on public.circuit_battle_members(account_id);
-- laps of one finished study session counted in a battle (once per session)
create table if not exists public.circuit_battle_laps (
  battle_id uuid not null references public.circuit_battles(id) on delete cascade,
  account_id text not null references public.circuit_accounts(id) on delete cascade,
  session_id text not null check (char_length(session_id) <= 80),
  laps numeric not null check (laps >= 0),
  study_ms bigint not null default 0,
  reported_at timestamptz not null default now(),
  primary key (battle_id, account_id, session_id)
);
comment on table public.circuit_battles is '勉強サーキット: 2日間の周回勝負（同じコースで勉強して周回数を競う）';
alter table public.circuit_battles enable row level security;
alter table public.circuit_battle_members enable row level security;
alter table public.circuit_battle_laps enable row level security;
revoke all on public.circuit_battles, public.circuit_battle_members, public.circuit_battle_laps from anon, authenticated;

-- start a battle now with friends (2 days); members must be my friends
create or replace function public.circuit_battle_create(p_id text, p_token text, p_course text, p_title text, p_members text[]) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); bid uuid; m text; n int := 0;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if coalesce(array_length(p_members, 1), 0) = 0 then return json_build_object('error', '一緒に走るフレンドを選んでください'); end if;
  if array_length(p_members, 1) > 7 then return json_build_object('error', '一緒に走れるのは7人までです'); end if;
  if (select count(*) from circuit_battle_members bm join circuit_battles b on b.id = bm.battle_id where bm.account_id = uid and b.ends_at > now()) >= 5 then
    return json_build_object('error', '同時に参加できる勝負は5つまでです');
  end if;
  insert into circuit_battles(course_id, title, created_by, ends_at) values (p_course, left(coalesce(trim(p_title), ''), 30), uid, now() + interval '2 days') returning id into bid;
  insert into circuit_battle_members(battle_id, account_id) values (bid, uid);
  foreach m in array p_members loop
    m := lower(trim(m));
    if exists (select 1 from circuit_friends where account_id = uid and friend_id = m) then
      insert into circuit_battle_members(battle_id, account_id) values (bid, m) on conflict do nothing;
      n := n + 1;
    end if;
  end loop;
  if n = 0 then
    delete from circuit_battles where id = bid;
    return json_build_object('error', 'フレンドだけ招待できます');
  end if;
  return json_build_object('id', bid);
end $$;

-- my battles (running, and finished in the last 7 days) with standings and each member's live card
create or replace function public.circuit_battles_mine(p_id text, p_token text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  return json_build_object('battles', coalesce((
    select json_agg(json_build_object(
      'id', b.id, 'course', b.course_id, 'title', b.title, 'createdBy', b.created_by, 'startsAt', b.starts_at, 'endsAt', b.ends_at,
      'members', (
        select json_agg(json_build_object(
          'id', a.id, 'name', a.display_name, 'me', a.id = uid,
          'laps', coalesce((select sum(l.laps) from circuit_battle_laps l where l.battle_id = b.id and l.account_id = a.id), 0),
          'studyMs', coalesce((select sum(l.study_ms) from circuit_battle_laps l where l.battle_id = b.id and l.account_id = a.id), 0),
          'machine', p.machine_id, 'card', coalesce(p.card, '{}'::jsonb)
        ))
        from circuit_battle_members bm join circuit_accounts a on a.id = bm.account_id left join circuit_players p on p.account_id = a.id
        where bm.battle_id = b.id)
    ) order by b.ends_at desc)
    from circuit_battles b
    where b.id in (select battle_id from circuit_battle_members where account_id = uid) and b.ends_at > now() - interval '7 days'
  ), '[]'::json));
end $$;

-- a finished study session: its laps count in every battle of mine on that course, in proportion to the
-- part of the session inside the battle's 2 days (once per session)
create or replace function public.circuit_battle_report(p_id text, p_token text, p_session text, p_course text, p_started bigint, p_ended bigint, p_laps int, p_study_ms bigint) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); b record; s0 timestamptz; s1 timestamptz; part numeric; n int := 0;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if p_ended <= p_started or p_laps < 0 or p_laps > 100000 then return json_build_object('error', 'bad session'); end if;
  s0 := to_timestamp(p_started / 1000.0);
  s1 := to_timestamp(p_ended / 1000.0);
  if s1 > now() + interval '5 minutes' then return json_build_object('error', 'bad time'); end if;
  for b in
    select bt.* from circuit_battles bt join circuit_battle_members bm on bm.battle_id = bt.id
    where bm.account_id = uid and bt.course_id = p_course and bt.starts_at < s1 and bt.ends_at > s0
  loop
    part := extract(epoch from (least(s1, b.ends_at) - greatest(s0, b.starts_at))) / extract(epoch from (s1 - s0));
    insert into circuit_battle_laps(battle_id, account_id, session_id, laps, study_ms)
         values (b.id, uid, p_session, round(p_laps * part, 1), round(p_study_ms * part))
    on conflict do nothing;
    n := n + 1;
  end loop;
  return json_build_object('ok', true, 'battles', n);
end $$;

revoke execute on function public.circuit_ghost_submit(text, text, text, int, jsonb, text, jsonb, jsonb, int), public.circuit_ghost_board(text, text, text),
  public.circuit_ghost_get(text, text, text, text), public.circuit_battle_create(text, text, text, text, text[]), public.circuit_battles_mine(text, text),
  public.circuit_battle_report(text, text, text, text, bigint, bigint, int, bigint) from public;
grant execute on function public.circuit_ghost_submit(text, text, text, int, jsonb, text, jsonb, jsonb, int), public.circuit_ghost_board(text, text, text),
  public.circuit_ghost_get(text, text, text, text), public.circuit_battle_create(text, text, text, text, text[]), public.circuit_battles_mine(text, text),
  public.circuit_battle_report(text, text, text, text, bigint, bigint, int, bigint) to anon, authenticated;
