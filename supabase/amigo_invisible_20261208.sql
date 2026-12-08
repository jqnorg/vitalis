
-- ---------- amigo invisible de la mesa (el dueño, 8/12/2026: "un mini sistemita especial para estas fechas para el amigo invisible del equipo") ----------
-- Eligió la C entre tres capturas (sección propia + mensajes anónimos), "se anotan con un botón" y "agregá también lo de la lista de deseos".
-- El team leader o un admin lo arma (monto tope y día de entrega); cada uno se anota y arma su lista de deseos; el organizador sortea
-- (un solo círculo al azar: nadie se toca a sí mismo ni dos se regalan entre ellos). **Nadie ve las parejas, ni el organizador**: cada uno
-- ve solo a quién le regala y su lista (gift_state). Mensajes anónimos: le escribís a quien te tocó sin que sepa que sos vos, y le
-- respondés a quien te regala sin saber quién es (gift_send; la conversación se guarda por pareja y nunca se devuelve quién regala).
-- Nada de esto se lee directo de las tablas: solo por las funciones. En vivo: gift_events (la mesa) y gift_nudge (a quién le escribieron).
create table if not exists public.gift_events (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  budget     int check (budget is null or budget between 1 and 10000000),
  deliver_on date,
  drawn_at   timestamptz,
  rev        int not null default 0, -- sube con cada cambio (anotarse, la lista, el sorteo): la mesa se entera en vivo
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists gift_events_team on public.gift_events (team_id, created_at desc);
create table if not exists public.gift_people (
  event_id  uuid not null references public.gift_events(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  wishes    jsonb not null default '[]'::jsonb, -- la lista de deseos: [{t, url}] (hasta 10)
  read_to   timestamptz, -- hasta dónde leí lo que me respondió a quien le regalo
  read_from timestamptz, -- hasta dónde leí lo que me escribió quien me regala
  joined_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create table if not exists public.gift_pairs (
  event_id uuid not null references public.gift_events(id) on delete cascade,
  giver    uuid not null references public.profiles(id) on delete cascade,
  receiver uuid not null references public.profiles(id) on delete cascade,
  primary key (event_id, giver),
  unique (event_id, receiver),
  check (giver <> receiver)
);
create table if not exists public.gift_msgs (
  id         bigint generated always as identity primary key,
  event_id   uuid not null references public.gift_events(id) on delete cascade,
  giver      uuid not null references public.profiles(id) on delete cascade, -- la conversación de la pareja de este giver
  from_giver boolean not null,
  body       text not null check (length(body) between 1 and 500),
  at         timestamptz not null default now()
);
create index if not exists gift_msgs_pair on public.gift_msgs (event_id, giver, at);
create table if not exists public.gift_nudge ( -- "te escribió tu amigo invisible": solo para avisar en vivo, sin quién ni qué
  user_id uuid primary key references public.profiles(id) on delete cascade,
  at      timestamptz not null default now()
);
alter table public.gift_events enable row level security;
alter table public.gift_people enable row level security;
alter table public.gift_pairs enable row level security;
alter table public.gift_msgs enable row level security;
alter table public.gift_nudge enable row level security;
revoke all on public.gift_people, public.gift_pairs, public.gift_msgs from anon, authenticated;
revoke all on public.gift_events, public.gift_nudge from anon, authenticated; -- solo se leen (abajo); se escriben por las funciones
drop policy if exists gift_events_read on public.gift_events;
create policy gift_events_read on public.gift_events for select to authenticated using (team_id = (select public.my_team()));
drop policy if exists gift_nudge_read on public.gift_nudge;
create policy gift_nudge_read on public.gift_nudge for select to authenticated using (user_id = (select auth.uid()));
grant select on public.gift_events, public.gift_nudge to authenticated;

-- el de ahora de mi mesa: el último, hasta una semana después del día de entrega (sin día, 60 días desde que se armó)
create or replace function public.gift_cur() returns public.gift_events
  language sql stable security definer set search_path = public as $$
  select e.* from public.gift_events e where e.team_id = public.my_team()
    and coalesce(e.deliver_on, (e.created_at at time zone 'America/Montevideo')::date + 60) >= (now() at time zone 'America/Montevideo')::date - 7
  order by e.created_at desc limit 1 $$;
-- quién puede participar: de esa mesa, activo, no Vitalis, no director
create or replace function public.gift_can(u uuid, t uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = u and p.team_id = t and p.active and not coalesce(p.bot, false) and p.role <> 'director') $$;
create or replace function public.gift_org() returns boolean
  language sql stable security definer set search_path = public as $$ select coalesce(public.my_role(), '') in ('admin', 'leader') $$;

-- todo lo que ve cada uno: el amigo invisible de la mesa, quiénes se anotaron (y si ya armaron su lista), lo mío, a quién le regalo con su
-- lista y las dos conversaciones (la de quien me regala, sin decir quién es)
create or replace function public.gift_state() returns json
  language plpgsql stable security definer set search_path = public as $$
declare ev public.gift_events; u uuid := auth.uid(); mine public.gift_people; r uuid; g uuid;
begin
  if u is null then raise exception 'Sin sesión'; end if;
  ev := public.gift_cur();
  if ev.id is null then return json_build_object('ok', true, 'ev', null, 'org', public.gift_org()); end if;
  select * into mine from public.gift_people where event_id = ev.id and user_id = u;
  select p.receiver into r from public.gift_pairs p where p.event_id = ev.id and p.giver = u;
  select p.giver into g from public.gift_pairs p where p.event_id = ev.id and p.receiver = u;
  return json_build_object('ok', true, 'org', public.gift_org(),
    'ev', json_build_object('id', ev.id, 'budget', ev.budget, 'deliver_on', ev.deliver_on, 'drawn', ev.drawn_at is not null, 'drawn_at', ev.drawn_at, 'by', ev.created_by, 'rev', ev.rev),
    'people', (select coalesce(json_agg(json_build_object('uid', p.user_id, 'list', jsonb_array_length(p.wishes) > 0) order by pr.name), '[]'::json)
                 from public.gift_people p join public.profiles pr on pr.id = p.user_id and pr.active and pr.team_id = ev.team_id where p.event_id = ev.id),
    'joined', mine.user_id is not null,
    'wishes', coalesce(mine.wishes, '[]'::jsonb),
    'read_to', mine.read_to, 'read_from', mine.read_from,
    'to', case when r is null then null else json_build_object('uid', r, 'wishes', (select coalesce(x.wishes, '[]'::jsonb) from public.gift_people x where x.event_id = ev.id and x.user_id = r)) end,
    'giver', g is not null,
    'to_msgs', case when r is null then '[]'::json else (select coalesce(json_agg(json_build_object('id', m.id, 'mine', m.from_giver, 'body', m.body, 'at', m.at) order by m.at, m.id), '[]'::json)
                 from (select * from public.gift_msgs x where x.event_id = ev.id and x.giver = u order by x.at desc, x.id desc limit 200) m) end,
    'from_msgs', case when g is null then '[]'::json else (select coalesce(json_agg(json_build_object('id', m.id, 'mine', not m.from_giver, 'body', m.body, 'at', m.at) order by m.at, m.id), '[]'::json)
                 from (select * from public.gift_msgs x where x.event_id = ev.id and x.giver = g order by x.at desc, x.id desc limit 200) m) end);
end $$;

-- lo arma o lo cambia el team leader o un admin: monto tope y día de entrega
create or replace function public.gift_open(amount int, day date) returns json
  language plpgsql security definer set search_path = public as $$
declare ev public.gift_events; today date := (now() at time zone 'America/Montevideo')::date;
begin
  if not public.gift_org() then raise exception 'FORBIDDEN: lo arma el team leader o un administrador'; end if;
  if amount is not null and (amount < 1 or amount > 10000000) then raise exception 'AMOUNT: poné un monto válido'; end if;
  ev := public.gift_cur();
  if day is not null and day is distinct from ev.deliver_on and (day < today or day > today + 120) then raise exception 'DAY: elegí un día de acá a 4 meses'; end if;
  if ev.id is null then
    insert into public.gift_events (team_id, budget, deliver_on, created_by) values (public.my_team(), amount, day, auth.uid()) returning * into ev;
  else
    update public.gift_events set budget = amount, deliver_on = day, rev = rev + 1 where id = ev.id returning * into ev;
  end if;
  return json_build_object('ok', true, 'id', ev.id);
end $$;

-- me anoto (o me bajo) hasta que se sortea
create or replace function public.gift_join(yes boolean) returns json
  language plpgsql security definer set search_path = public as $$
declare ev public.gift_events; u uuid := auth.uid();
begin
  select * into ev from public.gift_events where id = (public.gift_cur()).id for update; -- si justo se está sorteando, espera y ve que ya se sorteó
  if ev.id is null then raise exception 'NONE: todavía no se armó el amigo invisible'; end if;
  if ev.drawn_at is not null then raise exception 'DRAWN: ya se sorteó'; end if;
  if not public.gift_can(u, ev.team_id) then raise exception 'FORBIDDEN: no participás'; end if;
  if yes then insert into public.gift_people (event_id, user_id) values (ev.id, u) on conflict do nothing;
  else delete from public.gift_people where event_id = ev.id and user_id = u; end if;
  update public.gift_events set rev = rev + 1 where id = ev.id;
  return json_build_object('ok', true);
end $$;

-- mi lista de deseos: [{t, url}], hasta 10; el link solo de http(s)
create or replace function public.gift_wishes(items jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare ev public.gift_events; u uuid := auth.uid(); res jsonb := '[]'::jsonb; x jsonb; t text; l text;
begin
  ev := public.gift_cur();
  if ev.id is null or not exists (select 1 from public.gift_people where event_id = ev.id and user_id = u) then raise exception 'JOIN: primero anotate'; end if;
  if items is null or jsonb_typeof(items) <> 'array' then items := '[]'::jsonb; end if;
  for x in select * from jsonb_array_elements(items) loop
    t := left(btrim(regexp_replace(coalesce(case when jsonb_typeof(x) = 'object' then x ->> 't' when jsonb_typeof(x) = 'string' then x #>> '{}' end, ''), '\s+', ' ', 'g')), 120);
    l := btrim(coalesce(case when jsonb_typeof(x) = 'object' then x ->> 'url' end, ''));
    if l <> '' and (l !~* '^https?://[^\s<>"'']+$' or length(l) > 300) then raise exception 'URL: el link tiene que empezar con https://'; end if;
    if t = '' and l = '' then continue; end if;
    if jsonb_array_length(res) >= 10 then raise exception 'MAX: hasta 10 deseos'; end if;
    res := res || jsonb_build_array(jsonb_build_object('t', t, 'url', nullif(l, '')));
  end loop;
  update public.gift_people set wishes = res where event_id = ev.id and user_id = u;
  update public.gift_events set rev = rev + 1 where id = ev.id;
  return json_build_object('ok', true, 'wishes', res);
end $$;

-- el sorteo: un solo círculo al azar entre los anotados (mínimo 4)
create or replace function public.gift_draw() returns json
  language plpgsql security definer set search_path = public as $$
declare ev public.gift_events; ids uuid[]; n int; i int;
begin
  if not public.gift_org() then raise exception 'FORBIDDEN: sortea el team leader o un administrador'; end if;
  select * into ev from public.gift_events where id = (public.gift_cur()).id for update;
  if ev.id is null then raise exception 'NONE: todavía no se armó el amigo invisible'; end if;
  if ev.drawn_at is not null then raise exception 'DRAWN: ya se sorteó'; end if;
  select array_agg(p.user_id order by random()) into ids from public.gift_people p where p.event_id = ev.id and public.gift_can(p.user_id, ev.team_id);
  n := coalesce(array_length(ids, 1), 0);
  -- mínimo 4: con 3, a quien le regalás te dice quién te regala (el otro que queda) y se sabría todo
  if n < 4 then raise exception 'FEW: hacen falta al menos 4 anotados'; end if;
  delete from public.gift_people where event_id = ev.id and not (user_id = any (ids)); -- los que ya no están
  delete from public.gift_pairs where event_id = ev.id;
  for i in 1..n loop insert into public.gift_pairs (event_id, giver, receiver) values (ev.id, ids[i], ids[i % n + 1]); end loop;
  update public.gift_events set drawn_at = now(), rev = rev + 1 where id = ev.id;
  return json_build_object('ok', true, 'n', n);
end $$;

-- volver a sortear: se borran las parejas y los mensajes, y se puede volver a anotar gente
create or replace function public.gift_undraw() returns json
  language plpgsql security definer set search_path = public as $$
declare ev public.gift_events;
begin
  if not public.gift_org() then raise exception 'FORBIDDEN: lo hace el team leader o un administrador'; end if;
  select * into ev from public.gift_events where id = (public.gift_cur()).id for update;
  if ev.id is null then raise exception 'NONE: todavía no se armó el amigo invisible'; end if;
  delete from public.gift_msgs where event_id = ev.id;
  delete from public.gift_pairs where event_id = ev.id;
  update public.gift_people set read_to = null, read_from = null where event_id = ev.id;
  update public.gift_events set drawn_at = null, rev = rev + 1 where id = ev.id;
  return json_build_object('ok', true);
end $$;

-- un mensaje anónimo: a quien le regalo (to_giftee) o a quien me regala (sin saber quién es)
create or replace function public.gift_send(to_giftee boolean, txt text) returns json
  language plpgsql security definer set search_path = public as $$
declare ev public.gift_events; u uuid := auth.uid(); r uuid; g uuid; b text := left(btrim(coalesce(txt, '')), 500); mid bigint; mat timestamptz;
begin
  select * into ev from public.gift_events where id = (public.gift_cur()).id for share; -- no se cuela un mensaje mientras se vuelve a sortear
  if ev.id is null or ev.drawn_at is null then raise exception 'NONE: todavía no se sorteó'; end if;
  if b = '' then raise exception 'EMPTY: escribí algo'; end if;
  select p.receiver into r from public.gift_pairs p where p.event_id = ev.id and p.giver = u;
  select p.giver into g from public.gift_pairs p where p.event_id = ev.id and p.receiver = u;
  if (to_giftee and r is null) or (not to_giftee and g is null) then raise exception 'NOPAIR: no estás en el sorteo'; end if;
  if (select count(*) from public.gift_msgs m where m.event_id = ev.id and m.at > now() - interval '10 minutes'
        and ((m.giver = u and m.from_giver) or (m.giver = g and not m.from_giver))) >= 30 then raise exception 'SLOW: muchos mensajes seguidos'; end if;
  insert into public.gift_msgs (event_id, giver, from_giver, body) values (ev.id, case when to_giftee then u else g end, to_giftee, b) returning id, at into mid, mat;
  insert into public.gift_nudge (user_id, at) values (case when to_giftee then r else g end, now()) on conflict (user_id) do update set at = excluded.at;
  return json_build_object('ok', true, 'id', mid, 'at', mat);
end $$;

-- ya leí una de las dos conversaciones
create or replace function public.gift_read(to_giftee boolean) returns json
  language plpgsql security definer set search_path = public as $$
declare ev public.gift_events;
begin
  ev := public.gift_cur();
  if ev.id is null then return json_build_object('ok', true); end if;
  if to_giftee then update public.gift_people set read_to = now() where event_id = ev.id and user_id = auth.uid();
  else update public.gift_people set read_from = now() where event_id = ev.id and user_id = auth.uid(); end if;
  return json_build_object('ok', true);
end $$;
revoke all on function public.gift_cur(), public.gift_can(uuid, uuid), public.gift_org() from public, anon, authenticated;
revoke all on function public.gift_state(), public.gift_open(int, date), public.gift_join(boolean), public.gift_wishes(jsonb), public.gift_draw(), public.gift_undraw(),
  public.gift_send(boolean, text), public.gift_read(boolean) from public, anon;
grant execute on function public.gift_state(), public.gift_open(int, date), public.gift_join(boolean), public.gift_wishes(jsonb), public.gift_draw(), public.gift_undraw(),
  public.gift_send(boolean, text), public.gift_read(boolean) to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'gift_events') then
      alter publication supabase_realtime add table public.gift_events;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'gift_nudge') then
      alter publication supabase_realtime add table public.gift_nudge;
    end if;
  end if;
end $$;
