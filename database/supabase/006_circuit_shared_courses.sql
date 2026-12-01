-- 勉強サーキット: player-made courses published with a name, raced in time attack with friends only.
-- Run in the Supabase SQL Editor of benkyo-quest. Nothing destructive (a table, new functions, and the two
-- national ghost functions replaced so shared courses never show up nationally).
-- A shared course's ghosts live in circuit_ghosts with course_id 'shared-<uuid>'.

create table if not exists public.circuit_courses (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.circuit_accounts(id) on delete cascade,
  local_id text not null check (char_length(local_id) <= 80),
  name text not null check (char_length(name) between 1 and 30),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, local_id)
);
comment on table public.circuit_courses is '勉強サーキット: 名前付きで投稿した自作コース（フレンドだけがタイムアタックで走れる）';
alter table public.circuit_courses enable row level security;
revoke all on public.circuit_courses from anon, authenticated;

-- may I race this shared course? (mine, or a friend's)
create or replace function public.circuit_course_allowed(p_uid text, p_course text) returns boolean
language sql security definer set search_path = public, extensions as $$
  select exists (
    select 1 from circuit_courses c
    where 'shared-' || c.id::text = p_course
      and (c.owner_id = p_uid or exists (select 1 from circuit_friends f where f.account_id = p_uid and f.friend_id = c.owner_id))
  );
$$;
revoke execute on function public.circuit_course_allowed(text, text) from public, anon, authenticated;

-- publish (or update) one of my courses under a name
create or replace function public.circuit_course_publish(p_id text, p_token text, p_local_id text, p_name text, p_data jsonb) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); nm text := left(trim(coalesce(p_name, '')), 30); cid uuid;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if nm = '' then return json_build_object('error', 'コースの名前を入れてください'); end if;
  if pg_column_size(p_data) > 200000 then return json_build_object('error', 'コースが大きすぎます'); end if;
  if (select count(*) from circuit_courses where owner_id = uid) >= 30 and not exists (select 1 from circuit_courses where owner_id = uid and local_id = p_local_id) then
    return json_build_object('error', '投稿できるコースは30本までです');
  end if;
  insert into circuit_courses(owner_id, local_id, name, data) values (uid, p_local_id, nm, p_data)
  on conflict (owner_id, local_id) do update set name = excluded.name, data = excluded.data, updated_at = now()
  returning id into cid;
  return json_build_object('id', cid);
end $$;

create or replace function public.circuit_course_unpublish(p_id text, p_token text, p_course uuid) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  delete from circuit_ghosts where course_id = 'shared-' || p_course::text and exists (select 1 from circuit_courses where id = p_course and owner_id = uid);
  delete from circuit_courses where id = p_course and owner_id = uid;
  return json_build_object('ok', true);
end $$;

-- courses I can race: mine and my friends'
create or replace function public.circuit_courses_shared(p_id text, p_token text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  return json_build_object('courses', coalesce((
    select json_agg(json_build_object(
      'id', c.id, 'localId', c.local_id, 'name', c.name, 'data', c.data, 'owner', c.owner_id, 'ownerName', a.display_name,
      'mine', c.owner_id = uid, 'updatedAt', c.updated_at,
      'runners', (select count(*) from circuit_ghosts g where g.course_id = 'shared-' || c.id::text),
      'best', (select min(g.total_ms) from circuit_ghosts g where g.course_id = 'shared-' || c.id::text
                 and (g.account_id = uid or g.account_id in (select friend_id from circuit_friends where account_id = uid)))
    ) order by c.updated_at desc)
    from circuit_courses c join circuit_accounts a on a.id = c.owner_id
    where c.owner_id = uid or c.owner_id in (select friend_id from circuit_friends where account_id = uid)
  ), '[]'::json));
end $$;

-- ghosts on a shared course: me and my friends only (with runs), fastest first
create or replace function public.circuit_shared_ghosts(p_id text, p_token text, p_course text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if not circuit_course_allowed(uid, p_course) then return json_build_object('error', 'フレンドのコースだけ走れます'); end if;
  return json_build_object('ghosts', coalesce((
    select json_agg(r order by r."totalMs") from (
      select g.account_id as id, a.display_name as name, g.total_ms as "totalMs", g.lap_ms as "lapMs", g.machine_id as machine,
             g.look, g.trace, g.sim_version as "simVersion", g.account_id = uid as me,
             row_number() over (order by g.total_ms, g.updated_at) as rank
      from circuit_ghosts g join circuit_accounts a on a.id = g.account_id
      where g.course_id = p_course
        and (g.account_id = uid or g.account_id in (select friend_id from circuit_friends where account_id = uid))
      order by g.total_ms, g.updated_at
      limit 20
    ) r), '[]'::json));
end $$;

-- national functions never show shared courses; submitting to a shared course needs access
create or replace function public.circuit_ghost_submit(p_id text, p_token text, p_course text, p_total_ms int, p_lap_ms jsonb, p_machine text, p_look jsonb, p_trace jsonb, p_sim_version int) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); cur record;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if p_course like 'shared-%' and not circuit_course_allowed(uid, p_course) then return json_build_object('error', 'フレンドのコースだけ走れます'); end if;
  if pg_column_size(p_trace) > 600000 or pg_column_size(p_look) > 300000 then return json_build_object('error', '記録が大きすぎます'); end if;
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

create or replace function public.circuit_ghost_top(p_id text, p_token text, p_course text, p_n int) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if p_course like 'shared-%' then return json_build_object('ghosts', '[]'::json); end if;
  return json_build_object('ghosts', coalesce((
    select json_agg(r order by r."totalMs") from (
      select g.account_id as id, a.display_name as name, g.total_ms as "totalMs", g.lap_ms as "lapMs", g.machine_id as machine,
             g.look, g.trace, g.sim_version as "simVersion", g.account_id = uid as me,
             row_number() over (order by g.total_ms, g.updated_at) as rank
      from circuit_ghosts g join circuit_accounts a on a.id = g.account_id
      where g.course_id = p_course
      order by g.total_ms, g.updated_at
      limit greatest(1, least(coalesce(p_n, 5), 5))
    ) r), '[]'::json));
end $$;

create or replace function public.circuit_ghost_board(p_id text, p_token text, p_course text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if p_course like 'shared-%' then return json_build_object('rows', '[]'::json); end if;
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
declare uid text := lower(trim(p_id)); g circuit_ghosts; nm text;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if p_course like 'shared-%' and not circuit_course_allowed(uid, p_course) then return json_build_object('error', 'フレンドのコースだけ走れます'); end if;
  select * into g from circuit_ghosts where course_id = p_course and account_id = lower(trim(p_account));
  if g.account_id is null then return json_build_object('error', 'その記録はありません'); end if;
  select display_name into nm from circuit_accounts where id = g.account_id;
  return json_build_object('id', g.account_id, 'name', nm, 'totalMs', g.total_ms, 'lapMs', g.lap_ms, 'machine', g.machine_id,
    'look', g.look, 'trace', g.trace, 'simVersion', g.sim_version);
end $$;

revoke execute on function public.circuit_course_publish(text, text, text, text, jsonb), public.circuit_course_unpublish(text, text, uuid),
  public.circuit_courses_shared(text, text), public.circuit_shared_ghosts(text, text, text) from public;
grant execute on function public.circuit_course_publish(text, text, text, text, jsonb), public.circuit_course_unpublish(text, text, uuid),
  public.circuit_courses_shared(text, text), public.circuit_shared_ghosts(text, text, text) to anon, authenticated;
