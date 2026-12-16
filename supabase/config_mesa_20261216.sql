-- 16/12/2026: lo configurable de cada mesa (teams.conf y trial_desks.conf, una clave por cosa). Lo primero: new_min, a cuántos minutos
-- un New sin gestionar le avisa al team leader (5 si no está). trial_board la devuelve a la extensión de prueba.
-- Re-ejecutable, no borra datos. Lo mismo está en vitalis.sql.
alter table public.teams add column if not exists conf jsonb not null default '{}'::jsonb;
alter table public.trial_desks add column if not exists conf jsonb not null default '{}'::jsonb;
-- Toty: el aviso del New sin gestionar a los 2 min (el dueño, 16/12/2026), en su mesa de Vitalis y en la de prueba
update public.teams set conf = conf || '{"new_min":2}'::jsonb where slug = 'toty' and conf->'new_min' is null;
update public.trial_desks set conf = conf || '{"new_min":2}'::jsonb where code = 'U2JNJB' and conf->'new_min' is null;

create or replace function public.trial_board(code text) returns json
  language plpgsql stable security definer set search_path = public as $$
declare d text := public._trial_desk(code); te text := public._trial_now_mvd(); out json;
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  select json_build_object('ok', true, 'desk', (select k.name from public.trial_desks k where k.code = d), 'day', te,
    'hours', (select json_build_object('from', k.hours_from, 'to', k.hours_to) from public.trial_desks k where k.code = d),
    'conf', (select jsonb_build_object('new_min', k.conf->'new_min') from public.trial_desks k where k.code = d), -- solo lo que usa la extensión (con el código lo ve cualquiera)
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
