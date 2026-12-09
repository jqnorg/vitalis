
-- (migración entera de leads exactos, 9/12/2026: además de lo nuevo, dos funciones que cambian)
-- crm_seen: ya no toca gone_at (lo maneja solo roster_fin)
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
  hl := extract(hour from now() at time zone 'America/Montevideo')::integer;
  if hl between 10 and 18 and (select role from public.profiles where id = auth.uid()) in ('leader', 'admin') then
    update public.crm_clients set left_new_at = last_seen where team_id = t and status_group = 'new' and left_new_at is null and ftd_at is null and last_seen < now() - interval '1 hour';
  end if;
  return json_build_object('ok', true, 'new', n_new, 'changed', n_chg, 'bad', n_bad, 'ajenos', n_aj, 'fresh', to_json(fresh));
end $$;
-- station_beat: la estación tiene una tercera vista, leads
create or replace function public.station_beat(p jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); r jsonb; v text; want text[]; prob text; off int; tot int; bad int; k text; c text; got text[] := '{}'; nv int := 0;
  ts_ok timestamptz; ts_try timestamptz;
begin
  if t is null then raise exception 'sin mesa'; end if;
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador'; end if;
  for r in select x from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x limit 10 loop
    v := r->>'vista';
    if v is null or v not in ('news', 'trx', 'leads') or v = any(got) then continue; end if;
    got := got || v;
    want := case v when 'news' then array['new'] end;
    prob := case when r->>'problem' in ('login', 'sin-tabla', 'cerrada') or (v = 'leads' and r->>'problem' in ('paginado', 'orden', 'columnas', 'filtro', 'tope', 'sin-lectura')) then r->>'problem' else '' end;
    ts_ok := case when r->>'ok' ~ '^\d{4}-\d\d-\d\dT[0-9:.]+Z$' then least((r->>'ok')::timestamptz, now()) end;
    ts_try := case when r->>'try' ~ '^\d{4}-\d\d-\d\dT[0-9:.]+Z$' then least((r->>'try')::timestamptz, now()) end;
    off := null;
    if want is not null and jsonb_typeof(r->'statuses') = 'object' then
      tot := 0; bad := 0;
      for k, c in select key, value from jsonb_each_text(r->'statuses') limit 80 loop
        if c !~ '^\d{1,6}$' then continue; end if;
        tot := tot + c::int;
        if not (public.crm_group(k, t) = any(want)) then bad := bad + c::int; end if;
      end loop;
      if tot > 0 then off := round(100.0 * bad / tot); end if;
      if prob = '' and tot >= 5 and off > 30 then prob := 'filtro'; end if;
    end if;
    insert into public.station_state (team_id, vista, last_ok, last_try, n, total, off_pct, problem, by_user, updated_at)
      values (t, v, ts_ok, ts_try, case when r->>'n' ~ '^\d{1,6}$' then (r->>'n')::int else 0 end,
        case when r->>'total' ~ '^\d{1,7}$' then (r->>'total')::int end, off, prob, auth.uid(), now())
      on conflict (team_id, vista) do update set last_ok = coalesce(excluded.last_ok, station_state.last_ok), last_try = coalesce(excluded.last_try, station_state.last_try),
        n = excluded.n, total = excluded.total, off_pct = excluded.off_pct, problem = excluded.problem, by_user = excluded.by_user, updated_at = now();
    nv := nv + 1;
  end loop;
  delete from public.station_state where team_id = t and not (vista = any(got));
  return json_build_object('ok', true, 'n', nv);
end $$;

