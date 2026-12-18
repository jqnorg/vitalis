-- ============================================================
-- Privados entre mesas (18/12/2026)
-- El dueño: "Necesito poder enviar mensage cross-mesa. Ahora quiero enviarle un mensaje a Gonzalo Gu y no puedo."
-- Un privado (kind 'dm') entre dos personas de mesas distintas lleva piso = true. Lo abre chat_dm cuando la otra persona es de otra mesa
-- activa (ni bots ni directores). Van mensajes, GIFs y datos compartidos, como en todo el piso: sin fotos, audios, encuestas, avisos ni
-- /comandos. Re-ejecutable; no borra nada. Va después de piso_20261218.sql (usa on_floor()).
-- ============================================================
alter table public.chats add column if not exists piso boolean not null default false;
create unique index if not exists chats_dm_piso on public.chats (dm_key) where piso;

-- el índice de los privados de una mesa no cuenta los que son entre mesas (esos tienen el suyo: uno solo por pareja)
do $$ begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'chats_dm_key' and indexdef like '%piso%') then
    drop index if exists public.chats_dm_key;
    create unique index chats_dm_key on public.chats (team_id, dm_key) where dm_key is not null and not piso;
  end if;
end $$;

create or replace function public.chat_dm(uid uuid) returns uuid
  language plpgsql security definer set search_path = public as $$
declare cid uuid; t uuid := public.my_team(); k text; x boolean := false;
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if uid is null or uid = auth.uid() then raise exception 'CHAT: esa persona no está en la mesa'; end if;
  if not exists (select 1 from public.profiles where id = uid and team_id = t and active) then
    -- alguien de otra mesa: las dos mesas activas, y ni bots ni directores
    if not public.on_floor() or not exists (select 1 from public.profiles p join public.teams tm on tm.id = p.team_id and tm.active
         where p.id = uid and p.active and not p.bot and p.role <> 'director' and p.team_id <> t) then
      raise exception 'CHAT: a esa persona ya no se le puede escribir';
    end if;
    x := true;
  end if;
  k := least(auth.uid()::text, uid::text) || ':' || greatest(auth.uid()::text, uid::text);
  if x then
    select c.id into cid from public.chats c where c.kind = 'dm' and c.piso and c.dm_key = k;
  else
    select c.id into cid from public.chats c where c.kind = 'dm' and not c.piso and c.team_id = t and c.dm_key = k;
    if cid is null and exists (select 1 from public.profiles p where p.id in (auth.uid(), uid) and p.global) then
      -- quien entra a varias mesas con la misma cuenta (el dueño): su privado entre mesas sigue siendo ese, esté en la mesa que esté
      select c.id into cid from public.chats c where c.kind = 'dm' and c.piso and c.dm_key = k;
    elsif cid is null then -- se escribían entre mesas y ahora son de la misma: ese privado pasa a ser el de la mesa
      begin
        update public.chats c set piso = false, team_id = t where c.kind = 'dm' and c.piso and c.dm_key = k returning c.id into cid;
      exception when unique_violation then
        select c.id into cid from public.chats c where c.kind = 'dm' and not c.piso and c.team_id = t and c.dm_key = k;
      end;
    end if;
  end if;
  if cid is null and x and (select count(*) from public.chats c where c.created_by = auth.uid() and c.piso and c.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'SLOW: abriste muchos chats nuevos, esperá un rato'; -- entre mesas el techo ya no es la mesa: el mismo freno que los grupos
  end if;
  if cid is null then
    begin
      insert into public.chats (team_id, kind, created_by, dm_key, piso) values (t, 'dm', auth.uid(), k, x) returning id into cid;
    exception when unique_violation then
      select c.id into cid from public.chats c where c.kind = 'dm' and c.dm_key = k and c.piso = x and (x or c.team_id = t);
    end;
  end if;
  if cid is null then raise exception 'CHAT: no se pudo abrir el privado, probá de nuevo'; end if;
  insert into public.chat_members (chat_id, user_id, added_by) values (cid, auth.uid(), auth.uid()), (cid, uid, auth.uid())
    on conflict do nothing;
  return cid;
end $$;
revoke all on function public.chat_dm(uuid) from public, anon;
grant execute on function public.chat_dm(uuid) to authenticated;

-- quién está en un chat: se suma el privado entre mesas (los dos, mientras su mesa esté activa)
create or replace function public.in_chat(cid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role(), '') <> 'director' and exists (select 1 from public.chats c where c.id = cid
    and ((c.kind = 'floor' and public.on_floor())
      or (c.team_id = public.my_team() and not c.piso and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid())))
      or (c.piso and c.kind = 'dm' and public.on_floor() and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid())))) $$;

create or replace function public.my_chats() returns setof uuid
  language sql stable security definer set search_path = public as $$
  select c.id from public.chats c where coalesce(public.my_role(), '') <> 'director'
    and ((c.kind = 'floor' and public.on_floor())
      or (c.team_id = public.my_team() and c.kind <> 'floor' and not c.piso and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid())))
      or (c.piso and c.kind = 'dm' and public.on_floor() and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid()))) $$;

drop policy if exists chats_read on public.chats;
create policy chats_read on public.chats for select to authenticated using (((team_id = (select public.my_team()) or kind = 'floor' or piso) and id in (select public.my_chats())) or ((select public.has_archive()) and public.chat_old_until(id) is not null));

-- entre mesas, lo mismo que en todo el piso: mensajes, GIFs y datos compartidos
create or replace function public.msg_piso_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if (new.aviso or new.body ~ '^\[(poll|aud1?|img):' or new.body ~ '^/[A-Za-z]') and exists (select 1 from public.chats c where c.id = new.chat_id and (c.kind = 'floor' or c.piso)) then
    raise exception 'PISO: entre mesas van mensajes, GIFs y datos compartidos';
  end if;
  -- un privado entre mesas es de dos personas: ahí no escribe nadie más (tampoco Vitalis por pedido de un team leader)
  if exists (select 1 from public.chats c where c.id = new.chat_id and c.piso
       and not exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = new.user_id)) then
    raise exception 'PISO: ese privado es de dos personas';
  end if;
  return new;
end $$;
revoke all on function public.msg_piso_guard() from public, anon, authenticated;

create or replace function public.piso_no_media() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.chats c where c.id = new.chat_id and (c.kind = 'floor' or c.piso)) then
    raise exception 'PISO: entre mesas van mensajes, GIFs y datos compartidos';
  end if;
  return new;
end $$;
revoke all on function public.piso_no_media() from public, anon, authenticated;

-- borrar (vaciar para mí) un privado: también el que es entre mesas
create or replace function public.chat_clear(cid uuid) returns json
  language plpgsql security definer set search_path = public as $$
declare c record; t timestamptz := now();
begin
  select * into c from public.chats where id = cid and (team_id = public.my_team() or piso);
  if c.id is null or c.kind <> 'dm' then raise exception 'CHAT: solo se borran los privados'; end if;
  update public.chat_members set cleared_at = t where chat_id = cid and user_id = auth.uid();
  if not found then raise exception 'CHAT: no estás en ese chat'; end if;
  return json_build_object('ok', true, 'at', t);
end $$;
revoke all on function public.chat_clear(uuid) from public, anon;
grant execute on function public.chat_clear(uuid) to authenticated;
