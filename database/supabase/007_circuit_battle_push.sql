-- 勉強サーキット: 周回勝負の相手が勉強を始めたら通知する（Web Push）
-- Run in the Supabase SQL Editor (benkyo-quest). Needs 002–004.
--
-- * circuit_push_subs: push subscriptions, made only from the installed web app (home screen).
-- * circuit_push_targets: called by the Edge Function "circuit-notify" (service role only) when a player starts
--   studying: returns the subscriptions of everyone in that player's running battles, at most once per
--   study session (circuit_players.last_push_session), and only while the card really says "study".

create table if not exists public.circuit_push_subs (
  endpoint text primary key check (char_length(endpoint) <= 1000),
  account_id text not null references public.circuit_accounts(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists circuit_push_subs_account on public.circuit_push_subs(account_id);
comment on table public.circuit_push_subs is '勉強サーキット: Web Push の購読（ホーム画面のWebアプリだけ）';
alter table public.circuit_push_subs enable row level security;
revoke all on public.circuit_push_subs from anon, authenticated;

alter table public.circuit_players add column if not exists last_push_session text;

create or replace function public.circuit_push_subscribe(p_id text, p_token text, p_endpoint text, p_p256dh text, p_auth text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if p_endpoint !~ '^https://' then return json_build_object('error', 'endpoint'); end if;
  insert into circuit_push_subs(endpoint, account_id, p256dh, auth) values (p_endpoint, uid, p_p256dh, p_auth)
  on conflict (endpoint) do update set account_id = excluded.account_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  -- keep the 5 newest devices
  delete from circuit_push_subs where account_id = uid and endpoint not in (
    select endpoint from circuit_push_subs where account_id = uid order by created_at desc limit 5);
  return json_build_object('ok', true);
end $$;

create or replace function public.circuit_push_unsubscribe(p_id text, p_token text, p_endpoint text) returns json
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  delete from circuit_push_subs where endpoint = p_endpoint and account_id = lower(trim(p_id));
  return json_build_object('ok', true);
end $$;

-- for the Edge Function only (service role): who to tell that p_id started studying
create or replace function public.circuit_push_targets(p_id text, p_token text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); c jsonb; sid text; nm text; res json;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  select card, coalesce(display_name, uid) into c, nm from circuit_players where account_id = uid;
  sid := c->>'sessionId';
  if c is null or c->>'status' <> 'study' or sid is null then return json_build_object('targets', '[]'::json); end if;
  update circuit_players set last_push_session = sid
   where account_id = uid and last_push_session is distinct from sid;
  if not found then return json_build_object('targets', '[]'::json); end if;
  select coalesce(json_agg(json_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'battle', t.title)), '[]'::json) into res
  from (
    select distinct on (other.account_id) other.account_id, b.title
    from circuit_battle_members me
    join circuit_battles b on b.id = me.battle_id and b.ends_at > now() and b.starts_at <= now()
    join circuit_battle_members other on other.battle_id = b.id and other.account_id <> uid
    where me.account_id = uid
    order by other.account_id, b.ends_at
  ) t
  join circuit_push_subs s on s.account_id = t.account_id;
  return json_build_object('name', nm, 'targets', res);
end $$;

create or replace function public.circuit_push_drop(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from circuit_push_subs where endpoint = p_endpoint;
$$;

revoke execute on function public.circuit_push_subscribe(text, text, text, text, text), public.circuit_push_unsubscribe(text, text, text),
  public.circuit_push_targets(text, text), public.circuit_push_drop(text) from public;
grant execute on function public.circuit_push_subscribe(text, text, text, text, text), public.circuit_push_unsubscribe(text, text, text) to anon, authenticated;
-- Supabase grants new functions to anon/authenticated by default: take that back for the service-only ones
revoke execute on function public.circuit_push_targets(text, text), public.circuit_push_drop(text) from anon, authenticated;
grant execute on function public.circuit_push_targets(text, text), public.circuit_push_drop(text) to service_role;
