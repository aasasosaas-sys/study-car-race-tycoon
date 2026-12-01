-- 勉強サーキット: ID + password accounts (no email), replacing 001's Supabase-Auth tables (they were empty).
-- Same style as the other apps in this project (seikei_*): tables are closed (RLS on, no policies) and are
-- reached only through the SECURITY DEFINER functions below. Passwords are bcrypt-hashed; session tokens are
-- random 32 bytes, stored only as SHA-256.
drop table if exists public.circuit_saves;
drop table if exists public.circuit_players;

create table public.circuit_accounts (
  id text primary key check (id ~ '^[a-z0-9_]{3,20}$'),
  pass_hash text not null,
  display_name text not null check (char_length(display_name) between 1 and 20),
  created_at timestamptz not null default now()
);
comment on table public.circuit_accounts is '勉強サーキット: ID/パスワードのアカウント（関数経由でのみアクセス）';

create table public.circuit_sessions (
  token_hash text primary key,
  account_id text not null references public.circuit_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_used timestamptz not null default now()
);
create index circuit_sessions_account on public.circuit_sessions(account_id);
comment on table public.circuit_sessions is '勉強サーキット: ログイン中の端末（トークンは SHA-256 のみ保存）';

create table public.circuit_saves (
  account_id text primary key references public.circuit_accounts(id) on delete cascade,
  data jsonb not null,
  save_version integer not null,
  rev integer not null,
  device text,
  updated_at timestamptz not null default now()
);
comment on table public.circuit_saves is '勉強サーキット: アカウントごとのセーブデータ（rev で上書き競合を防ぐ）';

create table public.circuit_players (
  account_id text primary key references public.circuit_accounts(id) on delete cascade,
  display_name text not null,
  machine_id text,
  total_study_ms bigint not null default 0,
  updated_at timestamptz not null default now()
);
comment on table public.circuit_players is '勉強サーキット: 公開プレイヤー情報（名前・マシン・累計勉強時間。フレンド・対戦用）';

alter table public.circuit_accounts enable row level security;
alter table public.circuit_sessions enable row level security;
alter table public.circuit_saves enable row level security;
alter table public.circuit_players enable row level security;
revoke all on public.circuit_accounts, public.circuit_sessions, public.circuit_saves, public.circuit_players from anon, authenticated;

-- internal helpers (not callable from the API)
create or replace function public.circuit_new_session(p_uid text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into circuit_sessions(token_hash, account_id) values (encode(extensions.digest(t, 'sha256'), 'hex'), p_uid);
  delete from circuit_sessions where account_id = p_uid and last_used < now() - interval '180 days';
  return t;
end $$;

create or replace function public.circuit_check(p_id text, p_token text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  update circuit_sessions set last_used = now()
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
     and account_id = lower(trim(p_id)) and last_used > now() - interval '180 days';
  get diagnostics n = row_count;
  return n > 0;
end $$;

revoke execute on function public.circuit_new_session(text) from public, anon, authenticated;
revoke execute on function public.circuit_check(text, text) from public, anon, authenticated;

-- API
create or replace function public.circuit_signup(p_id text, p_pass text, p_name text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); nm text := left(trim(coalesce(p_name, '')), 20);
begin
  if uid !~ '^[a-z0-9_]{3,20}$' then return json_build_object('error', 'IDは半角英数字と_で3〜20文字にしてください'); end if;
  if length(coalesce(p_pass, '')) < 6 then return json_build_object('error', 'パスワードは6文字以上にしてください'); end if;
  if nm = '' then nm := uid; end if;
  if exists (select 1 from circuit_accounts where id = uid) then return json_build_object('error', 'そのIDはすでに使われています'); end if;
  insert into circuit_accounts(id, pass_hash, display_name) values (uid, extensions.crypt(p_pass, extensions.gen_salt('bf', 10)), nm);
  return json_build_object('id', uid, 'name', nm, 'token', circuit_new_session(uid));
end $$;

create or replace function public.circuit_login(p_id text, p_pass text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); h text; nm text;
begin
  select pass_hash, display_name into h, nm from circuit_accounts where id = uid;
  if h is null or h <> extensions.crypt(coalesce(p_pass, ''), h) then
    perform pg_sleep(0.5);
    return json_build_object('error', 'IDかパスワードが違います');
  end if;
  return json_build_object('id', uid, 'name', nm, 'token', circuit_new_session(uid));
end $$;

create or replace function public.circuit_logout(p_id text, p_token text) returns json
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from circuit_sessions
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and account_id = lower(trim(p_id));
  return json_build_object('ok', true);
end $$;

create or replace function public.circuit_pull(p_id text, p_token text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare r circuit_saves; nm text;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  select display_name into nm from circuit_accounts where id = lower(trim(p_id));
  select * into r from circuit_saves where account_id = lower(trim(p_id));
  if r.account_id is null then return json_build_object('empty', true, 'name', nm); end if;
  return json_build_object('data', r.data, 'save_version', r.save_version, 'rev', r.rev, 'updated_at', r.updated_at, 'name', nm);
end $$;

-- upload only if the cloud is still at the revision this device last saw (p_rev, 0 = no save yet)
create or replace function public.circuit_push(p_id text, p_token text, p_data jsonb, p_save_version int, p_rev int, p_device text, p_machine text, p_study_ms bigint) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); cur int; nm text;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if pg_column_size(p_data) > 2000000 then return json_build_object('error', 'セーブデータが大きすぎます'); end if;
  select rev into cur from circuit_saves where account_id = uid for update;
  if coalesce(cur, 0) <> p_rev then return json_build_object('conflict', true, 'rev', coalesce(cur, 0)); end if;
  if cur is null then
    insert into circuit_saves(account_id, data, save_version, rev, device) values (uid, p_data, p_save_version, 1, left(p_device, 40));
  else
    update circuit_saves set data = p_data, save_version = p_save_version, rev = cur + 1, device = left(p_device, 40), updated_at = now() where account_id = uid;
  end if;
  select display_name into nm from circuit_accounts where id = uid;
  insert into circuit_players(account_id, display_name, machine_id, total_study_ms, updated_at)
       values (uid, nm, left(p_machine, 60), greatest(0, coalesce(p_study_ms, 0)), now())
  on conflict (account_id) do update set display_name = excluded.display_name, machine_id = excluded.machine_id, total_study_ms = excluded.total_study_ms, updated_at = now();
  return json_build_object('rev', coalesce(cur, 0) + 1);
end $$;

create or replace function public.circuit_set_name(p_id text, p_token text, p_name text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare nm text := left(trim(coalesce(p_name, '')), 20);
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
  if nm = '' then return json_build_object('error', '名前を入力してください'); end if;
  update circuit_accounts set display_name = nm where id = lower(trim(p_id));
  update circuit_players set display_name = nm, updated_at = now() where account_id = lower(trim(p_id));
  return json_build_object('name', nm);
end $$;

revoke execute on function public.circuit_signup(text, text, text), public.circuit_login(text, text), public.circuit_logout(text, text),
  public.circuit_pull(text, text), public.circuit_push(text, text, jsonb, int, int, text, text, bigint), public.circuit_set_name(text, text, text) from public;
grant execute on function public.circuit_signup(text, text, text), public.circuit_login(text, text), public.circuit_logout(text, text),
  public.circuit_pull(text, text), public.circuit_push(text, text, jsonb, int, int, text, text, bigint), public.circuit_set_name(text, text, text) to anon, authenticated;
