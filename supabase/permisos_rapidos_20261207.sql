-- Permisos rápidos del chat y del coaching (7/12/2026). Re-ejecutable; no borra datos; lo que cada uno ve no cambia.
-- Los permisos del chat llamaban a in_chat() y chat_old_until() fila por fila: una carga de mensajes tardaba hasta 1,6 s y cada pedido
-- de chats/chat_members ~50 ms. Ahora la lista de mis chats se arma una vez por consulta (my_chats) y el archivo de otra mesa solo se
-- mira si tengo algo ahí (has_archive).
create or replace function public.my_chats() returns setof uuid
  language sql stable security definer set search_path = public as $$
  select c.id from public.chats c where coalesce(public.my_role(), '') <> 'director' and c.team_id = public.my_team()
    and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid())) $$;
create or replace function public.has_archive() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_archive a where a.user_id = auth.uid()) $$;
revoke all on function public.my_chats(), public.has_archive() from public, anon;
grant execute on function public.my_chats(), public.has_archive() to authenticated;

drop policy if exists chats_read on public.chats;
create policy chats_read on public.chats for select to authenticated using ((team_id = (select public.my_team()) and id in (select public.my_chats())) or ((select public.has_archive()) and public.chat_old_until(id) is not null));
drop policy if exists chat_members_read on public.chat_members;
create policy chat_members_read on public.chat_members for select to authenticated using (chat_id in (select public.my_chats()) or ((select public.has_archive()) and public.chat_old_until(chat_id) is not null));
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated using ((chat_id in (select public.my_chats()) and created_at >= (select public.chat_since())) or ((select public.has_archive()) and created_at < public.chat_old_until(chat_id)));
drop policy if exists reactions_read on public.message_reactions;
create policy reactions_read on public.message_reactions for select to authenticated using (chat_id in (select public.my_chats()) or ((select public.has_archive()) and public.chat_old_until(chat_id) is not null));
drop policy if exists coaching_read on public.coaching;
create policy coaching_read on public.coaching for select to authenticated
  using (team_id = (select public.my_team()) and (user_id = (select auth.uid()) or coalesce((select public.my_role()), '') in ('leader', 'admin')));
