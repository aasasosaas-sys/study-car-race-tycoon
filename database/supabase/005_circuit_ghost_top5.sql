-- 勉強サーキット: time-attack ghosts keep the whole machine look (parts, paint, body work, model) and the
-- national top 5 (5 different players) of a course can be fetched with their runs in one call.
-- Run in the Supabase SQL Editor of benkyo-quest. Nothing destructive (functions replaced / added).

-- same as before, but the look may now carry the body work (drill / sand / paint operations): larger limit
create or replace function public.circuit_ghost_submit(p_id text, p_token text, p_course text, p_total_ms int, p_lap_ms jsonb, p_machine text, p_look jsonb, p_trace jsonb, p_sim_version int) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id)); cur record;
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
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

-- the fastest p_n players of a course (one run each = their best), with machine look and run
create or replace function public.circuit_ghost_top(p_id text, p_token text, p_course text, p_n int) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare uid text := lower(trim(p_id));
begin
  if not circuit_check(p_id, p_token) then return json_build_object('error', 'auth'); end if;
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

revoke execute on function public.circuit_ghost_top(text, text, text, int) from public;
grant execute on function public.circuit_ghost_top(text, text, text, int) to anon, authenticated;
