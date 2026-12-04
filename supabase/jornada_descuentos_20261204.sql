-- Descuentos de la jornada (el dueño, 4/12/2026). Lo mismo que está en vitalis.sql; re-ejecutable, no borra datos.
-- Una tabla nueva (jornada_ded) con sus funciones (ded_add, ded_del) y lo descontado de cada día en el RMO guardado (rmo_days.ded_ms).
alter table public.rmo_days add column if not exists ded_ms integer not null default 0 check (ded_ms between 0 and 86400000); -- lo descontado de la jornada ese día (reunión, capacitación…)

create or replace function public.rmo_save(rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); r jsonb; u uuid; d date; n int := 0; lead boolean := coalesce(public.my_role(), '') in ('admin', 'leader');
begin
  if t is null then raise exception 'sin mesa'; end if;
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 50 then raise exception 'BAD: lista de hasta 50'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    u := case when r->>'uid' ~ '^[0-9a-f-]{36}$' then (r->>'uid')::uuid else auth.uid() end;
    if u <> auth.uid() and not lead then continue; end if; -- lo de otro solo lo guarda el team leader o el admin
    if not exists (select 1 from public.profiles p where p.id = u and p.team_id = t) then continue; end if;
    d := case when r->>'date' ~ '^\d{4}-\d\d-\d\d$' then (r->>'date')::date else current_date end;
    if d > current_date or d < current_date - 2 then continue; end if; -- solo hoy y los dos días anteriores
    insert into public.rmo_days (team_id, user_id, date, n, talk_ms, dead_ms, req, q, open, ded_ms, updated_at)
      values (t, u, d, greatest(0, least(100000, coalesce((r->>'n')::int, 0))), greatest(0, least(86400000, coalesce((r->>'talk')::int, 0))), greatest(0, least(86400000, coalesce((r->>'dead')::int, 0))),
        case when r->>'req' ~ '^\d{1,6}$' then (r->>'req')::int end, case when r->>'q' in ('1','2','3') then (r->>'q')::smallint end, coalesce(r->>'open', 'true') = 'true',
        case when r->>'ded' ~ '^\d{1,8}$' then least(86400000, (r->>'ded')::int) else 0 end, now())
      on conflict (user_id, date) do update set n = excluded.n, talk_ms = excluded.talk_ms, dead_ms = excluded.dead_ms, req = excluded.req, q = excluded.q, open = excluded.open, ded_ms = excluded.ded_ms, updated_at = now();
    n := n + 1;
  end loop;
  return json_build_object('ok', true, 'n', n);
end $$;
revoke all on function public.rmo_save(jsonb) from public, anon;
grant execute on function public.rmo_save(jsonb) to authenticated;

-- ---------- descuentos de la jornada (el dueño, 4/12/2026: "agreguemos un sistema de deducciones de jornada. por ejemplo: si hace 10 minutos
-- estás afk que te pregunte si estabas en los 10. agreguemos que el teamleader pueda agregar minutos de reunión a todas o a seleccionadas
-- personas y demás") ----------
-- Un tramo del día que no cuenta como tiempo muerto y achica el mínimo del día en proporción: reunión, capacitación, sistema caído, permiso u
-- otro. Lo carga el team leader o el admin a toda la mesa o a algunos (ded_add), y el agente para sí cuando Vitalis le pregunta "¿estabas en
-- los 10?" después de 10 min sin usar la compu y contesta "en una reunión" (no "permiso": ese lo da el team leader). Se quita con ded_del: el
-- team leader o el admin cualquiera; el agente, solo lo que marcó él. Lo lee cada uno lo suyo, y el team leader y el admin toda la mesa.
create table if not exists public.jornada_ded (
  id         bigint generated always as identity primary key,
  team_id    uuid not null references public.teams(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  s          timestamptz not null,
  e          timestamptz not null,
  kind       text not null check (kind in ('reunion', 'capacitacion', 'sistema', 'permiso', 'otro')),
  note       text check (note is null or char_length(note) <= 200),
  added_by   uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (e > s and e - s <= interval '10 hours'));
create unique index if not exists jornada_ded_uniq on public.jornada_ded (user_id, s, e);
create index if not exists jornada_ded_team on public.jornada_ded (team_id, s);
alter table public.jornada_ded enable row level security;
drop policy if exists jornada_ded_read on public.jornada_ded;
create policy jornada_ded_read on public.jornada_ded for select to authenticated using (
  team_id = (select public.my_team()) and (user_id = (select auth.uid()) or coalesce((select public.my_role()), '') in ('admin', 'leader')));
grant select on public.jornada_ded to authenticated;
revoke insert, update, delete, truncate on public.jornada_ded from authenticated;
revoke all on public.jornada_ded from anon;
create or replace function public.ded_add(uids uuid[], s timestamptz, e timestamptz, kind text, note text default null) returns json
  language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  t uuid := public.my_team(); u uuid := auth.uid(); lead boolean := coalesce(public.my_role(), '') in ('admin', 'leader');
  x uuid; n integer := 0; nid bigint; ids bigint[] := '{}'; nt text := nullif(left(btrim(coalesce(note, '')), 200), '');
begin
  if t is null or u is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if kind is null or kind not in ('reunion', 'capacitacion', 'sistema', 'permiso', 'otro') then raise exception 'BAD: ¿qué fue?'; end if;
  if s is null or e is null or e <= s then raise exception 'BAD: el horario no cierra'; end if;
  if e - s > interval '10 hours' then raise exception 'BAD: más de 10 horas'; end if;
  if s < now() - interval '3 days' or s > now() + interval '14 hours' then raise exception 'BAD: solo de hoy'; end if;
  if uids is null or cardinality(uids) = 0 or cardinality(uids) > 80 then raise exception 'BAD: ¿a quiénes?'; end if;
  if not lead and (cardinality(uids) <> 1 or uids[1] is distinct from u or kind = 'permiso') then
    raise exception 'FORBIDDEN: solo el team leader descuenta tiempo a otros';
  end if;
  foreach x in array uids loop
    if not exists (select 1 from public.profiles p where p.id = x and p.team_id = t and p.active and not coalesce(p.bot, false) and p.role <> 'director') then continue; end if;
    insert into public.jornada_ded (team_id, user_id, s, e, kind, note, added_by) values (t, x, ded_add.s, ded_add.e, ded_add.kind, nt, u)
      on conflict (user_id, s, e) do nothing returning id into nid;
    if nid is not null then n := n + 1; ids := ids || nid; nid := null; end if;
  end loop;
  return json_build_object('ok', true, 'n', n, 'ids', ids);
end $$;
create or replace function public.ded_del(i bigint) returns json
  language plpgsql security definer set search_path = public as $$
declare r public.jornada_ded;
begin
  select * into r from public.jornada_ded where id = i;
  if r.id is null or r.team_id is distinct from public.my_team() then raise exception 'NOT_FOUND: ya no está'; end if;
  if not (coalesce(public.my_role(), '') in ('admin', 'leader') or (r.user_id = auth.uid() and r.added_by = auth.uid())) then
    raise exception 'FORBIDDEN: lo quita el team leader';
  end if;
  delete from public.jornada_ded where id = i;
  return json_build_object('ok', true);
end $$;
revoke all on function public.ded_add(uuid[], timestamptz, timestamptz, text, text), public.ded_del(bigint) from public, anon;
grant execute on function public.ded_add(uuid[], timestamptz, timestamptz, text, text), public.ded_del(bigint) to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'jornada_ded') then
    alter publication supabase_realtime add table public.jornada_ded;
  end if;
end $$;