-- ---------- leads exactos: la lista completa de leads de la mesa (el dueño, 9/12/2026: "que a partir de ahora el conteo de leads sea exacto") ----------
-- Comparó el reporte de la empresa (1 al 8/12: 925 leads) con Vitalis (954): los FTDs daban igual (27), los leads no. Vitalis solo veía a un
-- cliente mientras estaba en New/Talking: nunca se enteraba si después lo pasaban a otro agente o a otra mesa, ni de los que nadie llegó a ver.
-- La única cuenta exacta es la del CRM: una tercera pestaña de la estación ("Leads": la lista de clientes de la mesa con todos los status,
-- la más nueva arriba) que la extensión recorre página por página, solo leyendo. Llega por partes (roster_put) y se cierra con roster_fin:
--   · el agente de cada lead pasa a ser el que dice el CRM ahora (así cuenta la empresa);
--   · el lead que nadie vio en New y ya tiene otro status entra como "dejó de ser new";
--   · el que no está en la lista dos lecturas seguidas ya no es de la mesa (gone_at) y no se cuenta. Nunca uno con una venta de la mesa
--     ni uno que está en New/Talking ahora.
-- Del resto de los status no se guarda nada (solo news y FTDs): el status se usa en el momento para saber si sigue en New.
alter table public.crm_clients add column if not exists ros_at timestamptz;             -- la última vez que estuvo en la lista de leads
alter table public.crm_clients add column if not exists ros_miss smallint not null default 0; -- lecturas seguidas en las que faltó
create table if not exists public.crm_roster_in ( -- las partes de una lectura, hasta que se cierra
  team_id uuid not null references public.teams(id) on delete cascade,
  pass    text not null,
  part    integer not null,
  rows    jsonb not null,
  at      timestamptz not null default now(),
  primary key (team_id, pass, part)
);
create table if not exists public.crm_roster_state ( -- cómo le fue a la última lectura de cada mesa
  team_id    uuid primary key references public.teams(id) on delete cascade,
  at         timestamptz,        -- la última lectura buena
  full_at    timestamptz,        -- la última lectura buena del mes entero
  from_day   text,               -- desde qué día de registro cubrió la última
  since      text,               -- desde qué día de registro hay lista (el más viejo que cubrió alguna)
  max_reg    text,               -- el registro más nuevo que vio
  n          integer,            -- leads de la mesa registrados desde `since`
  total      integer,            -- el total que dice el CRM
  pages      integer,
  problem    text not null default '', -- por qué no sirvió la última: filtro · faltan · incompleto · vacio
  fails      integer not null default 0,
  info       jsonb,
  updated_at timestamptz not null default now()
);
alter table public.crm_roster_in enable row level security;
alter table public.crm_roster_state enable row level security;
revoke all on public.crm_roster_in, public.crm_roster_state from anon, authenticated;
drop policy if exists crm_roster_state_read on public.crm_roster_state;
create policy crm_roster_state_read on public.crm_roster_state for select to authenticated using (team_id = (select public.my_team()));
grant select on public.crm_roster_state to authenticated;
alter table public.station_state drop constraint if exists station_state_vista_check;
alter table public.station_state add constraint station_state_vista_check check (vista in ('news', 'trx', 'leads'));

