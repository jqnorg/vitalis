-- ---------- comandos de Vitalis (el dueño, 10/12/2026: "hagamos que vitalis sea un bot y que se puedan poner comandos. Por ejemplo /tests
-- y que te mande el listado de cuentas test. Que estos se puedan configurar por los administradores") ----------
-- Un comando es una palabra (/tests) y lo que Vitalis contesta. Los carga y cambia solo el administrador; los usa cualquiera en cualquier chat:
-- escribe /tests, el mensaje sale normal y Vitalis le responde ahí mismo. Lo hace un trigger: anda con cualquier versión de la app.
create table if not exists public.bot_commands (
  team_id    uuid not null references public.teams(id) on delete cascade,
  cmd        text not null check (cmd ~ '^[a-z0-9_]{2,20}$'),
  about      text check (about is null or length(about) <= 80),          -- para qué sirve (se ve en la lista)
  body       text not null check (length(btrim(body)) between 1 and 1900), -- lo que contesta Vitalis
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (team_id, cmd)
);
alter table public.bot_commands enable row level security;
revoke all on public.bot_commands from anon, authenticated;
drop policy if exists bot_commands_read on public.bot_commands;
create policy bot_commands_read on public.bot_commands for select to authenticated using (team_id = (select public.my_team()) and coalesce((select public.my_role()), '') <> 'director');
grant select on public.bot_commands to authenticated;

create or replace function public.bot_cmd_set(p_cmd text, p_about text, p_body text, p_old text default null) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); c text := lower(btrim(coalesce(p_cmd, ''), E' /\t\r\n')); o text := lower(btrim(coalesce(p_old, ''), E' /\t\r\n')); b text := btrim(coalesce(p_body, ''), E' \t\r\n');
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if coalesce(public.my_role(), '') <> 'admin' then raise exception 'Solo el administrador cambia los comandos de Vitalis'; end if;
  if c !~ '^[a-z0-9_]{2,20}$' then raise exception 'BAD: el comando es una sola palabra, de 2 a 20 letras o números, sin espacios ni acentos'; end if;
  if c = 'vitalis' then raise exception 'BAD: /vitalis ya existe (manda un mensaje por Vitalis)'; end if;
  if b = '' or length(b) > 1900 then raise exception 'BAD: escribí lo que contesta Vitalis (hasta 1900 letras)'; end if;
  if b ~ '^\[(img|card|poll|aud1?):' or b ~ '^/' then raise exception 'BAD: la respuesta es texto (no puede empezar con / ni con una imagen)'; end if;
  if o <> '' and o <> c then
    if exists (select 1 from public.bot_commands where team_id = t and cmd = c) then raise exception 'BAD: ya hay un comando /%', c; end if;
    delete from public.bot_commands where team_id = t and cmd = o;
  end if;
  if not exists (select 1 from public.bot_commands where team_id = t and cmd = c) and (select count(*) from public.bot_commands where team_id = t) >= 40 then
    raise exception 'BAD: hasta 40 comandos';
  end if;
  insert into public.bot_commands (team_id, cmd, about, body, updated_by) values (t, c, nullif(left(btrim(coalesce(p_about, '')), 80), ''), b, auth.uid())
    on conflict (team_id, cmd) do update set about = excluded.about, body = excluded.body, updated_by = excluded.updated_by, updated_at = now();
  return json_build_object('ok', true, 'cmd', c);
end $$;
create or replace function public.bot_cmd_del(p_cmd text) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team();
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if coalesce(public.my_role(), '') <> 'admin' then raise exception 'Solo el administrador cambia los comandos de Vitalis'; end if;
  delete from public.bot_commands where team_id = t and cmd = lower(btrim(coalesce(p_cmd, ''), E' /\t\r\n'));
  return json_build_object('ok', true);
end $$;
revoke all on function public.bot_cmd_set(text, text, text, text), public.bot_cmd_del(text) from public, anon;
grant execute on function public.bot_cmd_set(text, text, text, text), public.bot_cmd_del(text) to authenticated;

-- alguien escribió /comando en un chat: Vitalis contesta ahí, respondiendo a ese mensaje. Nunca traba el mensaje.
create or replace function public.bot_cmd_run() returns trigger
  language plpgsql security definer set search_path = public, extensions as $$
declare t uuid; b uuid; r text; mid uuid;
begin
  begin
    if new.body !~ '^/[A-Za-z0-9_]{2,20}$' then return new; end if;
    select team_id into t from public.chats where id = new.chat_id;
    if t is null then return new; end if;
    select body into r from public.bot_commands where team_id = t and cmd = lower(substr(new.body, 2));
    if r is null then return new; end if;
    b := public.vitalis_bot(t);
    if new.user_id = b then return new; end if;
    if (select count(*) from public.messages where chat_id = new.chat_id and user_id = b and reply_to is not null and created_at > now() - interval '30 seconds') >= 6 then return new; end if; -- sin llenar el chat (solo cuenta las respuestas a comandos de este chat)
    insert into public.messages (chat_id, user_id, body, reply_to) values (new.chat_id, b, r, new.id) returning id into mid;
    update public.messages set created_at = new.created_at + interval '1 millisecond' where id = mid; -- msg_guard le pone la misma hora que al pedido: que quede siempre después
  exception when others then null;
  end;
  return new;
end $$;
revoke all on function public.bot_cmd_run() from public, anon, authenticated;
drop trigger if exists messages_bot_cmd on public.messages;
create trigger messages_bot_cmd after insert on public.messages for each row when (new.body ~ '^/[A-Za-z0-9_]{2,20}$') execute function public.bot_cmd_run(); -- los mensajes comunes ni entran
