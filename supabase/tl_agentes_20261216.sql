-- 16/12/2026: el team leader suma agentes a su mesa (add_member, solo rol agente) y desvincula o reactiva agentes (set_agent_active).
-- Re-ejecutable, no borra datos. Lo mismo está en vitalis.sql.
create or replace function public.add_member(nm text, rl text default 'agent') returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  -- 16/12/2026: el team leader también suma gente a su mesa, solo como agente (el dueño: "que los teamleaders puedan agregar y marcar como desvinculados a los agentes de su mesa")
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador pueden sumar gente'; end if;
  if public.my_role() = 'leader' and coalesce(rl, '') <> 'agent' then raise exception 'ROLE: el team leader suma agentes'; end if;
  nm := regexp_replace(trim(coalesce(nm, '')), '\s+', ' ', 'g');
  if nm = '' or length(nm) > 40 then raise exception 'NAME: escribí un nombre (hasta 40 letras)'; end if;
  if rl not in ('agent', 'leader', 'admin', 'director') then raise exception 'ROLE: rol inválido'; end if;
  if exists (select 1 from public.profiles where team_id = public.my_team() and lower(name) = lower(nm) and active) then
    raise exception 'NAME_TAKEN: ya hay alguien con ese nombre';
  end if;
  uid := public._new_seat(public.my_team(), nm, rl);
  update public.profiles set chat_since = now() where id = uid; -- el que entra no ve el historial del chat
  if rl = 'director' then update public.profiles set global = true where id = uid; end if; -- el director figura en todas las mesas
  return json_build_object('ok', true, 'id', uid);
end $$;

-- 16/12/2026: el team leader (y el admin) desvincula o reactiva a un agente de su mesa. Solo agentes, nunca a sí mismo ni a otra mesa;
-- cambiar roles sigue siendo del admin. Desvincular = active false: no entra ni figura, sus ventas quedan en la mesa.
create or replace function public.set_agent_active(uid uuid, on_ boolean) returns json
  language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'FORBIDDEN: solo el team leader o el administrador'; end if;
  if uid = auth.uid() then raise exception 'FORBIDDEN: no podés desvincularte a vos'; end if;
  if not exists (select 1 from public.profiles where id = uid and team_id = public.my_team() and role = 'agent' and not former) then
    raise exception 'FORBIDDEN: solo agentes de tu mesa';
  end if;
  if on_ then
    -- la cuenta vieja de quien se pasó a otra mesa no se reactiva desde acá (volvería a entrar a la mesa que dejó)
    if exists (select 1 from public.chat_archive where as_user = uid) then raise exception 'FORBIDDEN: se pasó a otra mesa'; end if;
    if exists (select 1 from public.profiles o, public.profiles p where p.id = uid and o.team_id = p.team_id and o.id <> p.id and o.active and lower(o.name) = lower(p.name)) then
      raise exception 'NAME_TAKEN: ya hay alguien activo con ese nombre';
    end if;
  end if;
  update public.profiles set active = coalesce(on_, false) where id = uid;
  return json_build_object('ok', true);
end $$;
revoke all on function public.set_agent_active(uuid, boolean) from public, anon;
grant execute on function public.set_agent_active(uuid, boolean) to authenticated;
