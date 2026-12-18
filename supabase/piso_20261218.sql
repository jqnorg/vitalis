-- ---------- todas las mesas se ven entre sí (el dueño, 17/12/2026) ----------
-- "Buscar la forma de que todas las mesas nos podamos ver nuestros datos entre sí (busca no volver a hacer vitalis un laberinto de
-- información), que sea casi una red social colectiva." Eligió entre capturas (18/12/2026): A · "todas las mesas" adentro de equipo y
-- B · un chat de todo el piso; se ven las mesas y sus agentes (FTDs, new/late, target, conversión, llamadas); lo ven todos.
-- Nunca sale de acá: sueldo, agenda, turnos, descuentos ni leads.

-- 1) el chat de todo el piso: uno solo, de todas las mesas activas (kind = 'floor')
alter table public.chats drop constraint if exists chats_kind_check;
alter table public.chats add constraint chats_kind_check check (kind in ('team','group','dm','floor'));
create unique index if not exists chats_floor_one on public.chats (kind) where kind = 'floor';
insert into public.chats (team_id, kind, name)
  select t.id, 'floor', 'Todo el piso' from public.teams t
   where t.active and t.name is distinct from 'Pruebas' and not exists (select 1 from public.chats c where c.kind = 'floor')
   order by t.created_at limit 1;

-- ¿estoy en el piso? cualquiera de una mesa activa, menos el director (que no tiene chat)
create or replace function public.on_floor() returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role(), '') <> 'director' and exists (select 1 from public.teams t where t.id = public.my_team() and t.active) $$;
revoke all on function public.on_floor() from public, anon;
grant execute on function public.on_floor() to authenticated;

create or replace function public.in_chat(cid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role(), '') <> 'director' and exists (select 1 from public.chats c where c.id = cid
    and ((c.kind = 'floor' and public.on_floor())
      or (c.team_id = public.my_team() and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid()))))) $$; -- el director no tiene chat

create or replace function public.my_chats() returns setof uuid
  language sql stable security definer set search_path = public as $$
  select c.id from public.chats c where coalesce(public.my_role(), '') <> 'director'
    and ((c.kind = 'floor' and public.on_floor())
      or (c.team_id = public.my_team() and c.kind <> 'floor' and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid())))) $$;

drop policy if exists chats_read on public.chats;
create policy chats_read on public.chats for select to authenticated using (((team_id = (select public.my_team()) or kind = 'floor') and id in (select public.my_chats())) or ((select public.has_archive()) and public.chat_old_until(id) is not null));

-- en todo el piso van mensajes, GIFs y datos compartidos: sin fotos, audios, encuestas, avisos ni /comandos (son de cada mesa y pesan en la base)
create or replace function public.msg_piso_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if (new.aviso or new.body ~ '^\[(poll|aud1?|img):' or new.body ~ '^/[A-Za-z]') and exists (select 1 from public.chats c where c.id = new.chat_id and c.kind = 'floor') then
    raise exception 'PISO: en todo el piso van mensajes, GIFs y datos compartidos';
  end if;
  return new;
end $$;
revoke all on function public.msg_piso_guard() from public, anon, authenticated;
drop trigger if exists messages_piso_guard on public.messages;
create trigger messages_piso_guard before insert on public.messages for each row execute function public.msg_piso_guard();

-- y tampoco se guardan ahí la foto, el audio ni la encuesta (el mensaje ya se rechaza arriba; esto evita que quede el archivo suelto)
create or replace function public.piso_no_media() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.chats c where c.id = new.chat_id and c.kind = 'floor') then
    raise exception 'PISO: en todo el piso van mensajes, GIFs y datos compartidos';
  end if;
  return new;
end $$;
revoke all on function public.piso_no_media() from public, anon, authenticated;
drop trigger if exists chat_files_piso on public.chat_files;
create trigger chat_files_piso before insert on public.chat_files for each row execute function public.piso_no_media();
drop trigger if exists chat_audios_piso on public.chat_audios;
create trigger chat_audios_piso before insert on public.chat_audios for each row execute function public.piso_no_media();
drop trigger if exists polls_piso on public.polls;
create trigger polls_piso before insert on public.polls for each row execute function public.piso_no_media();

-- quién leyó: en todo el piso no se mira (son todas las mesas)
create or replace function public.chat_reads_of(cid uuid) returns table (user_id uuid, read_at timestamptz)
  language sql security definer stable set search_path = public as $$
  select r.user_id, r.read_at from public.chat_reads r where r.chat_id = cid and public.in_chat(cid)
     and not exists (select 1 from public.chats c where c.id = cid and c.kind = 'floor');
$$;

-- quién es quién en el piso: el nombre, la mesa y el rol de la gente de las mesas activas (para leer el chat y el ranking). Nada más.
create or replace function public.piso_people() returns json
  language sql stable security definer set search_path = public as $$
  select case when not public.on_floor() then null else json_build_object(
    'teams', (select coalesce(json_agg(json_build_object('id', t.id, 'slug', t.slug, 'name', t.name) order by t.created_at), '[]'::json)
                from public.teams t where t.active),
    'people', (select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name, 'team_id', p.team_id, 'role', p.role, 'bot', p.bot)), '[]'::json)
                 from public.profiles p join public.teams t on t.id = p.team_id and t.active
                where (p.active or p.bot) and p.role <> 'director')) end $$;
revoke all on function public.piso_people() from public, anon;
grant execute on function public.piso_people() to authenticated;

