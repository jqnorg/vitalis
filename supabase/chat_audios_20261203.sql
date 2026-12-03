-- GIFs y audios del chat + el festejo de las ventas que entran tarde (3/12/2026). Re-ejecutable.
-- (lo mismo está en vitalis.sql; este archivo es solo lo nuevo, para pegar en SQL Editor si el conector no deja)

create table if not exists public.chat_audios (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid not null references public.chats(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  mime       text not null check (mime ~ '^audio/(webm|ogg|mp4|mpeg|aac)(;[ a-z0-9=.,"-]{0,40})?$'),
  dur        integer not null check (dur between 1 and 300),
  once       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists chat_audios_chat on public.chat_audios (chat_id, created_at desc);
create table if not exists public.chat_audio_data (
  id   uuid primary key references public.chat_audios(id) on delete cascade,
  data text not null check (length(data) between 16 and 1600000)
);
create table if not exists public.chat_audio_plays (
  audio_id uuid not null references public.chat_audios(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  at       timestamptz not null default now(),
  primary key (audio_id, user_id)
);

create or replace function public.msg_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  new.body := left(btrim(coalesce(new.body, ''), E' \t\r\n'), 2000);
  if new.body = '' then raise exception 'MSG_EMPTY: escribí algo'; end if;
  if new.reply_to is not null and not exists (select 1 from public.messages r where r.id = new.reply_to and r.chat_id = new.chat_id) then
    new.reply_to := null; -- solo se responde a un mensaje del mismo chat
  end if;
  if new.body like '[img:%' and not exists (select 1 from public.chat_files f
       where f.id::text = substring(new.body from '^\[img:([0-9a-f-]{36})') and f.chat_id = new.chat_id and f.user_id = new.user_id) then
    raise exception 'IMG: la imagen no se subió, probá de nuevo';
  end if;
  if new.body like '[card:%' and not exists (select 1 from public.chat_cards k
       where k.id::text = substring(new.body from '^\[card:([0-9a-f-]{36})') and k.chat_id = new.chat_id and k.user_id = new.user_id) then
    raise exception 'CARD: los datos no se subieron, probá de nuevo';
  end if;
  -- un GIF (el dueño, 3/12/2026): solo de Tenor, GIPHY o Klipy, con su tamaño; el link no puede ser otra cosa
  if new.body like '[gif:%' and new.body !~ '^\[gif:[0-9]{1,4}x[0-9]{1,4}:https://((media[0-9]?|c)\.tenor\.com|(media[0-9]?|i)\.giphy\.com|static\.klipy\.com)/[A-Za-z0-9._~%/+=-]{1,255}\]' then
    raise exception 'GIF: ese GIF no se puede mandar';
  end if;
  -- un audio (el dueño, 3/12/2026): [aud:id:segundos] o [aud1:id:segundos] el de una sola vez; tiene que ser del mismo chat y autor
  if new.body ~ '^\[aud1?:' and not exists (select 1 from public.chat_audios a
       where a.id::text = substring(new.body from '^\[aud1?:([0-9a-f-]{36})') and a.chat_id = new.chat_id and a.user_id = new.user_id
         and a.once = (new.body like '[aud1:%')) then
    raise exception 'AUD: el audio no se subió, probá de nuevo';
  end if;
  if new.body like '[poll:%' and not exists (select 1 from public.polls p
       where p.id::text = substring(new.body from '^\[poll:([0-9a-f-]{36})') and p.chat_id = new.chat_id and p.message_id is null) then
    raise exception 'POLL: la encuesta no existe'; -- solo la escribe poll_create, recién creada
  end if;
  if new.aviso and coalesce((select role from public.profiles where id = new.user_id), '') not in ('leader', 'admin') then
    raise exception 'AVISO: los avisos los manda el team leader o un administrador';
  end if;
  new.created_at := now();
  -- Vitalis (el bot) no tiene freno: el análisis de los lunes manda decenas de privados juntos (2/12/2026: sin esto, week_send fallaba al 16º)
  if not coalesce((select bot from public.profiles where id = new.user_id), false)
     and (select count(*) from public.messages where user_id = new.user_id and created_at > now() - interval '30 seconds') >= 15 then
    raise exception 'SLOW: vas muy rápido, esperá unos segundos';
  end if;
  return new;
end $$;

create or replace function public.msg_edit_guard() returns trigger
  language plpgsql set search_path = public as $$ -- sin security definer: current_user es quien edita
declare pre_o text; pre_n text;
begin
  if (select auth.uid()) is null or current_user not in ('authenticated') then return new; end if; -- sin sesión o SQL del administrador (arreglos): no es una edición
  if old.user_id <> (select auth.uid()) then raise exception 'EDIT: solo el que lo escribió'; end if;
  if now() - old.created_at > interval '70 seconds' then raise exception 'EDIT_LATE: ya pasó el minuto para editarlo'; end if;
  if new.chat_id <> old.chat_id or new.user_id <> old.user_id or new.reply_to is distinct from old.reply_to or new.aviso <> old.aviso or new.created_at <> old.created_at then
    raise exception 'EDIT: solo se cambia el texto';
  end if;
  new.body := left(btrim(coalesce(new.body, ''), E' \t\r\n'), 2000);
  pre_o := substring(old.body from '^\[(?:img|card|gif|aud1?):[^\]]*\]');
  pre_n := substring(new.body from '^\[(?:img|card|gif|aud1?):[^\]]*\]');
  if pre_o is distinct from pre_n then raise exception 'EDIT: la imagen o los datos no se cambian'; end if;
  if new.body = '' or (pre_o is null and new.body = old.body) then raise exception 'MSG_EMPTY: escribí algo'; end if;
  new.edited_at := now();
  return new;
end $$;

create or replace function public.msg_gone() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if old.body like '[img:%' then delete from public.chat_files where id::text = substring(old.body from '^\[img:([0-9a-f-]{36})'); end if;
  if old.body like '[card:%' then delete from public.chat_cards where id::text = substring(old.body from '^\[card:([0-9a-f-]{36})'); end if;
  if old.body ~ '^\[aud1?:' then delete from public.chat_audios where id::text = substring(old.body from '^\[aud1?:([0-9a-f-]{36})'); end if;
  return old;
end $$;

create or replace function public.sale_cheer() returns trigger
  language plpgsql security definer set search_path = public, extensions as $$
declare
  b uuid; c uuid; nm text; k int; m int; body text; cuando text;
  hoy date := ((now() at time zone 'UTC') - interval '3 hours')::date; -- el día en Uruguay
  msgs text[] := array[
    '¡Vamo arriba, {n}! 🧉 Otra venta pa la mesa.',
    '¡Qué crack, {n}! Venta adentro. Así da gusto, bo.',
    '¡Tremendo, {n}! 🔥 Venta nueva. Felicitaciones.',
    '¡Grande, {n}! Venta cerrada. A cebar un mate para festejar 🧉',
    '¡Golazo de {n}! ⚽ Venta confirmada. Felicitaciones.',
    '¡De más, {n}! Venta nueva. Estás en llamas 🔥',
    '¡Aplausos para {n}! 👏 Otra venta. Ta, impecable.',
    '¡Bien ahí, {n}! Venta adentro. La mesa te banca.',
    '¡Impecable, {n}! Venta cerrada. Vamo que vamo 🚀',
    '¡Bo, {n} no para! Otra venta. Felicitaciones 👏',
    '¡Salú, {n}! 🧉 Venta nueva. Seguí así.',
    '¡Notable, {n}! Venta confirmada. Un lujo.',
    '¡Espectacular, {n}! 🎉 Otra venta pa la mesa. Felicitaciones.',
    '¡Epa, {n}! Venta adentro. Se festeja con bizcochos 🥐'];
begin
  begin
    -- las de hoy, y las de los 3 días anteriores que la estación carga tarde (3/12/2026: la de Sofía de las 18:35 entró a las 9:13 y nadie
    -- la festejó); cargar historia más vieja no llena el chat
    if new.date < hoy - 3 or new.date > hoy + 1 then return new; end if;
    select split_part(btrim(name), ' ', 1) into nm from public.profiles where id = new.user_id and active and not bot;
    if coalesce(nm, '') = '' then return new; end if;
    select id into c from public.chats where team_id = new.team_id and kind = 'team' limit 1;
    if c is null then return new; end if;
    b := public.vitalis_bot(new.team_id);
    if (select count(*) from public.messages where user_id = b and created_at > now() - interval '30 seconds') >= 10 then return new; end if;
    select count(*) into k from public.sales where user_id = new.user_id and to_char(date, 'YYYY-MM') = to_char(new.date, 'YYYY-MM');
    if new.date < hoy then
      cuando := case when new.date = hoy - 1 then 'ayer'
        else 'el ' || (array['domingo','lunes','martes','miércoles','jueves','viernes','sábado'])[extract(dow from new.date)::int + 1] end;
      select count(*) into m from public.sales where team_id = new.team_id and date = new.date;
      body := '¡Llegó una ' || case when cuando = 'ayer' then 'de ayer' else 'del ' || substr(cuando, 4) end || ', ' || nm || '! 🧉 Venta'
        || case when coalesce(new.time, '') ~ '^\d{1,2}:\d{2}' then ' de las ' || left(new.time, 5) else '' end
        || ', la estación la cargó recién ahora.'
        || case when k = 1 then ' Primera del mes.' when k > 1 then ' Va ' || k || ' este mes.' else '' end
        || ' Con esta, ' || cuando || ' la mesa hizo ' || m || '.';
    else
      body := replace(msgs[1 + floor(random() * array_length(msgs, 1))::int], '{n}', nm)
        || case when k = 1 then ' Primera del mes.' when k > 1 then ' Va ' || k || ' este mes.' else '' end;
    end if;
    insert into public.messages (chat_id, user_id, body) values (c, b, body);
  exception when others then null; -- felicitar nunca traba una venta
  end;
  return new;
end $$;
drop trigger if exists sales_cheer on public.sales;
create trigger sales_cheer after insert on public.sales for each row execute function public.sale_cheer();
revoke all on function public.sale_cheer() from public, anon, authenticated;

-- ---------- audios del chat (el dueño, 3/12/2026: "mandar audios, para siempre y para una sola vez, como whatsapp") ----------
-- chat_audios: lo que se ve (quién, cuánto dura, si es de una vez); chat_audio_data: el sonido (base64), que nadie lee directo:
-- se sube con audio_put y se escucha con audio_get. El de una vez: cada uno lo escucha una sola vez (queda en chat_audio_plays),
-- el que lo mandó no lo vuelve a escuchar, y cuando lo escucharon todos el sonido se borra.
-- (las tablas de los audios están arriba, junto a chat_files)
alter table public.chat_audios enable row level security;
alter table public.chat_audio_data enable row level security;
alter table public.chat_audio_plays enable row level security;
drop policy if exists chat_audios_read on public.chat_audios;
create policy chat_audios_read on public.chat_audios for select to authenticated using (public.in_chat(chat_id) or created_at < public.chat_old_until(chat_id));
-- quién lo escuchó: cada uno lo suyo, y el que lo mandó, todos
drop policy if exists chat_audio_plays_read on public.chat_audio_plays;
create policy chat_audio_plays_read on public.chat_audio_plays for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.chat_audios a where a.id = audio_id and a.user_id = (select auth.uid())));
grant select on public.chat_audios, public.chat_audio_plays to authenticated;
revoke insert, update, delete on public.chat_audios, public.chat_audio_plays from authenticated;
revoke all on public.chat_audio_data from authenticated;
revoke all on public.chat_audios, public.chat_audio_data, public.chat_audio_plays from anon;

create or replace function public.audio_put(c uuid, m text, d integer, one boolean, b64 text) returns uuid
  language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  if auth.uid() is null or not public.in_chat(c) then raise exception 'AUD: no estás en ese chat'; end if;
  if coalesce(d, 0) < 1 then raise exception 'AUD: el audio es muy corto'; end if;
  if d > 300 then raise exception 'AUD: hasta 5 minutos'; end if;
  if b64 is null or length(b64) > 1600000 then raise exception 'AUD: el audio es muy largo'; end if;
  if b64 !~ '^[A-Za-z0-9+/]+=*$' then raise exception 'AUD: el audio no es válido'; end if;
  if (select count(*) from public.chat_audios where user_id = auth.uid() and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'SLOW: muchos audios seguidos, esperá unos minutos';
  end if;
  insert into public.chat_audios (chat_id, user_id, mime, dur, once) values (c, auth.uid(), m, d, coalesce(one, false)) returning id into i;
  insert into public.chat_audio_data (id, data) values (i, b64);
  return i;
end $$;

-- escucharlo: devuelve el sonido y anota que lo escuchaste. El de una vez: una sola vez por persona y nunca al que lo mandó.
create or replace function public.audio_get(a uuid) returns json
  language plpgsql security definer set search_path = public as $$
declare x public.chat_audios; dat text; quedan int;
begin
  select * into x from public.chat_audios where id = a;
  if x.id is null then raise exception 'AUD_GONE: ese audio ya no está'; end if;
  if not (public.in_chat(x.chat_id) or (not x.once and coalesce(x.created_at < public.chat_old_until(x.chat_id), false))) then
    raise exception 'AUD: no estás en ese chat';
  end if;
  if x.once and x.user_id = auth.uid() then raise exception 'AUD_ONCE_MINE: es de una vez: el que lo manda no lo escucha'; end if;
  if x.once and exists (select 1 from public.chat_audio_plays where audio_id = a and user_id = auth.uid()) then
    raise exception 'AUD_ONCE_USED: ya lo escuchaste';
  end if;
  select data into dat from public.chat_audio_data where id = a;
  if dat is null then raise exception 'AUD_GONE: ese audio ya no está'; end if;
  if x.user_id <> auth.uid() then
    insert into public.chat_audio_plays (audio_id, user_id) values (a, auth.uid()) on conflict do nothing;
  end if;
  if x.once then -- si ya lo escucharon todos, el sonido se borra
    select count(*) into quedan from public.profiles p join public.chats c on c.id = x.chat_id
      where p.team_id = c.team_id and p.active and not p.bot and p.role <> 'director' and p.id <> x.user_id
        and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = p.id))
        and not exists (select 1 from public.chat_audio_plays y where y.audio_id = a and y.user_id = p.id);
    if quedan = 0 then delete from public.chat_audio_data where id = a; end if;
  end if;
  return json_build_object('mime', x.mime, 'data', dat);
end $$;
revoke all on function public.audio_put(uuid, text, integer, boolean, text), public.audio_get(uuid) from public, anon;
grant execute on function public.audio_put(uuid, text, integer, boolean, text), public.audio_get(uuid) to authenticated;
