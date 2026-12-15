-- 15/12/2026: el horario de cada mesa (Toty trabaja hasta las 00:00) y el team leader de una mesa nueva ya no queda como administrador.
-- Re-ejecutable, no borra datos. Lo mismo está en vitalis.sql.
-- el horario de cada mesa (15/12/2026: Toty trabaja hasta las 00:00): en minutos desde las 0:00, lunes a viernes. La extensión no toca el CRM
-- fuera de él; la mesa de siempre, 9:00–17:30.
alter table public.teams add column if not exists hours_from smallint not null default 540;
alter table public.teams add column if not exists hours_to smallint not null default 1050;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'teams_hours_ok') then
    alter table public.teams add constraint teams_hours_ok check (hours_from >= 0 and hours_to <= 1440 and hours_from < hours_to);
  end if;
end $$;

create or replace function public.set_pin(new_pin text, old_pin text default null) returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare
  p record;
  s record;
begin
  select * into p from public.profiles where id = auth.uid() and active;
  if p.id is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if coalesce(new_pin, '') !~ '^[0-9]{4}$' then raise exception 'PIN_FORMAT: el PIN son 4 números'; end if;
  if new_pin = '0000' then raise exception 'PIN_FORMAT: elegí otro, 0000 es el de la primera vez'; end if;
  select * into s from public.pins where user_id = p.id;
  if s.user_id is null then raise exception 'NO_PIN: tu usuario no entra con PIN'; end if;
  if p.pin_set and (old_pin is null or s.pin_hash <> crypt(old_pin, s.pin_hash)) then
    raise exception 'PIN_OLD: el PIN actual no es ese';
  end if;
  update public.pins set pin_hash = crypt(new_pin, gen_salt('bf')), fails = 0, locked_until = null where user_id = p.id;
  update public.profiles set pin_set = true where id = p.id;
  if p.role = 'agent' and not exists (select 1 from public.profiles where team_id = p.team_id and role = 'admin' and active and login is not null)
     and not exists (select 1 from public.profiles where global and role = 'admin' and active) then
    update public.profiles set role = 'admin' where id = p.id;
  end if;
  return json_build_object('ok', true, 'role', (select role from public.profiles where id = p.id));
end $$;