-- mesa contra mesa: los números de cada mesa activa en un período y quién vende en el piso.
-- solo_ftd: nada más que los FTDs por mesa (la franja de "hoy" del chat), sin tocar los news ni las llamadas.
create or replace function public.piso_mesas(d1 date, d2 date, solo_ftd boolean default false) returns json
  language plpgsql stable security definer set search_path = public as $$
declare out json;
begin
  if not public.on_floor() then raise exception 'FORBIDDEN: sin mesa'; end if; -- ni el director ni una mesa dada de baja
  if d1 is null or d2 is null or d2 < d1 or d2 - d1 > 92 then raise exception 'BAD: período inválido'; end if;
  if solo_ftd then
    select json_build_object('from', d1, 'to', d2, 'teams', coalesce((select json_agg(x order by x.ftd desc, x.name) from (
      select t.id, t.slug, t.name, (select count(*) from public.sales s where s.team_id = t.id and s.date between d1 and d2) ftd
      from public.teams t where t.active) x), '[]'::json)) into out;
    return out;
  end if;
  select json_build_object('from', d1, 'to', d2,
    'teams', coalesce((select json_agg(x order by x.ftd desc, x.name) from (
      select t.id, t.slug, t.name,
        (select p.name from public.profiles p where p.team_id = t.id and p.role = 'leader' and p.active and not p.bot order by p.created_at limit 1) leader,
        (select count(*) from public.profiles p where p.team_id = t.id and p.active and not p.bot and not p.global and p.role in ('agent','admin')) agents,
        (select count(*) from public.sales s where s.team_id = t.id and s.date between d1 and d2) ftd,
        (select count(*) from public.sales s where s.team_id = t.id and s.date between d1 and d2 and s.reg is not null and left(s.reg, 10) < s.date::text) late,
        (select g.ftds from public.targets g where g.team_id = t.id and g.ym = to_char(d2, 'YYYY-MM')) target,
        k.reg, k.dep,
        (select coalesce(sum(r.n), 0) from public.rmo_days r where r.team_id = t.id and r.date between d1 and d2) calls,
        (select count(*) from public.rmo_days r where r.team_id = t.id and r.date between d1 and d2 and r.n > 0) call_days
      from public.teams t
      -- los news del período y cuántos depositaron, en una sola pasada y con el índice (team_id, reg): los que siguen siendo de la mesa
      left join lateral (
        select count(*) reg, count(*) filter (where c.status_group = 'ftd' or c.ftd_at is not null or v.client_id is not null) dep
          from public.crm_clients c
          left join (select distinct s.brand, s.client_id from public.sales s where s.team_id = t.id) v on v.brand = c.brand and v.client_id = c.client_id
         where c.team_id = t.id and c.brand <> 'Trade24Seven' and c.gone_at is null and c.reg >= d1::text and c.reg < (d2 + 1)::text) k on true
      where t.active) x), '[]'::json),
    'people', coalesce((select json_agg(y order by y.ftd desc, y.name) from (
      select s.user_id id, p.name, s.team_id, count(*) ftd, count(*) filter (where s.reg is not null and left(s.reg, 10) < s.date::text) late
      from public.sales s join public.profiles p on p.id = s.user_id join public.teams t on t.id = s.team_id and t.active
      where s.date between d1 and d2 and not p.bot group by s.user_id, p.name, s.team_id order by count(*) desc limit 80) y), '[]'::json),
    'days', coalesce((select json_agg(json_build_object('d', z.date, 't', z.team_id, 'n', z.n) order by z.date) from (
      select s.date, s.team_id, count(*) n from public.sales s join public.teams t on t.id = s.team_id and t.active
      where s.date between d1 and d2 group by s.date, s.team_id) z), '[]'::json),
    -- lo que la estación vio de mesas que no cargan sus ventas en Vitalis
    'resto', (select count(*) from public.floor_sales f where f.date between d1 and d2
                and not exists (select 1 from public.sales s where s.brand = f.brand and s.client_id = f.client_id))
  ) into out;
  return out;
end $$;
revoke all on function public.piso_mesas(date, date, boolean) from public, anon;
grant execute on function public.piso_mesas(date, date, boolean) to authenticated;

-- cada FTD de hoy cae solo en todo el piso (una línea de Vitalis; sin el lead: quién, FTD o late, y el país)
create or replace function public.sale_piso() returns trigger
  language plpgsql security definer set search_path = public as $$
declare c uuid; b uuid; nm text; hoy date := ((now() at time zone 'UTC') - interval '3 hours')::date; -- el día en Uruguay
begin
  begin
    if new.date <> hoy then return new; end if; -- cargar historia no llena el chat
    select id into c from public.chats where kind = 'floor' limit 1;
    if c is null then return new; end if;
    if not exists (select 1 from public.teams t where t.id = new.team_id and t.active) then return new; end if;
    select btrim(p.name) into nm from public.profiles p where p.id = new.user_id and p.active and not p.bot;
    if coalesce(nm, '') = '' then return new; end if;
    if (select count(*) from public.messages m join public.profiles p on p.id = m.user_id and p.bot
         where m.chat_id = c and m.created_at > now() - interval '60 seconds') >= 8 then return new; end if;
    b := public.vitalis_bot(new.team_id);
    insert into public.messages (chat_id, user_id, body) values (c, b,
      '🔥 ' || nm || ' hizo un FTD' || case when new.reg is not null and left(new.reg, 10) < new.date::text then ' late' else '' end
      || coalesce(' · ' || nullif(btrim(new.country), ''), ''));
  exception when others then null; -- avisar nunca traba una venta
  end;
  return new;
end $$;
revoke all on function public.sale_piso() from public, anon, authenticated;
drop trigger if exists sales_piso on public.sales;
create trigger sales_piso after insert on public.sales for each row execute function public.sale_piso();
