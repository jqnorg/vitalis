-- Perfiles: lo que no se cambia desde la app (auditoría 14/12/2026, Seguridad #1 y #2). Re-ejecutable; no borra datos.
-- 1) guard_profile frenaba login, pin_set, id, former, role, team_id y active, pero no las columnas que vinieron después: un agente
--    podía ponerse global=true (y con eso cambiar de mesa con switch_team/pin_login y quedar admin en una mesa sin admin), chat_since=null
--    (ver el historial del chat que el dueño pidió ocultar), crm_name, bot o kb_editor. Ahora chat_since, crm_name y bot solo los tocan
--    las funciones (add_member, set_crm_name, vitalis_bot); kb_editor, solo el admin; global, solo el admin y únicamente al poner a alguien
--    de director (o para sacárselo a un director; al dueño no se lo toca). team_id, email y created_at tampoco se cambian desde la app. El nombre lo sigue cambiando cada uno en Ajustes (y el admin), pero no puede quedar igual al de otro
--    activo de la mesa.
-- 2) roster(slug) (lo lee cualquiera sin sesión) traía pin_set y global de toda la mesa: cualquiera sabía qué cuentas seguían con 0000.
--    Ahora trae solo id, nombre y rol (los globales siguen al final de la lista) y pin_login le devuelve global al que entra bien.
create or replace function public.guard_profile() returns trigger
  language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if new.login is distinct from old.login or new.pin_set is distinct from old.pin_set or new.id is distinct from old.id or new.former is distinct from old.former
     or new.chat_since is distinct from old.chat_since or new.crm_name is distinct from old.crm_name or new.bot is distinct from old.bot
     or new.team_id is distinct from old.team_id or new.email is distinct from old.email or new.created_at is distinct from old.created_at then
    raise exception 'Eso no se puede cambiar desde la app'; -- de mesa se cambia solo con pin_login / switch_team (globales)
  end if;
  if (new.role is distinct from old.role or new.active is distinct from old.active
      or new.global is distinct from old.global or new.kb_editor is distinct from old.kb_editor)
     and coalesce(public.my_role(), '') <> 'admin' then
    raise exception 'Solo el administrador puede cambiar roles o dar de baja';
  end if;
  if new.global is distinct from old.global or new.role is distinct from old.role then
    -- global (figura en todas las mesas y pasa de una a otra) solo va con el rol director: ni un admin se hace global, ni un director
    -- global pasa a admin quedándose global (sería admin de todas las mesas). Al dueño (global y admin, puesto por SQL) no se lo toca desde la app.
    if new.global and new.role <> 'director' then raise exception 'Solo un director figura en todas las mesas'; end if;
    if old.global and old.role = 'admin' then raise exception 'Al dueño no se lo cambia desde la app'; end if;
  end if;
  if new.name is distinct from old.name then
    new.name := regexp_replace(trim(coalesce(new.name, '')), '\s+', ' ', 'g');
    if new.name = '' or length(new.name) > 40 then raise exception 'NAME: escribí un nombre (hasta 40 letras)'; end if;
    if exists (select 1 from public.profiles where team_id = new.team_id and id <> new.id and active and lower(name) = lower(new.name)) then
      raise exception 'NAME_TAKEN: ya hay alguien con ese nombre';
    end if;
  end if;
  if new.id = auth.uid() and (new.role <> 'admin' or not new.active) and old.role = 'admin'
     and not exists (select 1 from public.profiles where team_id = old.team_id and role = 'admin' and active and id <> old.id) then
    raise exception 'Tiene que quedar al menos un administrador';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile();
revoke all on function public.guard_profile() from public, anon, authenticated;

-- la lista de nombres de una mesa, sin nada de la cuenta: id, nombre y rol (los globales al final)
create or replace function public.roster(slug text default null) returns json
  language plpgsql stable security definer set search_path = public as $$
declare t public.teams; n int;
begin
  if slug is not null and slug <> '' then select * into t from public.teams where teams.slug = roster.slug and active; end if;
  if t.id is null then
    select count(*) into n from public.teams where active;
    if n = 1 or slug is null and n = 0 then select * into t from public.teams where active order by created_at limit 1;
    else return json_build_object('teams', (select coalesce(json_agg(json_build_object('slug', x.slug, 'name', x.name) order by x.name), '[]'::json) from public.teams x where x.active)); end if;
  end if;
  if t.id is null then return json_build_object('team', '', 'people', '[]'::json); end if;
  return json_build_object('team', t.name, 'slug', t.slug, 'people', coalesce((
    select json_agg(json_build_object('id', p.id, 'name', p.name, 'role', p.role) order by p.global, p.name)
      from public.profiles p where (p.team_id = t.id or p.global) and p.active and p.login is not null and not p.bot), '[]'::json));
end $$;
grant execute on function public.roster(text) to anon, authenticated;

-- entrar por una mesa: si la persona es global y la mesa es otra, pasa a esa mesa. Al que entra bien le dice si es global (la app borra lo guardado).
create or replace function public.pin_login(uid uuid, pin text, slug text default null) returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare
  p   record;
  s   record;
  sec text;
  lk  interval;
  t   uuid;
begin
  select pr.id, pr.login, pr.pin_set, pr.global, pr.team_id into p from public.profiles pr where pr.id = uid and pr.active and pr.login is not null;
  if p.id is null then return json_build_object('ok', false, 'error', 'nouser'); end if;
  select * into s from public.pins where user_id = uid for update;
  if s.user_id is null then return json_build_object('ok', false, 'error', 'nouser'); end if;
  if s.locked_until is not null and s.locked_until > now() then
    return json_build_object('ok', false, 'error', 'locked', 'minutes', ceil(extract(epoch from s.locked_until - now()) / 60)::int);
  end if;
  if pin is null or pin !~ '^[0-9]{4}$' or s.pin_hash <> crypt(pin, s.pin_hash) then
    if s.fails + 1 >= 5 then
      lk := least(interval '24 hours', interval '15 minutes' * power(2, least(s.locks, 10)));
      update public.pins set fails = 0, locks = s.locks + 1, locked_until = now() + lk where user_id = uid;
      return json_build_object('ok', false, 'error', 'locked', 'minutes', ceil(extract(epoch from lk) / 60)::int);
    end if;
    update public.pins set fails = s.fails + 1 where user_id = uid;
    return json_build_object('ok', false, 'error', 'wrong', 'left', 4 - s.fails);
  end if;
  if slug is not null and slug <> '' then
    select id into t from public.teams where teams.slug = pin_login.slug and active;
    if t is not null and t <> p.team_id then
      if not p.global then return json_build_object('ok', false, 'error', 'nouser'); end if; -- es de otra mesa
      update public.profiles set team_id = t where id = uid;
    end if;
  end if;
  sec := encode(gen_random_bytes(24), 'hex');
  update public.pins set fails = 0, locks = 0, locked_until = null, secret = sec where user_id = uid;
  update auth.users set encrypted_password = crypt(sec, gen_salt('bf')), updated_at = now() where id = uid;
  return json_build_object('ok', true, 'email', p.login, 'password', sec, 'pin_set', p.pin_set, 'global', p.global);
end $$;
grant execute on function public.pin_login(uuid, text, text) to anon, authenticated;
