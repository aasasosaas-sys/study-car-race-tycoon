-- 勉強サーキット: フレンドは申し込み制に（Supabase の SQL Editor で実行。003 が必要）
--
-- * circuit_friend_add は「申し込み」になる。フレンドになるのは、相手が承認したときか、
--   お互いに申し込んでいたとき（相手からの申し込みがある状態で申し込むと、その場でフレンド）だけ。
-- * 申し込みを受け付けない設定（circuit_players.accept_requests = false）の人には申し込めない。
-- * 今までのフレンドはそのまま。

create table if not exists public.circuit_friend_requests (
  from_id text not null references public.circuit_accounts(id) on delete cascade,
  to_id text not null references public.circuit_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index if not exists circuit_friend_requests_to on public.circuit_friend_requests(to_id);
comment on table public.circuit_friend_requests is '勉強サーキット: フレンド申し込み（承認待ち）';
alter table public.circuit_friend_requests enable row level security;
revoke all on public.circuit_friend_requests from anon, authenticated;

alter table public.circuit_players add column if not exists accept_requests boolean not null default true;

-- send a request (by friend code = account id, or from the time attack board). Becomes a friendship at once
-- when the other player had already sent me one.
create or replace function public.circuit_friend_add(p_id text, p_token text, p_friend text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); fid text := lower(trim(coalesce(p_friend, ''))); n int; nm text;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if fid = uid then return json_build_object('error', '自分には申し込めません'); end if;
  select display_name into nm from circuit_accounts where id = fid;
  if not found then
    perform pg_sleep(0.3);
    return json_build_object('error', 'そのIDのプレイヤーはいません');
  end if;
  if exists (select 1 from circuit_friends where account_id = uid and friend_id = fid) then
    return json_build_object('ok', true, 'friend', true, 'name', nm);
  end if;
  select count(*) into n from circuit_friends where account_id = uid;
  if n >= 100 then return json_build_object('error', 'フレンドは100人までです'); end if;
  -- they asked me first: we are friends now
  if exists (select 1 from circuit_friend_requests where from_id = fid and to_id = uid) then
    insert into circuit_friends(account_id, friend_id) values (uid, fid), (fid, uid) on conflict do nothing;
    delete from circuit_friend_requests where (from_id = fid and to_id = uid) or (from_id = uid and to_id = fid);
    return json_build_object('ok', true, 'friend', true, 'name', nm);
  end if;
  if exists (select 1 from circuit_players where account_id = fid and not accept_requests) then
    return json_build_object('error', 'この人はフレンド申し込みを受け付けていません');
  end if;
  select count(*) into n from circuit_friend_requests where from_id = uid;
  if n >= 50 then return json_build_object('error', '承認待ちの申し込みが多すぎます（50件まで）'); end if;
  insert into circuit_friend_requests(from_id, to_id) values (uid, fid) on conflict do nothing;
  return json_build_object('ok', true, 'requested', true, 'name', nm);
end $$;

-- requests to me and from me, and whether I accept requests
create or replace function public.circuit_friend_requests_list(p_id text, p_token text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  return json_build_object(
    'accept', coalesce((select accept_requests from circuit_players where account_id = uid), true),
    'incoming', coalesce((select json_agg(json_build_object('id', a.id, 'name', a.display_name, 'at', r.created_at) order by r.created_at desc)
      from circuit_friend_requests r join circuit_accounts a on a.id = r.from_id where r.to_id = uid), '[]'::json),
    'outgoing', coalesce((select json_agg(json_build_object('id', a.id, 'name', a.display_name, 'at', r.created_at) order by r.created_at desc)
      from circuit_friend_requests r join circuit_accounts a on a.id = r.to_id where r.from_id = uid), '[]'::json));
end $$;

-- accept (true) or decline (false) a request to me
create or replace function public.circuit_friend_answer(p_id text, p_token text, p_from text, p_accept boolean) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); fid text := lower(trim(coalesce(p_from, ''))); n int;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if not exists (select 1 from circuit_friend_requests where from_id = fid and to_id = uid) then
    return json_build_object('error', '申し込みが見つかりません');
  end if;
  if p_accept then
    select count(*) into n from circuit_friends where account_id = uid;
    if n >= 100 then return json_build_object('error', 'フレンドは100人までです'); end if;
    insert into circuit_friends(account_id, friend_id) values (uid, fid), (fid, uid) on conflict do nothing;
  end if;
  delete from circuit_friend_requests where (from_id = fid and to_id = uid) or (from_id = uid and to_id = fid);
  return json_build_object('ok', true);
end $$;

-- take back a request I sent
create or replace function public.circuit_friend_cancel(p_id text, p_token text, p_to text) returns json
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  delete from circuit_friend_requests where from_id = lower(trim(p_id)) and to_id = lower(trim(coalesce(p_to, '')));
  return json_build_object('ok', true);
end $$;

-- settings: accept friend requests or not (turning it off also clears the requests waiting for me)
create or replace function public.circuit_friend_accepting(p_id text, p_token text, p_accept boolean) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); nm text;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  select display_name into nm from circuit_accounts where id = uid;
  insert into circuit_players(account_id, display_name, accept_requests, updated_at) values (uid, nm, p_accept, now())
  on conflict (account_id) do update set accept_requests = excluded.accept_requests;
  if not p_accept then delete from circuit_friend_requests where to_id = uid; end if;
  return json_build_object('ok', true);
end $$;

revoke execute on function public.circuit_friend_requests_list(text, text), public.circuit_friend_answer(text, text, text, boolean),
  public.circuit_friend_cancel(text, text, text), public.circuit_friend_accepting(text, text, boolean) from public;
grant execute on function public.circuit_friend_add(text, text, text), public.circuit_friend_requests_list(text, text), public.circuit_friend_answer(text, text, text, boolean),
  public.circuit_friend_cancel(text, text, text), public.circuit_friend_accepting(text, text, boolean) to anon, authenticated;
