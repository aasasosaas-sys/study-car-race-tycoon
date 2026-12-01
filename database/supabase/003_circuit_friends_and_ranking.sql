-- 勉強サーキット: friends and study-time ranking (run in the Supabase SQL Editor of benkyo-quest).
-- Adds nothing destructive. Friends are mutual: adding someone by ID makes you friends both ways.
-- The player card gets a small "now" status (studying / break / idle, today's study) shown to friends.

alter table public.circuit_players add column if not exists card jsonb not null default '{}'::jsonb;

create table if not exists public.circuit_friends (
  account_id text not null references public.circuit_accounts(id) on delete cascade,
  friend_id text not null references public.circuit_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (account_id, friend_id),
  check (account_id <> friend_id)
);
comment on table public.circuit_friends is '勉強サーキット: フレンド（双方向に2行）';
alter table public.circuit_friends enable row level security;
revoke all on public.circuit_friends from anon, authenticated;

-- my current status for friends: {status, sessionStudyMs, at, todayMs, dayKey, courseId}
create or replace function public.circuit_card(p_id text, p_token text, p_card jsonb) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); nm text;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if pg_column_size(p_card) > 4000 then return json_build_object('error', 'too large'); end if;
  select display_name into nm from circuit_accounts where id = uid;
  insert into circuit_players(account_id, display_name, card, updated_at) values (uid, nm, p_card, now())
  on conflict (account_id) do update set card = excluded.card, updated_at = now();
  return json_build_object('ok', true);
end $$;

create or replace function public.circuit_friend_add(p_id text, p_token text, p_friend text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); fid text := lower(trim(coalesce(p_friend, ''))); n int;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if fid = uid then return json_build_object('error', '自分は追加できません'); end if;
  if not exists (select 1 from circuit_accounts where id = fid) then
    perform pg_sleep(0.3);
    return json_build_object('error', 'そのIDのプレイヤーはいません');
  end if;
  select count(*) into n from circuit_friends where account_id = uid;
  if n >= 100 then return json_build_object('error', 'フレンドは100人までです'); end if;
  insert into circuit_friends(account_id, friend_id) values (uid, fid), (fid, uid) on conflict do nothing;
  return json_build_object('ok', true, 'name', (select display_name from circuit_accounts where id = fid));
end $$;

create or replace function public.circuit_friend_remove(p_id text, p_token text, p_friend text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); fid text := lower(trim(coalesce(p_friend, '')));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  delete from circuit_friends where (account_id = uid and friend_id = fid) or (account_id = fid and friend_id = uid);
  return json_build_object('ok', true);
end $$;

-- friends with their cards (and me first)
create or replace function public.circuit_friends_list(p_id text, p_token text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  return json_build_object('friends', coalesce((
    select json_agg(json_build_object(
      'id', a.id, 'name', a.display_name, 'me', a.id = uid,
      'machine', p.machine_id, 'totalMs', coalesce(p.total_study_ms, 0), 'card', coalesce(p.card, '{}'::jsonb), 'updatedAt', p.updated_at
    ) order by (a.id = uid) desc, p.updated_at desc nulls last)
    from circuit_accounts a left join circuit_players p on p.account_id = a.id
    where a.id = uid or a.id in (select friend_id from circuit_friends where account_id = uid)
  ), '[]'::json));
end $$;

-- total study time ranking: scope 'friends' (me + friends) or 'all' (top 50 + my place)
create or replace function public.circuit_ranking(p_id text, p_token text, p_scope text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); myrank int;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if p_scope = 'friends' then
    return json_build_object('rows', coalesce((
      select json_agg(r order by r.rank) from (
        select rank() over (order by p.total_study_ms desc) as rank, a.id, a.display_name as name, p.machine_id as machine, p.total_study_ms as "totalMs", a.id = uid as me
        from circuit_accounts a join circuit_players p on p.account_id = a.id
        where a.id = uid or a.id in (select friend_id from circuit_friends where account_id = uid)
      ) r), '[]'::json));
  end if;
  select r.rank into myrank from (select account_id, rank() over (order by total_study_ms desc) as rank from circuit_players) r where r.account_id = uid;
  return json_build_object('me', myrank, 'rows', coalesce((
    select json_agg(r order by r.rank) from (
      select rank() over (order by p.total_study_ms desc) as rank, a.id, a.display_name as name, p.machine_id as machine, p.total_study_ms as "totalMs", a.id = uid as me
      from circuit_accounts a join circuit_players p on p.account_id = a.id
      order by p.total_study_ms desc limit 50
    ) r), '[]'::json));
end $$;

revoke execute on function public.circuit_card(text, text, jsonb), public.circuit_friend_add(text, text, text), public.circuit_friend_remove(text, text, text),
  public.circuit_friends_list(text, text), public.circuit_ranking(text, text, text) from public;
grant execute on function public.circuit_card(text, text, jsonb), public.circuit_friend_add(text, text, text), public.circuit_friend_remove(text, text, text),
  public.circuit_friends_list(text, text), public.circuit_ranking(text, text, text) to anon, authenticated;