create or replace function public.crm_seen(rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team();
  r jsonb; cid text; br text; st text; g text; rg text; lc text; nt text; fa text; ag text; hit boolean; ajeno boolean; cur record;
  n_new integer := 0; n_chg integer := 0; n_bad integer := 0; n_aj integer := 0; fresh text[] := '{}';
  mesa text[]; hl integer;
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  -- la mesa en el CRM: los nombres (y `crm_name`) de los activos; un new de otro agente es de otra mesa (27/11/2026: las pestañas del team leader
  -- listan los news de todo el piso y Vitalis se llenaba de clientes ajenos "sin agente" y "sin gestionar")
  -- sin acentos ni mayúsculas: en el CRM figura "Sofia Ar" y el perfil es "Sofía Ar" (27/11/2026: sus news quedaban afuera como ajenos)
  select coalesce(array_agg(translate(lower(x), 'áéíóúüñ', 'aeiouun')), '{}') into mesa from (
    select name from public.profiles where team_id = t and active union select crm_name from public.profiles where team_id = t and active and crm_name is not null) z(x);
  if rows is null or jsonb_typeof(rows) <> 'array' then raise exception 'BAD: se esperaba una lista'; end if;
  if jsonb_array_length(rows) > 500 then raise exception 'TOO_MANY: de a 500'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    cid := public._clip(r->>'id', 60);
    if cid is null then continue; end if;
    br := coalesce(public._clip(r->>'brand', 40), 'Novara Markets');
    if coalesce(r->>'gone', '') in ('1', 'true') then -- desapareció de la lista de news: dejó de ser new
      update public.crm_clients set left_new_at = now()
        where team_id = t and brand = br and client_id = cid and status_group = 'new' and left_new_at is null;
      if found then n_chg := n_chg + 1; end if;
      continue;
    end if;
    st := public.crm_canon(public._clip(r->>'status', 60));
    if public.crm_not_sales(st) then st := null; end if; -- la columna "Status" de registro o de una transacción: no es su status
    rg := public._clip(r->>'reg', 16);
    if rg is not null and (rg !~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' or left(rg, 10) > to_char((now() at time zone 'America/Montevideo') + interval '1 day', 'YYYY-MM-DD')) then rg := null; end if;
    lc := public._clip(r->>'call', 16);
    if lc is not null and (lc !~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$' or left(lc, 10) > to_char((now() at time zone 'America/Montevideo') + interval '1 day', 'YYYY-MM-DD')) then lc := null; end if;
    nt := public._clip(r->>'note', 200);
    fa := public._clip(r->>'ftd', 16);
    if fa is not null and (fa !~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' or left(fa, 10) > to_char((now() at time zone 'America/Montevideo') + interval '1 day', 'YYYY-MM-DD')) then fa := null; end if;
    ag := public._clip(r->>'agent', 80);
    g := public.crm_group(st, t);
    if fa is not null and st is null then st := 'FTD'; g := 'ftd'; end if; -- la lista de depósitos: el cliente ya depositó
    ajeno := ag is not null and ag <> '' and not (translate(lower(ag), 'áéíóúüñ', 'aeiouun') = any(mesa));
    select * into cur from public.crm_clients where team_id = t and brand = br and client_id = cid for update;
    if ajeno and g = 'new' then -- un new de un agente de otra mesa
      if not found then n_aj := n_aj + 1; continue; end if; -- no entra
      if cur.status_group = 'new' and cur.left_new_at is null then -- era de la mesa y lo rotaron afuera: dejó de ser new para nosotros
        update public.crm_clients set left_new_at = now(), last_seen = now(), last_seen_by = auth.uid(), crm_agent = ag where team_id = t and brand = br and client_id = cid;
        insert into public.crm_agent_log (team_id, brand, client_id, old_agent, new_agent, status, seen_by) values (t, br, cid, cur.crm_agent, ag, coalesce(st, cur.status), auth.uid());
        n_chg := n_chg + 1; continue;
      end if;
    end if;
    if st is not null and g not in ('new', 'ftd') then -- otro status: no se guarda; solo dice que ya no es new
      if found and cur.status_group = 'new' and cur.left_new_at is null then
        update public.crm_clients set left_new_at = now(), last_seen = now(), last_seen_by = auth.uid(), crm_agent = coalesce(ag, crm_agent), last_call = coalesce(lc, last_call),
          first_agent = coalesce(first_agent, ag, crm_agent), first_call_at = coalesce(first_call_at, case when coalesce(ag, crm_agent) is not null then now() end) -- ya lo llamaron: la conversión es de ese
          where team_id = t and brand = br and client_id = cid;
        n_chg := n_chg + 1;
      end if;
      continue;
    end if;
    if not found and st is null then continue; end if; -- sin status de venta y sin registro previo: nada que anotar
    -- "los new solo son new una vez": el que ya dejó New (otro status visto, o salió de la lista de news) no vuelve a New ni a Talking
    if found and st is not null and g = 'new' and (cur.status_group <> 'new' or cur.left_new_at is not null) then
      if cur.status_group = 'new' or cur.status_group = 'ftd' then st := null; else n_bad := n_bad + 1; continue; end if;
    end if;
    hit := public.crm_key(st) = 'talking' or lc is not null or g = 'ftd'; -- ya lo contactaron
    if not found then
      insert into public.crm_clients (team_id, brand, client_id, name, country, reg, status, status_group, crm_agent, camp, aff, last_call, note, ftd_at, desk, first_agent, first_seen_by, last_seen_by)
      values (t, br, cid, public._clip(r->>'name', 120), public._clip(r->>'country', 60), rg, st, g,
              ag, public._clip(r->>'camp', 120), public._clip(r->>'aff', 60), lc, nt, fa, public._clip(r->>'desk', 80), case when hit then ag end, auth.uid(), auth.uid())
      on conflict do nothing;
      insert into public.crm_status_log (team_id, brand, client_id, old_status, new_status, new_group, seen_by) values (t, br, cid, null, st, g, auth.uid());
      n_new := n_new + 1;
      if g = 'new' then fresh := fresh || cid; end if;
    else
      update public.crm_clients set
        name = coalesce(public._clip(r->>'name', 120), name),
        country = coalesce(public._clip(r->>'country', 60), country),
        reg = coalesce(rg, reg),
        crm_agent = coalesce(ag, crm_agent),
        camp = coalesce(public._clip(r->>'camp', 120), camp),
        aff = coalesce(public._clip(r->>'aff', 60), aff),
        last_call = coalesce(lc, last_call),
        note = coalesce(nt, note),
        ftd_at = coalesce(fa, ftd_at),
        desk = coalesce(public._clip(r->>'desk', 80), desk),
        first_agent = case when first_agent is null and hit then coalesce(ag, cur.crm_agent) else first_agent end,
        first_call_at = case when first_agent is null and hit and coalesce(ag, cur.crm_agent) is not null then now() else first_call_at end,
        status = coalesce(st, status),
        status_group = case when st is null then status_group else g end,
        status_since = case when st is not null and st is distinct from cur.status then now() else status_since end,
        last_seen = now(), last_seen_by = auth.uid()
      where team_id = t and brand = br and client_id = cid;
      if ag is not null and cur.crm_agent is not null and lower(ag) <> lower(cur.crm_agent) then -- lo rotaron
        insert into public.crm_agent_log (team_id, brand, client_id, old_agent, new_agent, status, seen_by) values (t, br, cid, cur.crm_agent, ag, coalesce(st, cur.status), auth.uid());
      end if;
      if st is not null and st is distinct from cur.status then
        insert into public.crm_status_log (team_id, brand, client_id, old_status, new_status, new_group, seen_by) values (t, br, cid, cur.status, st, g, auth.uid());
        n_chg := n_chg + 1;
      end if;
    end if;
  end loop;
  -- los que nadie vio en 1 h en horario (la pestaña que los tenía se cerró sin mandar `gone`) ya no están en la lista de news: dejaron de ser new
  hl := extract(hour from now() at time zone 'America/Montevideo')::integer * 60 + extract(minute from now() at time zone 'America/Montevideo')::integer;
  if hl >= (select hours_from from public.teams where id = t) + 60 and hl < (select hours_to from public.teams where id = t) + 90 and (select role from public.profiles where id = auth.uid()) in ('leader', 'admin') then
    update public.crm_clients set left_new_at = last_seen where team_id = t and status_group = 'new' and left_new_at is null and ftd_at is null and last_seen < now() - interval '1 hour';
  end if;
  return json_build_object('ok', true, 'new', n_new, 'changed', n_chg, 'bad', n_bad, 'ajenos', n_aj, 'fresh', to_json(fresh));
end $$;

-- el horario de cada mesa de prueba (como teams.hours_from/to, 15/12/2026: Toty hasta las 00:00); la extensión lo recibe en trial_board
alter table public.trial_desks add column if not exists hours_from smallint not null default 540;
alter table public.trial_desks add column if not exists hours_to smallint not null default 1050;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trial_desks_hours_ok') then
    alter table public.trial_desks add constraint trial_desks_hours_ok check (hours_from >= 0 and hours_to <= 1440 and hours_from < hours_to);
  end if;
end $$;

create or replace function public.trial_board(code text) returns json
  language plpgsql stable security definer set search_path = public as $$
declare d text := public._trial_desk(code); te text := public._trial_now_mvd(); out json;
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  select json_build_object('ok', true, 'desk', (select k.name from public.trial_desks k where k.code = d), 'day', te,
    'hours', (select json_build_object('from', k.hours_from, 'to', k.hours_to) from public.trial_desks k where k.code = d),
    'news', coalesce((select json_agg(json_build_object('id', x.client_id, 'name', x.name, 'country', x.country, 'agent', x.agent, 'reg', x.reg, 'since', x.first_seen,
        'talking', public.crm_key(x.status) = 'talking', 'called', x.first_call_at is not null, 'min', round(extract(epoch from now() - coalesce(
          case when x.reg ~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$' then (x.reg || ':00')::timestamp at time zone 'America/Montevideo' end, x.first_seen)) / 60)) order by x.first_seen desc)
      from public.trial_news x where x.desk = d and x.left_new_at is null and x.last_seen > now() - interval '2 days'
        -- solo los de la gente de la mesa (los que entraron con la extensión): la lista del team leader puede traer news de todas las mesas
        -- (15/12/2026: "a Gonzalo Gu, el nuevo TL, le están llegando notificaciones de los news de todas las mesas")
        and exists (select 1 from public.trial_people p where p.desk = d and lower(btrim(p.name)) = lower(btrim(x.agent)))), '[]'::json),
    'agents', coalesce((select json_agg(json_build_object('name', a.name, 'role', a.role, 'news', a.news, 'called', a.called, 'calls', a.calls, 'med', a.med, 'p90', a.p90, 'slow', a.slow, 'last', a.last) order by a.news desc, a.name)
      from (select p.name, p.role,
          (select count(*) from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te) news,
          (select count(*) from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te and x.first_call_at is not null) called,
          (select count(*) from public.trial_calls c where c.desk = d and c.agent = p.name and c.at >= (te || ' 00:00')::timestamp at time zone 'America/Montevideo') calls,
          (select percentile_cont(0.5) within group (order by m) from (select extract(epoch from x.first_call_at - ((x.reg || ':00')::timestamp at time zone 'America/Montevideo')) / 60 m
             from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te and x.reg ~ ':' and x.first_call_at is not null) q where m between 0 and 1440) med,
          (select percentile_cont(0.9) within group (order by m) from (select extract(epoch from x.first_call_at - ((x.reg || ':00')::timestamp at time zone 'America/Montevideo')) / 60 m
             from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te and x.reg ~ ':' and x.first_call_at is not null) q where m between 0 and 1440) p90,
          (select count(*) from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te and x.reg ~ ':' and x.first_call_at is not null
             and extract(epoch from x.first_call_at - ((x.reg || ':00')::timestamp at time zone 'America/Montevideo')) / 60 > 5) slow,
          (select max(c.at) from public.trial_calls c where c.desk = d and c.agent = p.name) last
        from public.trial_people p where p.desk = d) a), '[]'::json)) into out;
  return out;
end $$;
