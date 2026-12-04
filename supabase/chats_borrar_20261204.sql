-- Borrar grupos (el admin, para todos) y privados (cada uno para sí). Lo mismo que está en vitalis.sql; re-ejecutable, no borra datos.
-- ---------- borrar grupos y chats (el dueño, 4/12/2026: "que se puedan eliminar grupos y chats. los grupos que el admin los borre para todos,
-- los chats se borran solo para el que lo borra") ----------
-- Un grupo lo borra el admin para todos (chat_delete: se va con sus mensajes, fotos, audios, encuestas y tarjetas; a los demás les desaparece
-- en vivo). Un privado se borra solo para quien lo borra (chat_clear: chat_members.cleared_at = ahora): deja de verlo y lo de antes no se le
-- muestra más; si el otro escribe, le vuelve a aparecer con lo nuevo, como en WhatsApp. "Toda la mesa" no se borra.
alter table public.chat_members add column if not exists cleared_at timestamptz;
create or replace function public.chat_delete(cid uuid) returns json
  language plpgsql security definer set search_path = public as $$
declare c record;
begin
  if coalesce(public.my_role(), '') <> 'admin' then raise exception 'FORBIDDEN: los grupos los borra el admin'; end if;
  select * into c from public.chats where id = cid and team_id = public.my_team();
  if c.id is null then raise exception 'NOT_FOUND: ese grupo ya no está'; end if;
  if c.kind <> 'group' then raise exception 'CHAT: solo se borran grupos (los privados, cada uno para sí)'; end if;
  delete from public.chats where id = cid;
  return json_build_object('ok', true);
end $$;
create or replace function public.chat_clear(cid uuid) returns json
  language plpgsql security definer set search_path = public as $$
declare c record; t timestamptz := now();
begin
  select * into c from public.chats where id = cid and team_id = public.my_team();
  if c.id is null or c.kind <> 'dm' then raise exception 'CHAT: solo se borran los privados'; end if;
  update public.chat_members set cleared_at = t where chat_id = cid and user_id = auth.uid();
  if not found then raise exception 'CHAT: no estás en ese chat'; end if;
  return json_build_object('ok', true, 'at', t);
end $$;
revoke all on function public.chat_delete(uuid), public.chat_clear(uuid) from public, anon;
grant execute on function public.chat_delete(uuid), public.chat_clear(uuid) to authenticated;
