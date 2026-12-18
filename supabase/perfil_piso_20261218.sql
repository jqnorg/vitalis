-- ============================================================
-- El perfil de alguien de otra mesa (18/12/2026)
-- El dueño: "tiene que ser como una red social. cada mención a un nombre es un perfil."
-- De alguien de otra mesa se ve lo mismo que ya se ve entre mesas (piso_20261218.sql): nombre, mesa, rol y cuántos FTDs hizo,
-- por día. Nunca montos, leads, sueldo, turnos ni agenda. Solo lee; re-ejecutable.
-- ============================================================
create or replace function public.piso_perfil(uid uuid, d1 date, d2 date) returns json
  language plpgsql stable security definer set search_path = public as $$
declare p record; m1 date; out json;
begin
  if not public.on_floor() then raise exception 'FORBIDDEN: sin mesa'; end if; -- ni el director ni una mesa dada de baja
  if uid is null or d1 is null or d2 is null or d2 < d1 or d2 - d1 > 45 then raise exception 'BAD: período inválido'; end if;
  select pr.id, pr.name, pr.role, pr.team_id, t.name team into p
    from public.profiles pr join public.teams t on t.id = pr.team_id and t.active
   where pr.id = uid and not pr.bot and pr.role <> 'director';
  if not found then return null; end if; -- no existe, es un director, un bot o su mesa está de baja
  m1 := date_trunc('month', d2)::date;
  with r as ( -- los FTDs del mes de cada uno, en todo el piso (como "people" de piso_mesas)
    select s.user_id, s.team_id, count(*) n
      from public.sales s join public.teams t on t.id = s.team_id and t.active join public.profiles q on q.id = s.user_id and not q.bot
     where s.date between m1 and d2 group by s.user_id, s.team_id),
  yo as (select coalesce((select r.n from r where r.user_id = uid and r.team_id = p.team_id), 0) n),
  tm as (select r.team_id, sum(r.n) n from r group by r.team_id)
  select json_build_object('id', p.id, 'name', p.name, 'role', p.role, 'team_id', p.team_id, 'team', p.team,
    'from', d1, 'to', d2,
    'days', coalesce((select json_agg(json_build_object('d', z.date, 'n', z.n, 'late', z.late) order by z.date) from (
      select s.date, count(*) n, count(*) filter (where s.reg is not null and left(s.reg, 10) < s.date::text) late
        from public.sales s where s.user_id = uid and s.team_id = p.team_id and s.date between d1 and d2 group by s.date) z), '[]'::json),
    'total', (select count(*) from public.sales s where s.user_id = uid and s.team_id = p.team_id),
    'last', (select max(s.date) from public.sales s where s.user_id = uid and s.team_id = p.team_id),
    'mes', yo.n,
    'pos_mesa', case when yo.n > 0 then 1 + (select count(*) from r where r.team_id = p.team_id and r.n > yo.n) end,
    'de_mesa', (select count(*) from r where r.team_id = p.team_id),
    'pos_piso', case when yo.n > 0 then 1 + (select count(*) from r where r.n > yo.n) end,
    'de_piso', (select count(*) from r),
    'mesa_mes', coalesce((select tm.n from tm where tm.team_id = p.team_id), 0),
    'mesa_pos', 1 + (select count(*) from tm where tm.n > coalesce((select x.n from tm x where x.team_id = p.team_id), 0)),
    'mesas', (select count(*) from public.teams t where t.active)
  ) into out from yo;
  return out;
end $$;
revoke all on function public.piso_perfil(uuid, date, date) from public, anon;
grant execute on function public.piso_perfil(uuid, date, date) to authenticated;