-- una parte de la lectura (hasta 500 filas: id, country, reg, agent, status, camp, aff, desk)
create or replace function public.roster_put(p_pass text, p_part integer, p_rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team();
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if coalesce(public.my_role(), '') not in ('leader', 'admin') then raise exception 'Solo el team leader o el administrador'; end if;
  if p_pass is null or p_pass !~ '^[A-Za-z0-9_-]{6,40}$' or p_part is null or p_part < 0 or p_part > 80 then raise exception 'BAD: lectura mal armada'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'BAD: de a 500'; end if;
  delete from public.crm_roster_in where team_id = t and at < now() - interval '3 hours'; -- lecturas que nunca se cerraron
  insert into public.crm_roster_in (team_id, pass, part, rows) values (t, p_pass, p_part, p_rows)
    on conflict (team_id, pass, part) do update set rows = excluded.rows, at = now();
  return json_build_object('ok', true);
end $$;

-- cerrar la lectura: p_info = {parts, from: 'AAAA-MM-DD' (desde qué día de registro es completa), full, total, pages, brand}
create or replace function public.roster_fin(p_pass text, p_info jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team(); br text; d_from text; parts integer; got integer; n integer; n_for integer; cov integer; n_miss integer;
  n_new integer := 0; n_chg integer := 0; n_gone integer := 0; mesa text[]; why text := ''; is_full boolean; today text;
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if coalesce(public.my_role(), '') not in ('leader', 'admin') then raise exception 'Solo el team leader o el administrador'; end if;
  if p_pass is null or p_pass !~ '^[A-Za-z0-9_-]{6,40}$' or p_info is null or jsonb_typeof(p_info) <> 'object' then raise exception 'BAD: lectura mal armada'; end if;
  d_from := p_info->>'from'; today := to_char((now() at time zone 'America/Montevideo') + interval '1 day', 'YYYY-MM-DD');
  if d_from is null or d_from !~ '^\d{4}-\d{2}-\d{2}$' or d_from > today or d_from < to_char(now() - interval '100 days', 'YYYY-MM-DD') then raise exception 'BAD: desde cuándo'; end if;
  parts := case when p_info->>'parts' ~ '^\d{1,2}$' then (p_info->>'parts')::integer else -1 end;
  br := coalesce(public._clip(p_info->>'brand', 40), 'Novara Markets');
  is_full := coalesce(p_info->>'full', '') in ('1', 'true');
  if p_info->>'at' ~ '^\d{4}-\d\d-\d\dT[0-9:.]+Z$' and (p_info->>'at')::timestamptz < now() - interval '30 minutes' then -- una lectura de hace rato (Vitalis estuvo cerrado): ya no dice cómo está el CRM
    delete from public.crm_roster_in where team_id = t and pass = p_pass;
    return json_build_object('ok', false, 'why', 'viejo');
  end if;
  select count(*) into got from public.crm_roster_in where team_id = t and pass = p_pass;
  if got = 0 and exists (select 1 from public.crm_roster_state where team_id = t and info->>'pass' = p_pass) then return json_build_object('ok', true, 'dup', true); end if; -- ya se cerró (llegó dos veces)
  p_info := p_info || jsonb_build_object('pass', p_pass);
  drop table if exists pg_temp._ros;
  create temp table _ros on commit drop as
    select distinct on (cid) cid, country, reg, agent, camp, aff, desk, isnew from (
      select public._clip(x->>'id', 60) cid, public._clip(x->>'country', 60) country, public._clip(x->>'reg', 16) reg, public._clip(x->>'agent', 80) agent,
             public._clip(x->>'camp', 120) camp, public._clip(x->>'aff', 60) aff, public._clip(x->>'desk', 80) desk,
             case when public._clip(x->>'status', 60) is not null then public.crm_group(public.crm_canon(public._clip(x->>'status', 60)), t) = 'new' end isnew
        from public.crm_roster_in i, jsonb_array_elements(i.rows) x where i.team_id = t and i.pass = p_pass) z
    where cid is not null and reg ~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' and left(reg, 10) <= today -- también los de un día antes de `from`: el borde no se da por ido
    order by cid, reg;
  delete from public.crm_roster_in where team_id = t and pass = p_pass;
  select count(*) into n from _ros;
  select coalesce(array_agg(translate(lower(x), 'áéíóúüñ', 'aeiouun')), '{}') into mesa from (
    select name from public.profiles where team_id = t and active union select crm_name from public.profiles where team_id = t and active and crm_name is not null) z(x);
  select count(*) into n_for from _ros where agent is not null and not (translate(lower(agent), 'áéíóúüñ', 'aeiouun') = any(mesa));
  -- los que ya teníamos de esos días y no están en la lista (sin contar los que están en New/Talking ahora, los recién vistos y los que tienen una venta de la mesa)
  select count(*), count(*) filter (where not exists (select 1 from _ros r where r.cid = c.client_id)) into cov, n_miss
    from public.crm_clients c where c.team_id = t and c.brand = br and c.reg >= d_from and c.gone_at is null
      and not (c.status_group = 'new' and c.left_new_at is null) and c.first_seen < now() - interval '30 minutes'
      and not exists (select 1 from public.sales s where s.team_id = t and s.client_id = c.client_id);
  if parts < 1 or got <> parts then why := 'incompleto';
  elsif n = 0 then why := 'vacio';
  elsif n_for > greatest(5, n * 0.25) then why := 'filtro'; -- la lista no está filtrada por la mesa: son clientes de todo el piso
  elsif cov >= 40 and n_miss > cov * 0.5 then why := 'faltan'; -- falta más de la mitad de lo que había: la lista perdió algo (un filtro de más). No se acepta sola: hasta que vuelva el filtro, nadie se da por ido
  end if;
  if why <> '' then
    insert into public.crm_roster_state (team_id, problem, fails, info, updated_at) values (t, why, 1, p_info, now())
      on conflict (team_id) do update set problem = excluded.problem, fails = crm_roster_state.fails + 1, info = excluded.info, updated_at = now();
    return json_build_object('ok', false, 'why', why, 'n', n, 'ajenos', n_for, 'faltan', n_miss);
  end if;
  -- 1) los que ya están: el agente es el del CRM ahora; si ya tiene otro status, dejó de ser new; vuelve si se lo había dado por ido
  update public.crm_clients c set
      crm_agent = coalesce(r.agent, c.crm_agent), country = coalesce(c.country, r.country), camp = coalesce(c.camp, r.camp), aff = coalesce(c.aff, r.aff), desk = coalesce(r.desk, c.desk),
      reg = coalesce(c.reg, r.reg),
      first_agent = case when c.first_agent is null and r.isnew is false then coalesce(r.agent, c.crm_agent) else c.first_agent end,
      left_new_at = case when c.status_group = 'new' and c.left_new_at is null and r.isnew is false and c.first_seen < now() - interval '2 minutes' then now() else c.left_new_at end,
      ros_at = now(), ros_miss = 0, gone_at = null,
      last_seen = case when c.gone_at is not null or (r.agent is not null and r.agent is distinct from c.crm_agent)
        or (c.status_group = 'new' and c.left_new_at is null and r.isnew is false and c.first_seen < now() - interval '2 minutes') then now() else c.last_seen end -- lo que cambia le llega a la mesa
    from _ros r
    where c.team_id = t and c.brand = br and c.client_id = r.cid
      and (c.ros_at is null or c.ros_miss > 0 or c.gone_at is not null
        or (r.agent is not null and r.agent is distinct from c.crm_agent)
        or (c.status_group = 'new' and c.left_new_at is null and r.isnew is false and c.first_seen < now() - interval '2 minutes'));
  get diagnostics n_chg = row_count;
  -- 2) los que nadie vio en New y ya tienen otro status: entran como "dejó de ser new" (los que siguen en New los trae la pestaña de news, con su aviso)
  insert into public.crm_clients (team_id, brand, client_id, country, reg, status, status_group, crm_agent, camp, aff, desk, first_agent, first_seen_by, last_seen_by, left_new_at, ros_at)
    select t, br, r.cid, r.country, r.reg, 'New', 'new', r.agent, r.camp, r.aff, r.desk, r.agent, auth.uid(), auth.uid(), now() - interval '1 second', now()
      from _ros r where r.isnew is false and not exists (select 1 from public.crm_clients c where c.team_id = t and c.brand = br and c.client_id = r.cid)
    on conflict do nothing;
  get diagnostics n_new = row_count;
  -- 3) los que faltan en la lista: a la segunda lectura seguida ya no son de la mesa
  update public.crm_clients c set ros_miss = c.ros_miss + 1,
      gone_at = case when c.ros_miss >= 1 then now() end, last_seen = case when c.ros_miss >= 1 then now() else c.last_seen end
    where c.team_id = t and c.brand = br and c.reg >= d_from and c.gone_at is null
      and not (c.status_group = 'new' and c.left_new_at is null) and c.first_seen < now() - interval '30 minutes'
      and not exists (select 1 from public.sales s where s.team_id = t and s.client_id = c.client_id)
      and not exists (select 1 from _ros r where r.cid = c.client_id);
  select count(*) into n_gone from public.crm_clients c where c.team_id = t and c.brand = br and c.reg >= d_from and c.gone_at > now() - interval '5 seconds';
  -- el que se había dado por ido y después tuvo una venta de la mesa (la venta entró tarde): vuelve a contar
  update public.crm_clients c set gone_at = null, ros_miss = 0, last_seen = now()
    where c.team_id = t and c.gone_at is not null and exists (select 1 from public.sales s where s.team_id = t and s.client_id = c.client_id);
  insert into public.crm_roster_state (team_id, at, full_at, from_day, since, max_reg, total, pages, problem, fails, info, updated_at)
    values (t, now(), case when is_full then now() end, d_from, d_from, (select max(reg) from _ros),
      case when p_info->>'total' ~ '^\d{1,7}$' then (p_info->>'total')::integer end, case when p_info->>'pages' ~ '^\d{1,4}$' then (p_info->>'pages')::integer end, '', 0, p_info, now())
    on conflict (team_id) do update set at = now(), full_at = coalesce(excluded.full_at, crm_roster_state.full_at), from_day = excluded.from_day,
      since = least(coalesce(crm_roster_state.since, excluded.since), excluded.since), max_reg = greatest(coalesce(crm_roster_state.max_reg, ''), excluded.max_reg),
      total = excluded.total, pages = excluded.pages, problem = '', fails = 0, info = excluded.info, updated_at = now();
  update public.crm_roster_state s set n = (select count(*) from public.crm_clients c where c.team_id = t and c.brand = br and c.reg >= s.since and c.gone_at is null) where s.team_id = t;
  return json_build_object('ok', true, 'n', n, 'new', n_new, 'changed', n_chg, 'gone', n_gone, 'ajenos', n_for);
end $$;
revoke all on function public.roster_put(text, integer, jsonb), public.roster_fin(text, jsonb) from public, anon;
grant execute on function public.roster_put(text, integer, jsonb), public.roster_fin(text, jsonb) to authenticated;
