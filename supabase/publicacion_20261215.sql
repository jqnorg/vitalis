-- publicación 15/12/2026: orden de líneas (PR 10), calls_add con lock (PR 15), trial_seen con lock y trial_ftds (PR 16). Re-ejecutable.
create or replace function public.calls_add(rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team(); u uuid := auth.uid();
  r jsonb; cid text; br text; ln text; ts timestamptz; n integer := 0; d integer; rs text; old record; k integer := 0;
begin
  if t is null or u is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if rows is null or jsonb_typeof(rows) <> 'array' then raise exception 'BAD: se esperaba una lista'; end if;
  if jsonb_array_length(rows) > 500 then raise exception 'TOO_MANY: de a 500'; end if;
  -- de a un lote por agente: dos guardados a la vez del mismo toque (dos pestañas o un reintento) no se saltan el chequeo de ±30 s (15/12/2026: 180 copias de una agente el 14/12)
  perform pg_advisory_xact_lock(hashtextextended('calls_add|' || u::text, 0));
  for r in select * from jsonb_array_elements(rows) loop
    cid := public._clip(r->>'id', 60); ln := lower(coalesce(r->>'line', ''));
    if cid is null or ln not in ('omega', 'gizat', 'voiso') then continue; end if;
    br := coalesce(public._clip(r->>'brand', 40), 'Novara Markets');
    begin ts := (r->>'at')::timestamptz; exception when others then ts := null; end;
    d := case when r->>'dur' ~ '^\d{1,5}$' then (r->>'dur')::int end; rs := public._clip(r->>'res', 40);
    if d is not null then -- lo que dice el CRM de una llamada: va al toque más cercano o entra solo
      if ts is null or ts > now() + interval '1 minute' or ts < now() - interval '7 days' then continue; end if;
      select * into old from public.calls c where c.team_id = t and c.user_id = u and c.client_id = cid and c.line = ln and c.at between ts - interval '3 minutes' and ts + interval '3 minutes' order by abs(extract(epoch from c.at - ts)) limit 1;
      if old.id is not null then
        if old.dur is distinct from d or old.res is distinct from rs then update public.calls set dur = d, res = rs where id = old.id; k := k + 1; end if;
      else insert into public.calls (team_id, user_id, brand, client_id, line, at, dur, res) values (t, u, br, cid, ln, ts, d, rs); n := n + 1; end if;
      continue;
    end if;
    if ts is null or ts > now() + interval '1 minute' or ts < now() - interval '2 days' then ts := now(); end if;
    if exists (select 1 from public.calls c where c.team_id = t and c.user_id = u and c.client_id = cid and c.line = ln and c.at between ts - interval '30 seconds' and ts + interval '30 seconds') then continue; end if;
    insert into public.calls (team_id, user_id, brand, client_id, line, at) values (t, u, br, cid, ln, ts);
    n := n + 1;
  end loop;
  return json_build_object('ok', true, 'added', n, 'updated', k);
end $$;

alter table public.teams add column if not exists call_order text[] not null default array['omega', 'omega', 'voiso', 'gizat'];
create or replace function public.set_call_order(o text[]) returns json
  language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') <> 'admin' then raise exception 'Solo el administrador'; end if;
  if o is null or cardinality(o) < 1 or cardinality(o) > 8 then raise exception 'ORDEN: de 1 a 8 llamadas'; end if;
  if exists (select 1 from unnest(o) x where x is null or x not in ('omega', 'gizat', 'voiso')) then raise exception 'ORDEN: solo omega, gizat o voiso'; end if;
  update public.teams set call_order = o where id = public.my_team();
  return json_build_object('ok', true, 'order', o);
end $$;
revoke all on function public.set_call_order(text[]) from public, anon;
grant execute on function public.set_call_order(text[]) to authenticated;

create or replace function public.trial_seen(code text, nm text, rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare d text := public._trial_desk(code); n text := public._clip(nm, 80); r jsonb; cid text; br text; st text; k text; rg text; ag text; cur record;
  n_new int := 0; n_chg int := 0; fresh jsonb := '[]'::jsonb; ln text; at_ timestamptz; fa text;
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then raise exception 'BAD: de a 500'; end if;
  update public.trial_people set last_seen = now() where desk = d and name = n;
  for r in select * from jsonb_array_elements(rows) loop
    cid := public._clip(r->>'id', 60); if cid is null then continue; end if;
    br := coalesce(public._clip(r->>'brand', 40), 'Novara Markets');
    ln := r->>'ln';
    if ln in ('omega', 'gizat', 'voiso') then -- una llamada
      at_ := case when r->>'at' ~ '^\d{4}-\d\d-\d\dT' then least((r->>'at')::timestamptz, now() + interval '1 minute') else now() end;
      -- de a uno por agente, lead y línea: si el mismo toque llega dos veces a la vez (un reintento), el segundo ya ve al primero y no se guarda (15/12/2026)
      perform pg_advisory_xact_lock(hashtext('trial_call|' || d || '|' || n || '|' || cid || '|' || ln));
      if not exists (select 1 from public.trial_calls c where c.desk = d and c.agent = n and c.client_id = cid and c.line = ln and abs(extract(epoch from c.at - at_)) < 30) then
        insert into public.trial_calls (desk, agent, brand, client_id, line, at) values (d, n, br, cid, ln, at_);
        update public.trial_news set first_call_at = least(coalesce(first_call_at, at_), at_), first_call_by = coalesce(first_call_by, n) where desk = d and brand = br and client_id = cid;
      end if;
      continue;
    end if;
    if coalesce(r->>'gone', '') in ('1', 'true') then
      update public.trial_news set left_new_at = now() where desk = d and brand = br and client_id = cid and left_new_at is null;
      if found then n_chg := n_chg + 1; end if;
      continue;
    end if;
    st := public.crm_canon(public._clip(r->>'status', 60));
    if public.crm_not_sales(st) then st := null; end if;
    k := public.crm_key(st);
    fa := public._clip(r->>'ftd', 16);
    rg := public._clip(r->>'reg', 16);
    if rg is not null and rg !~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' then rg := null; end if;
    ag := public._clip(r->>'agent', 80);
    select * into cur from public.trial_news where desk = d and brand = br and client_id = cid for update;
    if st is not null and not (k like 'new%' or k = 'talking') or fa is not null then -- otro status o depositó: dejó de ser new
      if found and cur.left_new_at is null then
        update public.trial_news set left_new_at = now(), last_seen = now(), agent = coalesce(ag, agent), status = case when fa is not null then 'FTD' else status end,
          first_call_at = coalesce(first_call_at, now()), first_call_by = coalesce(first_call_by, ag, agent) where desk = d and brand = br and client_id = cid;
        n_chg := n_chg + 1;
      end if;
      continue;
    end if;
    if st is null then continue; end if;
    if not found then
      insert into public.trial_news (desk, brand, client_id, name, country, reg, agent, camp, aff, status, first_seen_by, first_call_at, first_call_by)
        values (d, br, cid, public._clip(r->>'name', 120), public._clip(r->>'country', 60), rg, ag, public._clip(r->>'camp', 120), public._clip(r->>'aff', 60), st, n,
                case when k = 'talking' then now() end, case when k = 'talking' then coalesce(ag, n) end)
        on conflict do nothing;
      n_new := n_new + 1;
      if k like 'new%' and ag is not null and lower(ag) = lower(n) then fresh := fresh || jsonb_build_object('id', cid, 'name', public._clip(r->>'name', 120), 'country', public._clip(r->>'country', 60), 'reg', rg); end if;
    else
      if cur.left_new_at is not null then -- new una sola vez: la fila se toma, el status no
        update public.trial_news set last_seen = now(), agent = coalesce(ag, agent), name = coalesce(public._clip(r->>'name', 120), name) where desk = d and brand = br and client_id = cid;
        continue;
      end if;
      update public.trial_news set name = coalesce(public._clip(r->>'name', 120), name), country = coalesce(public._clip(r->>'country', 60), country), reg = coalesce(rg, reg),
        agent = coalesce(ag, agent), camp = coalesce(public._clip(r->>'camp', 120), camp), aff = coalesce(public._clip(r->>'aff', 60), aff), status = st, last_seen = now(),
        first_call_at = case when k = 'talking' then coalesce(first_call_at, now()) else first_call_at end,
        first_call_by = case when k = 'talking' then coalesce(first_call_by, ag, agent) else first_call_by end
        where desk = d and brand = br and client_id = cid;
      if st is distinct from cur.status then n_chg := n_chg + 1; end if;
    end if;
  end loop;
  return json_build_object('ok', true, 'new', n_new, 'changed', n_chg, 'fresh', fresh);
end $$;

create table if not exists public.trial_ftds (
  desk       text not null references public.trial_desks(code) on delete cascade,
  brand      text not null default 'Novara Markets',
  client_id  text not null,
  tx         text not null default '',
  day        date not null,
  tm         text,
  amount     numeric,
  country    text,
  aff        text,
  camp       text,
  reg        text,
  agent      text,
  seen_by    text,
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  primary key (desk, brand, client_id, tx)
);
alter table public.trial_ftds enable row level security;
create or replace function public.trial_ftds(code text, nm text, rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare d text := public._trial_desk(code); r jsonb; cid text; br text; n_new int := 0; rg text; dy date;
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  if not exists (select 1 from public.trial_people p where p.desk = d and p.name = public._clip(nm, 80) and p.role = 'tl') then return json_build_object('ok', false, 'err', 'Solo el team leader de prueba'); end if;
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then raise exception 'BAD: de a 500'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    cid := public._clip(r->>'id', 60); if cid is null then continue; end if;
    if coalesce(r->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then continue; end if;
    dy := (r->>'date')::date; if dy > current_date + 1 or dy < current_date - 400 then continue; end if;
    br := coalesce(public._clip(r->>'brand', 40), 'Novara Markets');
    rg := public._clip(r->>'reg', 16); if rg is not null and rg !~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' then rg := null; end if;
    insert into public.trial_ftds as f (desk, brand, client_id, tx, day, tm, amount, country, aff, camp, reg, agent, seen_by)
      values (d, br, cid, coalesce(public._clip(r->>'tx', 80), ''), dy, public._clip(r->>'time', 8),
              case when r->>'amount' ~ '^-?\d+(\.\d+)?$' then (r->>'amount')::numeric end,
              public._clip(r->>'country', 60), public._clip(r->>'aff', 60), public._clip(r->>'camp', 120), rg, public._clip(r->>'agent', 80), public._clip(nm, 80))
      on conflict (desk, brand, client_id, tx) do update set last_seen = now(), agent = coalesce(excluded.agent, f.agent), amount = coalesce(excluded.amount, f.amount);
    if (select f.first_seen = f.last_seen from public.trial_ftds f where f.desk = d and f.brand = br and f.client_id = cid and f.tx = coalesce(public._clip(r->>'tx', 80), '')) then n_new := n_new + 1; end if;
    update public.trial_news set left_new_at = coalesce(left_new_at, now()), status = 'FTD', first_call_at = coalesce(first_call_at, now()), first_call_by = coalesce(first_call_by, agent)
      where desk = d and brand = br and client_id = cid and (left_new_at is null or status is distinct from 'FTD');
  end loop;
  return json_build_object('ok', true, 'new', n_new);
end $$;
revoke all on function public.trial_ftds(text, text, jsonb) from public;
grant execute on function public.trial_ftds(text, text, jsonb) to anon, authenticated;
