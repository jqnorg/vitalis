-- =====================================================================
--  VITALIS · base de datos (Supabase)
--  Pegar entero en Supabase → SQL Editor → New query → Run.
--  Se puede volver a correr: no borra datos.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- mesas y personas ----------
create table if not exists public.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  invite_code text not null unique,      -- ya no se usa (Vitalis es para una sola mesa)
  created_at  timestamptz not null default now()
);

create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  team_id    uuid not null references public.teams(id),
  name       text not null,
  email      text,
  role       text not null default 'agent' check (role in ('agent','leader','admin')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists login text unique;                    -- cuenta interna para entrar con PIN
alter table public.profiles add column if not exists pin_set boolean not null default false; -- ya cambió el 0000
alter table public.profiles add column if not exists former boolean not null default false;  -- desvinculado: se creó al cargar ventas del CRM de alguien que ya no está

-- PIN de cada uno (solo lo tocan las funciones de abajo: nadie lo puede leer desde la app)
create table if not exists public.pins (
  user_id      uuid primary key references public.profiles(id) on delete cascade,
  pin_hash     text not null,
  secret       text not null,          -- contraseña interna de la cuenta, larga y al azar; cambia en cada ingreso
  fails        integer not null default 0,
  locked_until timestamptz
);
alter table public.pins add column if not exists locks integer not null default 0; -- bloqueos seguidos: cada uno dura el doble
alter table public.profiles add column if not exists global boolean not null default false; -- figura en todas las mesas (dueño, directores)
alter table public.profiles add column if not exists crm_name text;          -- cómo figura en el CRM (para la carga del team leader)
alter table public.profiles add column if not exists quiet_until timestamptz; -- avisos sociales silenciados hasta
alter table public.pins enable row level security;
revoke all on public.pins from anon, authenticated;

-- quién soy (security definer: evita que las reglas se llamen a sí mismas)
create or replace function public.my_team() returns uuid
  language sql stable security definer set search_path = public
  as $$ select team_id from public.profiles where id = auth.uid() and active $$;
create or replace function public.my_role() returns text
  language sql stable security definer set search_path = public
  as $$ select role from public.profiles where id = auth.uid() and active $$;

-- ---------- ventas: compartidas dentro de la mesa ----------
create table if not exists public.sales (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  user_id    uuid not null default auth.uid() references public.profiles(id),
  n          integer,
  date       date not null,
  time       text,
  client_id  text not null,
  country    text,
  name       text,
  aff        text,
  camp       text,
  amount     numeric(12,2) not null,
  tx         text,
  reg        text,
  brand      text not null default 'Novara Markets',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists sales_team_brand_tx on public.sales (team_id, lower(brand), tx) where tx is not null and tx <> '';
create index if not exists sales_team_date on public.sales (team_id, date);
create index if not exists sales_user_date on public.sales (user_id, date);

-- ---------- datos privados de cada uno ----------
create table if not exists public.settings (
  user_id    uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  cfg        jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.adjustments ( -- FTDs del mes sin detalle
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  ym      text not null,
  n       integer not null,
  primary key (user_id, ym)
);
create table if not exists public.agenda (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  n          integer,
  client_id  text not null,
  kw         text,
  due        text not null,             -- 'AAAA-MM-DDTHH:MM' hora local
  notified   boolean not null default false,
  done       boolean not null default false,
  done_at    timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.shifts ( -- turnos
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  date    date not null,
  data    jsonb not null,
  primary key (user_id, date)
);

-- ---------- snippets: textos que se pegan con /atajo (propios o compartidos con la mesa) ----------
create table if not exists public.snippets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  team_id    uuid not null default public.my_team() references public.teams(id),
  shortcut   text not null check (shortcut ~ '^[a-z0-9_-]{1,30}$'),
  title      text,
  body       text not null check (length(body) <= 20000),
  shared     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, shortcut)
);

-- ---------- clientes new: el registro de cada día para medir conversión ----------
create table if not exists public.leads (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  user_id    uuid not null default auth.uid() references public.profiles(id),
  client_id  text not null,
  name       text,
  country    text,
  date       date not null default (now() at time zone 'America/Montevideo')::date,
  source     text not null default 'crm' check (source in ('crm','manual')),
  created_at timestamptz not null default now(),
  unique (team_id, client_id)
);
create index if not exists leads_team_date on public.leads (team_id, date);

-- ---------- social: pedir un mate, salir a los 10 o a la media, mensajes ----------
create table if not exists public.pings (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  from_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  to_id      uuid references public.profiles(id) on delete cascade,   -- vacío = toda la mesa
  kind       text not null check (kind in ('mate','d10','d30','msg')),
  body       text check (length(body) <= 140),
  reply      text check (reply in ('si','no','luego')),
  reply_by   uuid references public.profiles(id) on delete set null,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists pings_team_created on public.pings (team_id, created_at desc);
alter table public.pings drop constraint if exists pings_kind_check;  -- 'toque': un toque a alguien desde su perfil
alter table public.pings add constraint pings_kind_check check (kind in ('mate','d10','d30','msg','toque','ayuda')); -- 'ayuda': el agente le pide ayuda al team leader y a los administradores

-- ---------- chat: toda la mesa, grupos y privados ----------
create table if not exists public.chats (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  kind       text not null default 'group' check (kind in ('team','group','dm')),
  name       text check (name is null or length(name) between 1 and 40),
  created_by uuid references public.profiles(id) on delete set null,
  dm_key     text,                       -- privados: 'idA:idB' ordenado, para no repetirlos
  created_at timestamptz not null default now()
);
create unique index if not exists chats_team_one on public.chats (team_id) where kind = 'team';
create unique index if not exists chats_dm_key on public.chats (team_id, dm_key) where dm_key is not null;
create table if not exists public.chat_members (  -- grupos y privados (el de toda la mesa no necesita)
  chat_id  uuid not null references public.chats(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  added_by uuid references public.profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create index if not exists chat_members_user on public.chat_members (user_id);
create table if not exists public.messages (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid not null references public.chats(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body       text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists messages_chat_created on public.messages (chat_id, created_at desc);
alter table public.messages add column if not exists reply_to uuid references public.messages(id) on delete set null; -- respuesta a otro mensaje del mismo chat
-- reacciones a los mensajes (un emoji de la lista, una vez cada uno por persona)
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  chat_id    uuid not null references public.chats(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  emoji      text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🧉')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create index if not exists message_reactions_chat on public.message_reactions (chat_id, created_at desc);
create index if not exists messages_created on public.messages (created_at desc);
-- target individual del mes (lo fija el team leader o el admin; lo ven esa persona y los que lo fijan)
create table if not exists public.user_targets (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  ym         text not null check (ym ~ '^\d{4}-\d{2}$'),
  ftds       integer not null check (ftds between 1 and 10000),
  set_by     uuid default auth.uid() references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (user_id, ym)
);

-- imágenes del chat (se pegan o se eligen; la app las achica antes de mandarlas). El mensaje las nombra con [img:id:AnchoxAlto]
create table if not exists public.chat_files (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid not null references public.chats(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  mime       text not null check (mime in ('image/webp', 'image/jpeg', 'image/png')),
  w          integer check (w between 1 and 6000),
  h          integer check (h between 1 and 6000),
  data       text not null check (length(data) between 16 and 1400000),  -- base64
  created_at timestamptz not null default now()
);
create index if not exists chat_files_chat on public.chat_files (chat_id, created_at desc);
-- audios del chat (más abajo, "audios del chat": quién los lee y cómo se suben y se escuchan)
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
-- un aviso: lo manda el team leader o un administrador; a todos los del chat les queda hasta que lo cierren, aunque lo tengan silenciado
alter table public.messages add column if not exists aviso boolean not null default false;
-- datos compartidos en el chat: una foto de una tarjeta de Vitalis (HTML que la app limpia al mandarlo y otra vez al mostrarlo).
-- El mensaje la nombra con [card:id] y lleva el título, así el aviso se lee sin abrirla
create table if not exists public.chat_cards (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid not null references public.chats(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title      text not null check (length(title) between 1 and 120),
  html       text not null check (length(html) between 1 and 90000),
  created_at timestamptz not null default now()
);
create index if not exists chat_cards_chat on public.chat_cards (chat_id, created_at desc);

-- foto de perfil (la app la recorta cuadrada y la achica); la ve toda la mesa, la cambia cada uno
create table if not exists public.avatars (
  user_id    uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  mime       text not null check (mime in ('image/webp', 'image/jpeg', 'image/png')),
  data       text not null check (length(data) between 16 and 300000),  -- base64
  updated_at timestamptz not null default now()
);

-- target de FTDs de la mesa por mes (lo fija el team leader o el admin; lo ven todos)
create table if not exists public.targets (
  team_id    uuid not null default public.my_team() references public.teams(id),
  ym         text not null check (ym ~ '^\d{4}-\d{2}$'),
  ftds       integer not null check (ftds between 1 and 100000),
  set_by     uuid default auth.uid() references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (team_id, ym)
);

-- snippets globales: los crea y edita solo el admin, a todos les funcionan solos
alter table public.snippets add column if not exists global boolean not null default false;

-- ---------- tareas: el team leader (o el admin) las manda, cada uno la marca como hecha ----------
create table if not exists public.tasks (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  what       text not null check (length(what) between 1 and 120),   -- qué hacer: "Repasar"
  campaigns  text[] not null default '{}',
  affiliates text[] not null default '{}',
  date_from  date,
  date_to    date,
  status     text check (status is null or length(status) <= 60),  -- status en el CRM
  notes      text check (notes is null or length(notes) <= 2000),
  due        date,
  created_at timestamptz not null default now()
);
create index if not exists tasks_team_created on public.tasks (team_id, created_at desc);
-- el país de los clientes de la tarea ("repasar los de Chile"; vacío = todos; 2/12/2026)
alter table public.tasks add column if not exists countries text[] not null default '{}';
create table if not exists public.task_people (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  done_at timestamptz,
  primary key (task_id, user_id)
);
create index if not exists task_people_user on public.task_people (user_id);

create table if not exists public.chat_reads (    -- hasta dónde leí cada chat y si lo silencié (privado de cada uno)
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  chat_id uuid not null references public.chats(id) on delete cascade,
  read_at timestamptz not null default now(),
  muted   boolean not null default false,
  primary key (user_id, chat_id)
);

-- ---------- fechas de modificación ----------
create or replace function public.touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists sales_touch on public.sales;
create trigger sales_touch before update on public.sales for each row execute function public.touch();
drop trigger if exists settings_touch on public.settings;
create trigger settings_touch before update on public.settings for each row execute function public.touch();
drop trigger if exists snippets_touch on public.snippets;
create trigger snippets_touch before update on public.snippets for each row execute function public.touch();

-- ---------- cuentas: se entra eligiendo tu nombre + PIN ----------
-- Nadie se registra solo: las cuentas las crea esta base (la lista de la mesa) o el administrador.
create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_app_meta_data->>'vitalis_seat', '') = 'true' then return new; end if;
  raise exception 'SIGNUP_DISABLED: en Vitalis se entra eligiendo tu nombre y tu PIN';
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- crea la cuenta de una persona de la mesa, con PIN 0000
create or replace function public._new_seat(t uuid, nm text, rl text) returns uuid
  language plpgsql security definer set search_path = public, extensions as $$
declare
  uid uuid := gen_random_uuid();
  em  text := uid::text || '@pin.vitaliscrm.netlify.app';
  sec text := encode(gen_random_bytes(24), 'hex');
  c   text;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, crypt(sec, gen_salt('bf')), now(),
          jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'vitalis_seat', true),
          jsonb_build_object('name', nm), now(), now());
  -- la API de Supabase espera textos vacíos (no NULL) en estas columnas
  for c in select column_name from information_schema.columns
            where table_schema = 'auth' and table_name = 'users'
              and column_name in ('confirmation_token', 'recovery_token', 'email_change_token_new', 'email_change',
                                  'email_change_token_current', 'phone_change', 'phone_change_token', 'reauthentication_token') loop
    execute format('update auth.users set %I = coalesce(%I, %L) where id = $1', c, c, '') using uid;
  end loop;
  insert into auth.identities (user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into public.profiles (id, team_id, name, role, login) values (uid, t, nm, rl, em);
  insert into public.pins (user_id, pin_hash, secret) values (uid, crypt('0000', gen_salt('bf')), sec);
  return uid;
end $$;
revoke all on function public._new_seat(uuid, text, text) from public, anon, authenticated;

-- Vitalis es para una sola mesa: la lista de nombres y el PIN no piden código.
drop function if exists public.team_roster(text);
drop function if exists public.pin_login(text, uuid, text);

-- la lista de nombres para la pantalla de entrada
create or replace function public.roster() returns json
  language sql stable security definer set search_path = public as $$
  select json_build_object('team', t.name, 'people', coalesce((
    select json_agg(json_build_object('id', p.id, 'name', p.name, 'role', p.role, 'pin_set', p.pin_set) order by p.name)
      from public.profiles p where p.team_id = t.id and p.active and p.login is not null), '[]'::json))
  from (select * from public.teams order by created_at limit 1) t $$;

-- PIN correcto → datos para abrir la sesión.
-- 5 errores seguidos → bloqueado 15 minutos; cada bloqueo seguido dura el doble (hasta 24 h). Entrar bien lo resetea.
create or replace function public.pin_login(uid uuid, pin text) returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare
  p   record;
  s   record;
  sec text;
  lk  interval;
begin
  select pr.id, pr.login, pr.pin_set into p from public.profiles pr where pr.id = uid and pr.active and pr.login is not null;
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
  sec := encode(gen_random_bytes(24), 'hex');
  update public.pins set fails = 0, locks = 0, locked_until = null, secret = sec where user_id = uid;
  update auth.users set encrypted_password = crypt(sec, gen_salt('bf')), updated_at = now() where id = uid;
  return json_build_object('ok', true, 'email', p.login, 'password', sec, 'pin_set', p.pin_set);
end $$;

-- crear o cambiar mi PIN. El primero de la mesa que crea su PIN queda como administrador, salvo el team leader y salvo que ya haya un
-- administrador global (el dueño): las mesas nuevas las administra él (15/12/2026: Gonzalo Gu, TL de Toty, había quedado admin y Vitalis lo medía como agente).
create or replace function public.set_pin(new_pin text, old_pin text default null) returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare
  p record;
  s record;
begin
  select * into p from public.profiles where id = auth.uid() and active;
  if p.id is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if coalesce(new_pin, '') !~ '^[0-9]{4}$' then raise exception 'PIN_FORMAT: el PIN son 4 números'; end if;
  if new_pin = '0000' then raise exception 'PIN_FORMAT: elegí otro, 0000 es el de la primera vez'; end if;
  select * into s from public.pins where user_id = p.id;
  if s.user_id is null then raise exception 'NO_PIN: tu usuario no entra con PIN'; end if;
  if p.pin_set and (old_pin is null or s.pin_hash <> crypt(old_pin, s.pin_hash)) then
    raise exception 'PIN_OLD: el PIN actual no es ese';
  end if;
  update public.pins set pin_hash = crypt(new_pin, gen_salt('bf')), fails = 0, locked_until = null where user_id = p.id;
  update public.profiles set pin_set = true where id = p.id;
  if p.role = 'agent' and not exists (select 1 from public.profiles where team_id = p.team_id and role = 'admin' and active and login is not null)
     and not exists (select 1 from public.profiles where global and role = 'admin' and active) then
    update public.profiles set role = 'admin' where id = p.id;
  end if;
  return json_build_object('ok', true, 'role', (select role from public.profiles where id = p.id));
end $$;

-- el administrador vuelve el PIN de alguien a 0000
create or replace function public.reset_pin(uid uuid) returns json
  language plpgsql security definer set search_path = public, extensions as $$
begin
  if coalesce(public.my_role(), '') <> 'admin'
     or not exists (select 1 from public.profiles where id = uid and team_id = public.my_team()) then
    raise exception 'Solo el administrador puede resetear un PIN';
  end if;
  update public.pins set pin_hash = crypt('0000', gen_salt('bf')), fails = 0, locks = 0, locked_until = null where user_id = uid;
  update public.profiles set pin_set = false where id = uid;
  return json_build_object('ok', true);
end $$;

-- el administrador suma a alguien a la mesa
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

-- ¿esa persona es de mi mesa?
create or replace function public.in_my_team(uid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = uid and team_id = public.my_team()) $$;

-- team leader / admin: cómo figura cada uno en el CRM (para pasar las ventas de toda la mesa)
create or replace function public.set_crm_name(uid uuid, nm text) returns json
  language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') or not public.in_my_team(uid) then
    raise exception 'Solo el team leader o el administrador';
  end if;
  update public.profiles set crm_name = nullif(left(trim(coalesce(nm, '')), 80), '') where id = uid;
  return json_build_object('ok', true);
end $$;

-- team leader / admin: alguien del CRM que ya no está en la mesa → queda como desvinculado (no entra, no figura en la lista)
-- y sus ventas cuentan para la mesa. Si ya existe (por nombre o por nombre en el CRM), devuelve ese.
create or replace function public.add_former(nm text) returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; t uuid := public.my_team(); crm text;
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador'; end if;
  crm := left(regexp_replace(btrim(coalesce(nm, '')), '\s+', ' ', 'g'), 80);
  nm := btrim(left(crm, 40));
  if nm !~ '[[:alpha:]].*[[:alpha:]]' then raise exception 'NAME: nombre inválido'; end if;
  select id into uid from public.profiles
   where team_id = t and (lower(name) = lower(nm) or lower(crm_name) = lower(crm)) order by active desc, created_at limit 1;
  if uid is not null then return json_build_object('ok', true, 'id', uid, 'new', false); end if;
  -- ya no se crean desvinculados desde el CRM (el dueño, 1/12/2026: "cualquiera que no sea de la mesa de Matías no es de la mesa"):
  -- un Sales Rep que no es de la mesa es de otra mesa y su venta va al piso (floor_add). Una pestaña con el código viejo recibe este error.
  raise exception 'OTRA_MESA: % no es de la mesa (su venta va al piso)', nm;
end $$;

-- varios de una (una carga grande desde el CRM)
create or replace function public.add_formers(nms text[]) returns json
  language plpgsql security definer set search_path = public as $$
declare n text; r json; out json[] := '{}';
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador'; end if;
  if coalesce(array_length(nms, 1), 0) > 300 then raise exception 'MANY: hasta 300 por vez'; end if;
  foreach n in array coalesce(nms, '{}') loop
    begin r := public.add_former(n); out := out || jsonb_build_object('name', n, 'id', r->>'id', 'new', (r->>'new')::boolean)::json;
    exception when others then out := out || jsonb_build_object('name', n, 'error', sqlerrm)::json; end;
  end loop;
  return coalesce(array_to_json(out), '[]'::json);
end $$;

-- era alguien de la mesa: sus ventas pasan a esa persona (con números nuevos) y el desvinculado se borra
create or replace function public.merge_former(src uuid, dst uuid) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); nxt integer; moved integer; c text;
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador'; end if;
  if not exists (select 1 from public.profiles where id = src and team_id = t and former and not pin_set) then
    raise exception 'FORMER: solo se pueden unir desvinculados que se crearon desde el CRM';
  end if;
  if src = dst or not exists (select 1 from public.profiles where id = dst and team_id = t) then raise exception 'NO_MEMBER: elegí a alguien de la mesa'; end if;
  select coalesce(max(n), 0) into nxt from public.sales where user_id = dst;
  with s as (select id, row_number() over (order by date, time, created_at) rn from public.sales where user_id = src)
  update public.sales x set user_id = dst, n = nxt + s.rn from s where x.id = s.id;
  get diagnostics moved = row_count;
  select crm_name into c from public.profiles where id = src;
  update public.profiles set crm_name = coalesce(crm_name, c) where id = dst;
  begin delete from auth.users where id = src; -- la cuenta vacía (y su perfil)
  exception when others then delete from public.profiles where id = src; end;
  return json_build_object('ok', true, 'moved', moved);
end $$;

revoke all on function public.roster(), public.pin_login(uuid, text), public.set_pin(text, text),
  public.reset_pin(uuid), public.add_member(text, text), public.in_my_team(uuid), public.set_crm_name(uuid, text) from public;
grant execute on function public.roster(), public.pin_login(uuid, text) to anon, authenticated;
grant execute on function public.set_pin(text, text), public.reset_pin(uuid), public.add_member(text, text),
  public.in_my_team(uuid), public.set_crm_name(uuid, text) to authenticated;
revoke all on function public.add_former(text), public.add_formers(text[]), public.merge_former(uuid, uuid) from public, anon;
grant execute on function public.add_former(text), public.add_formers(text[]), public.merge_former(uuid, uuid) to authenticated;
revoke execute on function public.set_pin(text, text), public.reset_pin(uuid), public.add_member(text, text),
  public.in_my_team(uuid), public.set_crm_name(uuid, text) from anon;

-- pedidos sociales: cada tipo tiene su espera (mate 20 min) y se borran solos a la semana
create or replace function public.ping_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
declare
  last timestamptz;
  wait interval;
  left_s int;
begin
  new.reply := null; new.reply_by := null; new.replied_at := null; new.created_at := now();
  if new.kind = 'msg' then
    new.body := nullif(left(trim(coalesce(new.body, '')), 140), '');
    if new.body is null then raise exception 'PING_EMPTY: escribí el mensaje'; end if;
  else new.body := null; end if;
  if new.kind = 'toque' and new.to_id is null then raise exception 'PING_TO: el toque es para alguien'; end if;
  wait := case new.kind when 'mate' then interval '20 minutes' when 'msg' then interval '15 seconds' when 'toque' then interval '2 minutes' when 'ayuda' then interval '1 minute' else interval '3 minutes' end;
  select max(created_at) into last from public.pings
   where from_id = new.from_id and kind = new.kind and (new.kind = 'mate' or to_id is not distinct from new.to_id);
  if last is not null and last > now() - wait then
    left_s := ceil(extract(epoch from last + wait - now()))::int;
    raise exception 'COOLDOWN: %', case new.kind when 'mate' then 'ya pediste un mate, podés volver a pedir en ' when 'toque' then 'ya le diste un toque, podés de nuevo en ' when 'ayuda' then 'ya pediste ayuda (ya les llegó), podés de nuevo en ' else 'ya lo mandaste, esperá ' end
      || case when left_s >= 60 then ceil(left_s / 60.0)::int || ' min' else left_s || ' segundos' end;
  end if;
  if (select count(*) from public.pings where from_id = new.from_id and created_at > now() - interval '1 hour') >= 40 then
    raise exception 'COOLDOWN: muchos pedidos en la última hora, esperá un rato';
  end if;
  delete from public.pings where created_at < now() - interval '7 days';
  return new;
end $$;
drop trigger if exists pings_guard on public.pings;
create trigger pings_guard before insert on public.pings for each row execute function public.ping_guard();

-- responder un pedido: el primero que contesta se lo lleva
create or replace function public.reply_ping(pid uuid, r text) returns json
  language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if coalesce(r, '') not in ('si', 'no', 'luego') then raise exception 'REPLY: respuesta inválida'; end if;
  select * into p from public.pings where id = pid and team_id = public.my_team() for update;
  if p.id is null then raise exception 'PING_GONE: ese pedido ya no está'; end if;
  if p.from_id = auth.uid() then raise exception 'PING_OWN: el pedido es tuyo'; end if;
  if p.to_id is not null and p.to_id <> auth.uid() then raise exception 'PING_NOT_YOURS: no es para vos'; end if;
  -- un mate se queda con el primer "sí": un "ahora no" no lo cierra ni le llega al que pidió
  if p.kind = 'mate' and r <> 'si' then return json_build_object('ok', true, 'skip', true); end if;
  if p.reply is not null then return json_build_object('ok', false, 'taken', true, 'by', p.reply_by, 'reply', p.reply); end if;
  update public.pings set reply = r, reply_by = auth.uid(), replied_at = now() where id = pid;
  return json_build_object('ok', true);
end $$;
revoke all on function public.reply_ping(uuid, text) from public, anon;
grant execute on function public.reply_ping(uuid, text) to authenticated;

-- ---------- chat ----------
-- ¿puedo ver/escribir en este chat? (el de la mesa: todos; grupos y privados: sus integrantes)
-- (se vuelve a definir al final, con el chat de todo el piso: buscar "todas las mesas se ven entre sí")
create or replace function public.in_chat(cid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role(), '') <> 'director' and exists (select 1 from public.chats c where c.id = cid and c.team_id = public.my_team()
    and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid()))) $$; -- el director no tiene chat

-- cada mensaje: sin espacios de más, con la hora del servidor y sin inundar el chat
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
drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before insert on public.messages for each row execute function public.msg_guard();
-- editar el propio mensaje hasta 1 minuto después (lo pidió el dueño): solo cambia el texto; la imagen o los datos compartidos quedan
alter table public.messages add column if not exists edited_at timestamptz;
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
drop trigger if exists messages_edit_guard on public.messages;
create trigger messages_edit_guard before update on public.messages for each row execute function public.msg_edit_guard();
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (user_id = (select auth.uid()) and created_at > now() - interval '70 seconds') with check (user_id = (select auth.uid()));
grant update on public.messages to authenticated;
-- quién leyó: hasta dónde leyó cada miembro del chat (sin el silencio, que es privado)
create or replace function public.chat_reads_of(cid uuid) returns table (user_id uuid, read_at timestamptz)
  language sql security definer stable set search_path = public as $$
  select r.user_id, r.read_at from public.chat_reads r where r.chat_id = cid and public.in_chat(cid);
$$;
revoke all on function public.chat_reads_of(uuid), public.msg_edit_guard() from public, anon;
grant execute on function public.chat_reads_of(uuid) to authenticated;
-- al borrar un mensaje con imagen, se borra la imagen
create or replace function public.msg_gone() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if old.body like '[img:%' then delete from public.chat_files where id::text = substring(old.body from '^\[img:([0-9a-f-]{36})'); end if;
  if old.body like '[card:%' then delete from public.chat_cards where id::text = substring(old.body from '^\[card:([0-9a-f-]{36})'); end if;
  if old.body ~ '^\[aud1?:' then delete from public.chat_audios where id::text = substring(old.body from '^\[aud1?:([0-9a-f-]{36})'); end if;
  return old;
end $$;
drop trigger if exists messages_gone on public.messages;
create trigger messages_gone after delete on public.messages for each row execute function public.msg_gone();
create or replace function public.file_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  new.created_at := now();
  if new.data !~ '^[A-Za-z0-9+/]+=*$' then raise exception 'IMG: la imagen no es válida'; end if;
  if (select count(*) from public.chat_files where user_id = new.user_id and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'SLOW: muchas imágenes seguidas, esperá unos minutos';
  end if;
  return new;
end $$;
create or replace function public.avatar_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.data !~ '^[A-Za-z0-9+/]+=*$' then raise exception 'IMG: la foto no es válida'; end if;
  return new;
end $$;
drop trigger if exists avatars_guard on public.avatars;
create trigger avatars_guard before insert or update on public.avatars for each row execute function public.avatar_guard();
create or replace function public.react_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  new.chat_id := (select chat_id from public.messages where id = new.message_id); -- el chat sale del mensaje
  new.created_at := now();
  if (select count(*) from public.message_reactions where user_id = new.user_id and created_at > now() - interval '1 minute') >= 60 then
    raise exception 'SLOW: muchas reacciones seguidas';
  end if;
  return new;
end $$;
drop trigger if exists message_reactions_guard on public.message_reactions;
create trigger message_reactions_guard before insert on public.message_reactions for each row execute function public.react_guard();
drop trigger if exists chat_files_guard on public.chat_files;
create trigger chat_files_guard before insert on public.chat_files for each row execute function public.file_guard();
create or replace function public.card_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  new.created_at := now();
  new.title := left(btrim(new.title), 120);
  if (select count(*) from public.chat_cards where user_id = new.user_id and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'SLOW: compartiste mucho seguido, esperá unos minutos';
  end if;
  return new;
end $$;
drop trigger if exists chat_cards_guard on public.chat_cards;
create trigger chat_cards_guard before insert on public.chat_cards for each row execute function public.card_guard();
revoke all on function public.card_guard() from public, anon, authenticated; -- es de un trigger: nadie la llama

-- crear un grupo con gente de la mesa (quien lo crea queda adentro)
create or replace function public.chat_create(nm text, people uuid[]) returns uuid
  language plpgsql security definer set search_path = public as $$
declare cid uuid; t uuid := public.my_team();
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  nm := regexp_replace(btrim(coalesce(nm, '')), '\s+', ' ', 'g');
  if nm = '' or length(nm) > 40 then raise exception 'NAME: ponele un nombre al grupo (hasta 40 letras)'; end if;
  if (select count(*) from public.chats where created_by = auth.uid() and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'SLOW: muchos grupos nuevos, esperá un rato';
  end if;
  insert into public.chats (team_id, kind, name, created_by) values (t, 'group', nm, auth.uid()) returning id into cid;
  insert into public.chat_members (chat_id, user_id, added_by) values (cid, auth.uid(), auth.uid());
  insert into public.chat_members (chat_id, user_id, added_by)
    select cid, p.id, auth.uid() from public.profiles p
     where p.id = any(coalesce(people, '{}'::uuid[])) and p.team_id = t and p.active and p.id <> auth.uid()
    on conflict do nothing;
  return cid;
end $$;

-- sumar gente a un grupo (cualquiera que esté adentro)
create or replace function public.chat_add(cid uuid, people uuid[]) returns json
  language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from public.chats c where c.id = cid and c.kind = 'group' and c.team_id = public.my_team())
     or not exists (select 1 from public.chat_members where chat_id = cid and user_id = auth.uid()) then
    raise exception 'CHAT: no estás en ese grupo';
  end if;
  insert into public.chat_members (chat_id, user_id, added_by)
    select cid, p.id, auth.uid() from public.profiles p
     where p.id = any(coalesce(people, '{}'::uuid[])) and p.team_id = public.my_team() and p.active
    on conflict do nothing;
  get diagnostics n = row_count;
  return json_build_object('ok', true, 'added', n);
end $$;

-- salir de un grupo, o sacar a alguien (solo quien lo creó). Si queda vacío, se borra.
create or replace function public.chat_leave(cid uuid, uid uuid default null) returns json
  language plpgsql security definer set search_path = public as $$
declare c record; target uuid := coalesce(uid, auth.uid());
begin
  select * into c from public.chats where id = cid and team_id = public.my_team();
  if c.id is null or c.kind <> 'group' then raise exception 'CHAT: solo se puede salir de un grupo'; end if;
  if not exists (select 1 from public.chat_members where chat_id = cid and user_id = auth.uid()) then raise exception 'CHAT: no estás en ese grupo'; end if;
  if target <> auth.uid() and c.created_by is distinct from auth.uid() then raise exception 'CHAT: solo quien creó el grupo puede sacar gente'; end if;
  delete from public.chat_members where chat_id = cid and user_id = target;
  if not exists (select 1 from public.chat_members where chat_id = cid) then delete from public.chats where id = cid; end if;
  return json_build_object('ok', true);
end $$;

-- cambiarle el nombre a un grupo (cualquiera que esté adentro)
create or replace function public.chat_rename(cid uuid, nm text) returns json
  language plpgsql security definer set search_path = public as $$
begin
  nm := regexp_replace(btrim(coalesce(nm, '')), '\s+', ' ', 'g');
  if nm = '' or length(nm) > 40 then raise exception 'NAME: ponele un nombre al grupo (hasta 40 letras)'; end if;
  if not exists (select 1 from public.chats c join public.chat_members m on m.chat_id = c.id and m.user_id = auth.uid()
                  where c.id = cid and c.kind = 'group' and c.team_id = public.my_team()) then
    raise exception 'CHAT: no estás en ese grupo';
  end if;
  update public.chats set name = nm where id = cid;
  return json_build_object('ok', true);
end $$;

-- chat privado con alguien de la mesa (lo crea la primera vez)
create or replace function public.chat_dm(uid uuid) returns uuid
  language plpgsql security definer set search_path = public as $$
declare cid uuid; t uuid := public.my_team(); k text;
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if uid is null or uid = auth.uid() or not exists (select 1 from public.profiles where id = uid and team_id = t and active) then
    raise exception 'CHAT: esa persona no está en la mesa';
  end if;
  k := least(auth.uid()::text, uid::text) || ':' || greatest(auth.uid()::text, uid::text);
  select id into cid from public.chats where team_id = t and dm_key = k;
  if cid is null then
    begin
      insert into public.chats (team_id, kind, created_by, dm_key) values (t, 'dm', auth.uid(), k) returning id into cid;
    exception when unique_violation then
      select id into cid from public.chats where team_id = t and dm_key = k;
    end;
  end if;
  insert into public.chat_members (chat_id, user_id, added_by) values (cid, auth.uid(), auth.uid()), (cid, uid, auth.uid())
    on conflict do nothing;
  return cid;
end $$;

revoke all on function public.in_chat(uuid), public.chat_create(text, uuid[]), public.chat_add(uuid, uuid[]),
  public.chat_leave(uuid, uuid), public.chat_rename(uuid, text), public.chat_dm(uuid) from public, anon;
grant execute on function public.in_chat(uuid), public.chat_create(text, uuid[]), public.chat_add(uuid, uuid[]),
  public.chat_leave(uuid, uuid), public.chat_rename(uuid, text), public.chat_dm(uuid) to authenticated;

-- ---------- tareas ----------
-- ¿puedo ver esta tarea? (team leader y admin: todas; los demás: las que les mandaron o mandaron)
create or replace function public.can_see_task(tid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tasks t where t.id = tid and t.team_id = public.my_team()
    and (public.my_role() in ('admin', 'leader', 'director') or t.created_by = auth.uid()
         or exists (select 1 from public.task_people p where p.task_id = t.id and p.user_id = auth.uid()))) $$;

-- limpia una lista: sin vacíos ni repetidos, hasta 30 de 80 letras
create or replace function public._clean_list(a text[]) returns text[]
  language sql immutable set search_path = public as $$
  select coalesce(array_agg(v order by o), '{}') from (
    select distinct on (lower(v)) v, o from (
      select left(regexp_replace(btrim(x), '\s+', ' ', 'g'), 80) v, o from unnest(coalesce(a, '{}')) with ordinality u(x, o)) q
     where v <> '' order by lower(v), o) d $$;

-- mandar una tarea (team leader o admin). Sin gente elegida: a toda la mesa menos quien la manda.
drop function if exists public.task_create(text, text[], text[], date, date, text, text, date, uuid[]); -- sumó countries (2/12/2026)
create or replace function public.task_create(what text, campaigns text[] default '{}', affiliates text[] default '{}',
    dfrom date default null, dto date default null, st text default null, notes text default null, due date default null,
    people uuid[] default null, countries text[] default '{}') returns uuid
  language plpgsql security definer set search_path = public as $$
declare tid uuid; t uuid := public.my_team(); c text[] := public._clean_list(campaigns); a text[] := public._clean_list(affiliates);
  k text[] := public._clean_list(countries); n int;
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'TASK: solo el team leader manda tareas'; end if;
  what := regexp_replace(btrim(coalesce(what, '')), '\s+', ' ', 'g');
  if what = '' or length(what) > 120 then raise exception 'TASK: escribí qué hay que hacer (hasta 120 letras)'; end if;
  if array_length(c, 1) > 30 or array_length(a, 1) > 30 then raise exception 'TASK: hasta 30 campañas y 30 afiliadores'; end if;
  if array_length(k, 1) > 12 then raise exception 'TASK: hasta 12 países'; end if;
  if dfrom is not null and dto is not null and dfrom > dto then raise exception 'TASK: la fecha desde es después de la fecha hasta'; end if;
  if (select count(*) from public.tasks where created_by = auth.uid() and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'SLOW: muchas tareas en la última hora, esperá un rato';
  end if;
  insert into public.tasks (team_id, created_by, what, campaigns, affiliates, countries, date_from, date_to, status, notes, due)
  values (t, auth.uid(), what, c, a, k, dfrom, dto, nullif(left(btrim(coalesce(st, '')), 60), ''), nullif(left(btrim(coalesce(notes, '')), 2000), ''), due)
  returning id into tid;
  insert into public.task_people (task_id, user_id)
    select tid, p.id from public.profiles p
     where p.team_id = t and p.active and p.login is not null
       and (case when people is null or cardinality(people) = 0 then p.id <> auth.uid() else p.id = any(people) end);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'TASK: elegí al menos a una persona de la mesa'; end if;
  return tid;
end $$;

-- marcar (o desmarcar) como hecha una tarea mía
create or replace function public.task_done(tid uuid, done boolean default true) returns json
  language plpgsql security definer set search_path = public as $$
begin
  update public.task_people p set done_at = case when done then coalesce(p.done_at, now()) else null end
   where p.task_id = tid and p.user_id = auth.uid()
     and exists (select 1 from public.tasks t where t.id = tid and t.team_id = public.my_team());
  if not found then raise exception 'TASK: esa tarea no es para vos'; end if;
  return json_build_object('ok', true);
end $$;

-- el team leader ve los días de cada uno (faltas, días laborables y libres), sin nada del sueldo
create or replace function public.team_days() returns table (user_id uuid, faltas jsonb, laborables jsonb, libres jsonb)
  language sql stable security definer set search_path = public as $$
  select s.user_id, coalesce(s.cfg->'faltas', '[]'::jsonb), s.cfg->'laborables', s.cfg->'libres'
    from public.settings s join public.profiles p on p.id = s.user_id
   where p.team_id = public.my_team() and public.my_role() in ('admin', 'leader', 'director') $$;
revoke all on function public.team_days() from public, anon;
grant execute on function public.team_days() to authenticated;

revoke all on function public.can_see_task(uuid), public._clean_list(text[]),
  public.task_create(text, text[], text[], date, date, text, text, date, uuid[], text[]), public.task_done(uuid, boolean) from public, anon;
grant execute on function public.can_see_task(uuid), public.task_create(text, text[], text[], date, date, text, text, date, uuid[], text[]),
  public.task_done(uuid, boolean) to authenticated;

-- Solo el administrador cambia roles, mesa o si alguien sigue activo. La cuenta y el PIN no se tocan desde la app.
-- (Sin "security definer": así sabe si el cambio viene de la app o de las funciones de arriba.)
create or replace function public.guard_profile() returns trigger
  language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if new.login is distinct from old.login or new.pin_set is distinct from old.pin_set or new.id is distinct from old.id or new.former is distinct from old.former then
    raise exception 'Eso no se puede cambiar desde la app';
  end if;
  if (new.role is distinct from old.role or new.team_id is distinct from old.team_id or new.active is distinct from old.active)
     and coalesce(public.my_role(), '') <> 'admin' then
    raise exception 'Solo el administrador puede cambiar roles o dar de baja';
  end if;
  if new.id = auth.uid() and (new.role <> 'admin' or not new.active) and old.role = 'admin'
     and not exists (select 1 from public.profiles where team_id = old.team_id and role = 'admin' and active and id <> old.id) then
    raise exception 'Tiene que quedar al menos un administrador';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile();

-- ---------- reglas de acceso (RLS) ----------
alter table public.teams       enable row level security;
alter table public.profiles    enable row level security;
alter table public.sales       enable row level security;
alter table public.settings    enable row level security;
alter table public.adjustments enable row level security;
alter table public.agenda      enable row level security;
alter table public.shifts      enable row level security;
alter table public.snippets    enable row level security;
alter table public.leads       enable row level security;
alter table public.pings       enable row level security;
alter table public.chats        enable row level security;
alter table public.chat_members enable row level security;
alter table public.messages     enable row level security;
alter table public.chat_reads   enable row level security;
alter table public.tasks        enable row level security;
alter table public.task_people  enable row level security;
alter table public.targets      enable row level security;
alter table public.chat_files   enable row level security;
alter table public.chat_cards   enable row level security;
alter table public.avatars      enable row level security;
alter table public.message_reactions enable row level security;
alter table public.user_targets enable row level security;

drop policy if exists team_read on public.teams;
create policy team_read on public.teams for select to authenticated using (id = (select public.my_team()));
drop policy if exists team_admin on public.teams;
create policy team_admin on public.teams for update to authenticated using (id = (select public.my_team()) and (select public.my_role()) = 'admin');

drop policy if exists prof_read on public.profiles;
create policy prof_read on public.profiles for select to authenticated using (id = (select auth.uid()) or team_id = (select public.my_team()));
drop policy if exists prof_update on public.profiles;
create policy prof_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (team_id = (select public.my_team()) and (select public.my_role()) = 'admin'));

drop policy if exists sales_read on public.sales;
create policy sales_read on public.sales for select to authenticated using (team_id = (select public.my_team()));
drop policy if exists sales_insert on public.sales;
create policy sales_insert on public.sales for insert to authenticated with check (team_id = (select public.my_team())
  and (user_id = (select auth.uid()) or ((select public.my_role()) in ('admin','leader') and public.in_my_team(user_id)))); -- el team leader carga para la mesa
drop policy if exists sales_update on public.sales;
create policy sales_update on public.sales for update to authenticated
  using (team_id = (select public.my_team()) and (user_id = (select auth.uid()) or (select public.my_role()) in ('admin','leader')))
  with check (team_id = (select public.my_team()) and (user_id = (select auth.uid()) or ((select public.my_role()) in ('admin','leader') and public.in_my_team(user_id))));
drop policy if exists sales_delete on public.sales;
create policy sales_delete on public.sales for delete to authenticated
  using (team_id = (select public.my_team()) and (user_id = (select auth.uid()) or (select public.my_role()) in ('admin','leader')));

drop policy if exists own_settings on public.settings;
create policy own_settings on public.settings for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists own_adjustments on public.adjustments;
create policy own_adjustments on public.adjustments for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists own_agenda on public.agenda;
create policy own_agenda on public.agenda for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists own_shifts on public.shifts;
create policy own_shifts on public.shifts for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- el team leader (y el admin) ven la agenda, los turnos y los "sin detalle" de toda la mesa (solo leer; el sueldo no)
drop policy if exists lead_agenda on public.agenda;
create policy lead_agenda on public.agenda for select to authenticated using ((select public.my_role()) in ('admin','leader','director') and public.in_my_team(user_id)); -- el director lee para la ficha (17/12/2026)
drop policy if exists lead_shifts on public.shifts;
create policy lead_shifts on public.shifts for select to authenticated using ((select public.my_role()) in ('admin','leader','director') and public.in_my_team(user_id)); -- el director lee para la ficha (17/12/2026)
drop policy if exists lead_adjustments on public.adjustments;
create policy lead_adjustments on public.adjustments for select to authenticated using ((select public.my_role()) in ('admin','leader','director') and public.in_my_team(user_id)); -- el director lee para la ficha (17/12/2026)
drop policy if exists targets_read on public.targets;
create policy targets_read on public.targets for select to authenticated using (team_id = (select public.my_team()));
drop policy if exists targets_write on public.targets;
create policy targets_write on public.targets for all to authenticated
  using (team_id = (select public.my_team()) and (select public.my_role()) in ('admin','leader'))
  with check (team_id = (select public.my_team()) and (select public.my_role()) in ('admin','leader'));

drop policy if exists snip_read on public.snippets;
create policy snip_read on public.snippets for select to authenticated using (user_id = (select auth.uid()) or ((shared or global) and team_id = (select public.my_team())));
drop policy if exists snip_insert on public.snippets;
create policy snip_insert on public.snippets for insert to authenticated
  with check (user_id = (select auth.uid()) and team_id = (select public.my_team()) and (not global or (select public.my_role()) = 'admin'));
drop policy if exists snip_update on public.snippets;
create policy snip_update on public.snippets for update to authenticated   -- los globales, solo el admin
  using ((user_id = (select auth.uid()) and not global) or (team_id = (select public.my_team()) and (select public.my_role()) = 'admin' and (global or shared))
         or (shared and not global and team_id = (select public.my_team()) and (select public.my_role()) = 'leader'))
  with check (team_id = (select public.my_team()) and (not global or (select public.my_role()) = 'admin'));
drop policy if exists snip_delete on public.snippets;
create policy snip_delete on public.snippets for delete to authenticated
  using ((user_id = (select auth.uid()) and not global) or (team_id = (select public.my_team()) and (select public.my_role()) = 'admin' and (global or shared))
         or (shared and not global and team_id = (select public.my_team()) and (select public.my_role()) = 'leader'));

-- tareas: se ven si te las mandaron (team leader y admin ven todas); se crean y marcan con las funciones
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated using (team_id = (select public.my_team()) and public.can_see_task(id));
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (team_id = (select public.my_team()) and (created_by = (select auth.uid()) or (select public.my_role()) = 'admin'));
drop policy if exists task_people_read on public.task_people;
create policy task_people_read on public.task_people for select to authenticated using (public.can_see_task(task_id));

drop policy if exists leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated using (team_id = (select public.my_team()));
drop policy if exists leads_insert on public.leads;
create policy leads_insert on public.leads for insert to authenticated with check (team_id = (select public.my_team()) and user_id = (select auth.uid()));
drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update to authenticated
  using (team_id = (select public.my_team()) and (user_id = (select auth.uid()) or (select public.my_role()) in ('admin','leader')))
  with check (team_id = (select public.my_team()));
drop policy if exists leads_delete on public.leads;
create policy leads_delete on public.leads for delete to authenticated
  using (team_id = (select public.my_team()) and (user_id = (select auth.uid()) or (select public.my_role()) in ('admin','leader')));

drop policy if exists pings_read on public.pings;
create policy pings_read on public.pings for select to authenticated
  using (team_id = (select public.my_team()) and (to_id is null or to_id = (select auth.uid()) or from_id = (select auth.uid())));
drop policy if exists pings_insert on public.pings;
create policy pings_insert on public.pings for insert to authenticated
  with check (team_id = (select public.my_team()) and from_id = (select auth.uid()) and (to_id is null or (to_id <> (select auth.uid()) and public.in_my_team(to_id))));
drop policy if exists pings_delete on public.pings;
create policy pings_delete on public.pings for delete to authenticated using (from_id = (select auth.uid()));

-- El chat viejo de quien se cambió de mesa (el dueño, 1/12/2026: Melany Go pasó a Team Martín "con el chat viejo y todo"):
-- chat_archive = de qué mesa y hasta cuándo. Lee los chats de esa mesa donde estaba (y el de toda la mesa) hasta esa hora; no escribe nada.
-- as_user = su cuenta de esa mesa, si tiene una nueva (Melany: la vieja queda en Matías con sus ventas); sus mensajes de ahí son "míos".
create table if not exists public.chat_archive (
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  until timestamptz not null default now(),
  primary key (user_id, team_id)
);
alter table public.chat_archive add column if not exists as_user uuid references public.profiles(id) on delete cascade;
alter table public.chat_archive enable row level security;
drop policy if exists chat_archive_own on public.chat_archive;
create policy chat_archive_own on public.chat_archive for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.chat_archive from authenticated;
create or replace function public.chat_old_until(cid uuid) returns timestamptz
  language sql stable security definer set search_path = public as $$
  select a.until from public.chats c join public.chat_archive a on a.team_id = c.team_id and a.user_id = auth.uid()
   where c.id = cid and c.team_id is distinct from public.my_team()
     and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = coalesce(a.as_user, auth.uid()))) $$;
-- los nombres de la gente de esos chats (sin nada más) y de qué mesa eran
create or replace function public.chat_archive_info() returns json
  language sql stable security definer set search_path = public as $$
  select json_build_object(
    'teams', coalesce((select json_agg(json_build_object('id', t.id, 'name', t.name, 'until', a.until, 'as_user', a.as_user)) from public.chat_archive a join public.teams t on t.id = a.team_id where a.user_id = auth.uid()), '[]'::json),
    'people', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'team_id', p.team_id, 'active', p.active)) from public.profiles p
       where p.team_id in (select a.team_id from public.chat_archive a where a.user_id = auth.uid())
          or p.id in (select m.user_id from public.chat_members m where public.chat_old_until(m.chat_id) is not null)), '[]'::json)) $$;
revoke all on function public.chat_old_until(uuid) from public, anon;
grant execute on function public.chat_old_until(uuid) to authenticated;
revoke all on function public.chat_archive_info() from public, anon;
grant execute on function public.chat_archive_info() to authenticated;

-- Permisos rápidos del chat (7/12/2026): in_chat(chat_id) y chat_old_until(chat_id) se evaluaban fila por fila (los mensajes tardaban hasta
-- 1,6 s y chats/chat_members ~50 ms por pedido). my_chats() arma la lista de mis chats una vez por consulta; has_archive() dice si tengo
-- (se vuelve a definir al final, con el chat de todo el piso: buscar "todas las mesas se ven entre sí")
-- chats de otra mesa guardados (casi nadie: solo quien cambió de mesa) y, si no, ni se mira el archivo. Lo que cada uno ve no cambia.
create or replace function public.my_chats() returns setof uuid
  language sql stable security definer set search_path = public as $$
  select c.id from public.chats c where coalesce(public.my_role(), '') <> 'director' and c.team_id = public.my_team()
    and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid())) $$;
create or replace function public.has_archive() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_archive a where a.user_id = auth.uid()) $$;
revoke all on function public.my_chats(), public.has_archive() from public, anon;
grant execute on function public.my_chats(), public.has_archive() to authenticated;

-- chat: se lee y se escribe donde estás; grupos y privados se arman con las funciones de arriba
drop policy if exists chats_read on public.chats;
create policy chats_read on public.chats for select to authenticated using ((team_id = (select public.my_team()) and id in (select public.my_chats())) or ((select public.has_archive()) and public.chat_old_until(id) is not null));
drop policy if exists chat_members_read on public.chat_members;
create policy chat_members_read on public.chat_members for select to authenticated using (chat_id in (select public.my_chats()) or ((select public.has_archive()) and public.chat_old_until(chat_id) is not null));
-- Quien entra a la mesa no ve el historial del chat (el dueño, 1/12/2026: Alejandro Ru pasó a la mesa): profiles.chat_since = desde cuándo ve mensajes.
-- add_member lo pone en el momento de crear la cuenta; null = ve todo (la gente de siempre).
alter table public.profiles add column if not exists chat_since timestamptz;
create or replace function public.chat_since() returns timestamptz
  language sql stable security definer set search_path = public as $$
  select coalesce((select p.chat_since from public.profiles p where p.id = auth.uid()), '-infinity'::timestamptz) $$;
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated using ((chat_id in (select public.my_chats()) and created_at >= (select public.chat_since())) or ((select public.has_archive()) and created_at < public.chat_old_until(chat_id)));
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated with check (user_id = (select auth.uid()) and public.in_chat(chat_id));
drop policy if exists ut_read on public.user_targets;
create policy ut_read on public.user_targets for select to authenticated
  using (user_id = (select auth.uid()) or ((select public.my_role()) in ('admin','leader') and public.in_my_team(user_id)));
drop policy if exists ut_write on public.user_targets;
create policy ut_write on public.user_targets for all to authenticated
  using ((select public.my_role()) in ('admin','leader') and public.in_my_team(user_id))
  with check ((select public.my_role()) in ('admin','leader') and public.in_my_team(user_id));
drop policy if exists reactions_read on public.message_reactions;
create policy reactions_read on public.message_reactions for select to authenticated using (chat_id in (select public.my_chats()) or ((select public.has_archive()) and public.chat_old_until(chat_id) is not null));
drop policy if exists reactions_insert on public.message_reactions;
create policy reactions_insert on public.message_reactions for insert to authenticated with check (user_id = (select auth.uid()) and public.in_chat(chat_id));
drop policy if exists reactions_delete on public.message_reactions;
create policy reactions_delete on public.message_reactions for delete to authenticated using (user_id = (select auth.uid()));
drop policy if exists avatars_read on public.avatars;
create policy avatars_read on public.avatars for select to authenticated using (public.in_my_team(user_id));
drop policy if exists avatars_own on public.avatars;
create policy avatars_own on public.avatars for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists files_read on public.chat_files;
create policy files_read on public.chat_files for select to authenticated using (public.in_chat(chat_id) or public.chat_old_until(chat_id) is not null);
drop policy if exists files_insert on public.chat_files;
create policy files_insert on public.chat_files for insert to authenticated with check (user_id = (select auth.uid()) and public.in_chat(chat_id));
drop policy if exists files_delete on public.chat_files;
create policy files_delete on public.chat_files for delete to authenticated using (user_id = (select auth.uid()));
drop policy if exists cards_read on public.chat_cards;
create policy cards_read on public.chat_cards for select to authenticated using (public.in_chat(chat_id) or public.chat_old_until(chat_id) is not null);
drop policy if exists cards_insert on public.chat_cards;
create policy cards_insert on public.chat_cards for insert to authenticated with check (user_id = (select auth.uid()) and public.in_chat(chat_id));
drop policy if exists cards_delete on public.chat_cards;
create policy cards_delete on public.chat_cards for delete to authenticated using (user_id = (select auth.uid()));
drop policy if exists messages_delete on public.messages;
create policy messages_delete on public.messages for delete to authenticated using (user_id = (select auth.uid()));
drop policy if exists chat_reads_own on public.chat_reads;
create policy chat_reads_own on public.chat_reads for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.in_chat(chat_id));

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.sales, public.settings, public.adjustments, public.agenda, public.shifts, public.snippets, public.leads to authenticated;
grant select, update on public.teams, public.profiles to authenticated;
grant select, insert, delete on public.pings to authenticated;
revoke update on public.pings from authenticated;
grant select on public.chats, public.chat_members to authenticated;
revoke insert, update, delete on public.chats, public.chat_members from authenticated;
grant select, insert, delete, update on public.messages to authenticated; -- update: solo el propio texto y hasta 1 minuto (messages_update + msg_edit_guard)
grant select, insert, delete on public.chat_files to authenticated;
revoke update on public.chat_files from authenticated;
revoke all on public.chat_files from anon;
grant select, insert, delete on public.chat_cards to authenticated;
revoke update on public.chat_cards from authenticated;
revoke all on public.chat_cards from anon;
grant select, insert, update, delete on public.avatars to authenticated;
grant select, insert, delete on public.message_reactions to authenticated;
grant select, insert, update, delete on public.user_targets to authenticated;
revoke all on public.user_targets from anon;
revoke update on public.message_reactions from authenticated;
revoke all on public.message_reactions from anon;
revoke all on public.avatars from anon;
grant select, insert, update, delete on public.chat_reads to authenticated;
revoke all on public.chats, public.chat_members, public.messages, public.chat_reads from anon;
grant select, delete on public.tasks to authenticated;
revoke insert, update on public.tasks from authenticated;
grant select on public.task_people to authenticated;
revoke insert, update, delete on public.task_people from authenticated;
revoke all on public.tasks, public.task_people from anon;
grant select, insert, update, delete on public.targets to authenticated;
revoke all on public.targets from anon;
grant execute on function public.my_team(), public.my_role() to authenticated;
-- las funciones internas no se llaman desde la app sin sesión
revoke execute on function public.my_team(), public.my_role() from public, anon;
revoke execute on function public.handle_new_user(), public.guard_profile(), public.touch(), public.ping_guard(), public.msg_guard(), public.msg_gone(), public.file_guard(), public.avatar_guard(), public.react_guard() from public, anon, authenticated;

-- ---------- clientes del CRM: todos los que se ven, con su status (no solo los new) ----------
-- La extensión manda cada fila que ve en cualquier pestaña del CRM; se guarda la última foto y cada cambio de status.
-- Se escribe solo con crm_seen() (así cualquiera actualiza un cliente que vio primero otro). Fuera del tiempo real: son muchas filas.
-- el horario de cada mesa (15/12/2026: Toty trabaja hasta las 00:00): en minutos desde las 0:00, lunes a viernes. La extensión no toca el CRM
-- fuera de él; la mesa de siempre, 9:00–17:30.
alter table public.teams add column if not exists hours_from smallint not null default 540;
alter table public.teams add column if not exists hours_to smallint not null default 1050;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'teams_hours_ok') then
    alter table public.teams add constraint teams_hours_ok check (hours_from >= 0 and hours_to <= 1440 and hours_from < hours_to);
  end if;
end $$;
alter table public.teams add column if not exists queue_cap integer not null default 60; -- grupo 3 de la cola: hasta cuántos se llaman todos

create table if not exists public.crm_clients (
  team_id       uuid not null default public.my_team() references public.teams(id),
  brand         text not null,
  client_id     text not null,
  name          text,
  country       text,
  reg           text,                -- 'AAAA-MM-DD HH:MM' como lo muestra el CRM (igual que sales.reg)
  status        text,                -- tal como lo escribe el CRM
  status_group  text not null default 'otro',
  crm_agent     text,
  camp          text,
  aff           text,
  first_seen    timestamptz not null default now(),
  first_seen_by uuid references public.profiles(id) on delete set null,
  last_seen     timestamptz not null default now(),
  last_seen_by  uuid references public.profiles(id) on delete set null,
  status_since  timestamptz not null default now(),  -- la primera vez que se vio en este status
  primary key (team_id, brand, client_id)
);
create index if not exists crm_clients_grp on public.crm_clients (team_id, status_group);
create index if not exists crm_clients_reg on public.crm_clients (team_id, reg);
create index if not exists crm_clients_seen on public.crm_clients (team_id, first_seen);
create index if not exists crm_clients_camp on public.crm_clients (team_id, camp);
alter table public.crm_clients add column if not exists last_call text; -- "Last Communication Time" del CRM (AAAA-MM-DD HH:MM)
alter table public.crm_clients add column if not exists note text;      -- "Last Note" del CRM
alter table public.crm_clients add column if not exists ftd_at text;    -- "Time of FTD" del CRM (AAAA-MM-DD HH:MM): ya depositó
alter table public.crm_clients add column if not exists desk text;      -- "Sales Desk" del CRM
-- el primero que lo llamó (el Sales Rep cuando se lo vio contactado por primera vez): a ese le suma la conversión del new
alter table public.crm_clients add column if not exists first_agent text;
alter table public.crm_clients add column if not exists first_call_at timestamptz;
-- un Talking que desapareció de la lista que se actualiza: ya cambió de status en el CRM (cuál, se sabe cuando aparezca en otra pestaña)
alter table public.crm_clients add column if not exists left_new_at timestamptz;
  -- gone_at: ya no está en la lista de leads de la mesa (lo pone y lo saca solo roster_fin, 9/12/2026)
alter table public.crm_clients add column if not exists gone_at timestamptz;
create table if not exists public.crm_status_log ( -- cada cambio de status que se vio (no la hora exacta del cambio en el CRM)
  id         bigserial primary key,
  team_id    uuid not null references public.teams(id),
  brand      text not null,
  client_id  text not null,
  old_status text,
  new_status text,
  new_group  text,
  seen_at    timestamptz not null default now(),
  seen_by    uuid references public.profiles(id) on delete set null
);
create index if not exists crm_status_log_cl on public.crm_status_log (team_id, client_id, seen_at);
-- rotaciones: cada cambio de agente (Sales Rep) que se vio en el CRM
create table if not exists public.crm_agent_log (
  id         bigserial primary key,
  team_id    uuid not null references public.teams(id),
  brand      text not null,
  client_id  text not null,
  old_agent  text,
  new_agent  text,
  status     text,
  seen_at    timestamptz not null default now(),
  seen_by    uuid references public.profiles(id) on delete set null
);
create index if not exists crm_agent_log_cl on public.crm_agent_log (team_id, client_id, seen_at);
create index if not exists crm_agent_log_at on public.crm_agent_log (team_id, seen_at);
create table if not exists public.crm_status_map ( -- status que el admin clasificó a mano
  team_id    uuid not null references public.teams(id),
  status_key text not null,
  grp        text not null check (grp in ('new','na','callback','call_again','hang_up','low_potential','not_interested','pending','failed','ftd','dnc','invalid','crm','otro')),
  primary key (team_id, status_key)
);

alter table public.crm_status_map drop constraint if exists crm_status_map_grp_check;
alter table public.crm_status_map add constraint crm_status_map_grp_check check (grp in ('new','na','callback','call_again','hang_up','low_potential','not_interested','pending','failed','ftd','dnc','invalid','crm','otro'));

create or replace function public.crm_key(st text) returns text language sql immutable set search_path = ''
  as $$ select lower(regexp_replace(coalesce(st, ''), '[^A-Za-z0-9]', '', 'g')) $$;
create or replace function public._clip(v text, n integer) returns text language sql immutable set search_path = ''
  as $$ select nullif(left(btrim(regexp_replace(coalesce(v, ''), '\s+', ' ', 'g')), n), '') $$;
-- lo que no es un status de venta: el de registro (Full Registration) o el de una transacción (Success, Failure, TimeOut, Approved…).
-- Algunas pestañas del CRM tienen una columna "Status" que es eso: no le cambia el status a nadie (si no, el cliente va y viene)
create or replace function public.crm_not_sales(st text) returns boolean language sql immutable set search_path = ''
  as $$ select public.crm_key(st) in ('fullregistration', 'partialregistration', 'registration', 'registered', 'success', 'successful', 'failure', 'failed',
    'timeout', 'approved', 'rejected', 'canceled', 'cancelled', 'pending', 'processing', 'completed', 'error', 'active', 'inactive', 'verified', 'unverified') $$;
-- el CRM en español dice lo mismo con otro nombre: se guarda con el de la tabla de la mesa (si no, cambia de status sin cambiar)
create or replace function public.crm_canon(st text) returns text language sql immutable set search_path = ''
  as $$ select case public.crm_key(st)
    when 'nuevo' then 'New' when 'hablando' then 'Talking' when 'llamardenuevo' then 'Call Again' when 'volverallamar' then 'Call Again'
    when 'sinrespuesta' then 'No Answer' when 'nocontesta' then 'No Answer' when 'colgo' then 'Hang Up' when 'nointeresado' then 'Not Interested'
    when 'bajopotencial' then 'Low Potential' when 'nollamar' then 'Do Not Call' when 'numeroinvalido' then 'Invalid Number' when 'pagopendiente' then 'Pending Payment'
    else st end $$;
-- grupo de cada status: new · na (No Answer, NA - DAY2…DAY5, NA-2…) · call_again · hang_up · low_potential · not_interested · dnc (Do Not Call) · otro
create or replace function public.crm_group(st text, t uuid) returns text
  language plpgsql stable security definer set search_path = public as $$
declare k text := public.crm_key(st); g text;
begin
  if k = '' then return 'otro'; end if;
  select grp into g from public.crm_status_map where team_id = t and status_key = k;
  if g is not null then return g; end if;
  select grp into g from public.crm_status_map where status_key = k limit 1; -- la tabla de status es de la empresa: sirve la de cualquier mesa
  if g is not null then return g; end if;
  return case
    -- la tabla de status de la mesa: Talking es el new en llamada; CallBack tiene cita; POTENTIAL NO KYC es el Call Again viejo
    when k like 'new%' or k = 'talking' then 'new'
    when k in ('na', 'noanswer', 'noresponse') or k ~ '^(na|noanswer)(day)?[0-9]{1,2}$' then 'na'
    when k = 'callback' then 'callback'
    when k in ('callagain', 'callagainlater', 'potentialnokyc') then 'call_again'
    when k in ('hangup', 'hungup') then 'hang_up'
    when k in ('lowpotential', 'lowpotencial') then 'low_potential'
    when k = 'notinterested' then 'not_interested'
    when k = 'pendingpayment' then 'pending'
    when k in ('faileddeposit', 'bankblock', 'declined') then 'failed'
    when k = 'ftd' then 'ftd'
    when k in ('donotcall', 'dnc', 'dontcall') then 'dnc'
    when k = 'invalidnumber' or k like 'languagebarrier%' then 'invalid'
    when k in ('reassign', 'reshuffle', 'test', 'fake', 'duplicate') then 'crm'
    else 'otro' end;
end $$;

-- lo que vio la extensión (hasta 500 filas). Nuevo rumbo (el dueño, 24/11/2026): Vitalis es solo news y FTDs.
-- Se guardan los New y Talking (la lista de news del CRM) y el FTD; cualquier otro status solo dice que el cliente dejó de ser new
-- (left_new_at) y no se guarda. "Los new solo son new una vez": el que dejó New no vuelve, aunque el CRM lo ponga otra vez ahí.
create or replace function public.crm_seen(rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team();
  r jsonb; cid text; br text; st text; g text; rg text; lc text; nt text; fa text; ag text; hit boolean; ajeno boolean; cur record;
  n_new integer := 0; n_chg integer := 0; n_bad integer := 0; n_aj integer := 0; fresh text[] := '{}';
  mesa text[]; hl integer;
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  -- la mesa en el CRM: los nombres (y `crm_name`) de los activos; un new de otro agente es de otra mesa (27/11/2026: las pestañas del team leader
  -- listan los news de todo el piso y Vitalis se llenaba de clientes ajenos "sin agente" y "sin gestionar")
  -- sin acentos ni mayúsculas: en el CRM figura "Sofia Ar" y el perfil es "Sofía Ar" (27/11/2026: sus news quedaban afuera como ajenos)
  select coalesce(array_agg(translate(lower(x), 'áéíóúüñ', 'aeiouun')), '{}') into mesa from (
    select name from public.profiles where team_id = t and active union select crm_name from public.profiles where team_id = t and active and crm_name is not null) z(x);
  if rows is null or jsonb_typeof(rows) <> 'array' then raise exception 'BAD: se esperaba una lista'; end if;
  if jsonb_array_length(rows) > 500 then raise exception 'TOO_MANY: de a 500'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    cid := public._clip(r->>'id', 60);
    if cid is null then continue; end if;
    br := coalesce(public._clip(r->>'brand', 40), 'Novara Markets');
    if coalesce(r->>'gone', '') in ('1', 'true') then -- desapareció de la lista de news: dejó de ser new
      update public.crm_clients set left_new_at = now()
        where team_id = t and brand = br and client_id = cid and status_group = 'new' and left_new_at is null;
      if found then n_chg := n_chg + 1; end if;
      continue;
    end if;
    st := public.crm_canon(public._clip(r->>'status', 60));
    if public.crm_not_sales(st) then st := null; end if; -- la columna "Status" de registro o de una transacción: no es su status
    rg := public._clip(r->>'reg', 16);
    if rg is not null and (rg !~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' or left(rg, 10) > to_char((now() at time zone 'America/Montevideo') + interval '1 day', 'YYYY-MM-DD')) then rg := null; end if;
    lc := public._clip(r->>'call', 16);
    if lc is not null and (lc !~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$' or left(lc, 10) > to_char((now() at time zone 'America/Montevideo') + interval '1 day', 'YYYY-MM-DD')) then lc := null; end if;
    nt := public._clip(r->>'note', 200);
    fa := public._clip(r->>'ftd', 16);
    if fa is not null and (fa !~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' or left(fa, 10) > to_char((now() at time zone 'America/Montevideo') + interval '1 day', 'YYYY-MM-DD')) then fa := null; end if;
    ag := public._clip(r->>'agent', 80);
    g := public.crm_group(st, t);
    if fa is not null and st is null then st := 'FTD'; g := 'ftd'; end if; -- la lista de depósitos: el cliente ya depositó
    ajeno := ag is not null and ag <> '' and not (translate(lower(ag), 'áéíóúüñ', 'aeiouun') = any(mesa));
    select * into cur from public.crm_clients where team_id = t and brand = br and client_id = cid for update;
    if ajeno and g = 'new' then -- un new de un agente de otra mesa
      if not found then n_aj := n_aj + 1; continue; end if; -- no entra
      if cur.status_group = 'new' and cur.left_new_at is null then -- era de la mesa y lo rotaron afuera: dejó de ser new para nosotros
        update public.crm_clients set left_new_at = now(), last_seen = now(), last_seen_by = auth.uid(), crm_agent = ag where team_id = t and brand = br and client_id = cid;
        insert into public.crm_agent_log (team_id, brand, client_id, old_agent, new_agent, status, seen_by) values (t, br, cid, cur.crm_agent, ag, coalesce(st, cur.status), auth.uid());
        n_chg := n_chg + 1; continue;
      end if;
    end if;
    if st is not null and g not in ('new', 'ftd') then -- otro status: no se guarda; solo dice que ya no es new
      if found and cur.status_group = 'new' and cur.left_new_at is null then
        update public.crm_clients set left_new_at = now(), last_seen = now(), last_seen_by = auth.uid(), crm_agent = coalesce(ag, crm_agent), last_call = coalesce(lc, last_call),
          first_agent = coalesce(first_agent, ag, crm_agent), first_call_at = coalesce(first_call_at, case when coalesce(ag, crm_agent) is not null then now() end) -- ya lo llamaron: la conversión es de ese
          where team_id = t and brand = br and client_id = cid;
        n_chg := n_chg + 1;
      end if;
      continue;
    end if;
    if not found and st is null then continue; end if; -- sin status de venta y sin registro previo: nada que anotar
    -- "los new solo son new una vez": el que ya dejó New (otro status visto, o salió de la lista de news) no vuelve a New ni a Talking
    if found and st is not null and g = 'new' and (cur.status_group <> 'new' or cur.left_new_at is not null) then
      if cur.status_group = 'new' or cur.status_group = 'ftd' then st := null; else n_bad := n_bad + 1; continue; end if;
    end if;
    hit := public.crm_key(st) = 'talking' or lc is not null or g = 'ftd'; -- ya lo contactaron
    if not found then
      insert into public.crm_clients (team_id, brand, client_id, name, country, reg, status, status_group, crm_agent, camp, aff, last_call, note, ftd_at, desk, first_agent, first_seen_by, last_seen_by)
      values (t, br, cid, public._clip(r->>'name', 120), public._clip(r->>'country', 60), rg, st, g,
              ag, public._clip(r->>'camp', 120), public._clip(r->>'aff', 60), lc, nt, fa, public._clip(r->>'desk', 80), case when hit then ag end, auth.uid(), auth.uid())
      on conflict do nothing;
      insert into public.crm_status_log (team_id, brand, client_id, old_status, new_status, new_group, seen_by) values (t, br, cid, null, st, g, auth.uid());
      n_new := n_new + 1;
      if g = 'new' then fresh := fresh || cid; end if;
    else
      update public.crm_clients set
        name = coalesce(public._clip(r->>'name', 120), name),
        country = coalesce(public._clip(r->>'country', 60), country),
        reg = coalesce(rg, reg),
        crm_agent = coalesce(ag, crm_agent),
        camp = coalesce(public._clip(r->>'camp', 120), camp),
        aff = coalesce(public._clip(r->>'aff', 60), aff),
        last_call = coalesce(lc, last_call),
        note = coalesce(nt, note),
        ftd_at = coalesce(fa, ftd_at),
        desk = coalesce(public._clip(r->>'desk', 80), desk),
        first_agent = case when first_agent is null and hit then coalesce(ag, cur.crm_agent) else first_agent end,
        first_call_at = case when first_agent is null and hit and coalesce(ag, cur.crm_agent) is not null then now() else first_call_at end,
        status = coalesce(st, status),
        status_group = case when st is null then status_group else g end,
        status_since = case when st is not null and st is distinct from cur.status then now() else status_since end,
        last_seen = now(), last_seen_by = auth.uid()
      where team_id = t and brand = br and client_id = cid;
      if ag is not null and cur.crm_agent is not null and lower(ag) <> lower(cur.crm_agent) then -- lo rotaron
        insert into public.crm_agent_log (team_id, brand, client_id, old_agent, new_agent, status, seen_by) values (t, br, cid, cur.crm_agent, ag, coalesce(st, cur.status), auth.uid());
      end if;
      if st is not null and st is distinct from cur.status then
        insert into public.crm_status_log (team_id, brand, client_id, old_status, new_status, new_group, seen_by) values (t, br, cid, cur.status, st, g, auth.uid());
        n_chg := n_chg + 1;
      end if;
    end if;
  end loop;
  -- los que nadie vio en 1 h en horario (la pestaña que los tenía se cerró sin mandar `gone`) ya no están en la lista de news: dejaron de ser new
  hl := extract(hour from now() at time zone 'America/Montevideo')::integer * 60 + extract(minute from now() at time zone 'America/Montevideo')::integer;
  if hl >= (select hours_from from public.teams where id = t) + 60 and hl < (select hours_to from public.teams where id = t) + 90 and (select role from public.profiles where id = auth.uid()) in ('leader', 'admin') then
    update public.crm_clients set left_new_at = last_seen where team_id = t and status_group = 'new' and left_new_at is null and ftd_at is null and last_seen < now() - interval '1 hour';
  end if;
  return json_build_object('ok', true, 'new', n_new, 'changed', n_chg, 'bad', n_bad, 'ajenos', n_aj, 'fresh', to_json(fresh));
end $$;

-- la lista completa de news de la estación (27/11/2026): la pestaña de news del team leader manda todos los que ve; un New/Talking de la mesa
-- que no está en esa lista dejó de ser new (antes solo se infería por "desapareció de la pestaña", y con pestañas cerradas o listas largas no llegaba nunca).
-- Solo team leader y admin; los recién vistos (menos de 2 min) se perdonan por si la lista todavía no los trajo.
create or replace function public.crm_full(ids jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); n integer;
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if coalesce(public.my_role(), '') not in ('leader', 'admin') then raise exception 'Solo el team leader o el administrador'; end if;
  if ids is null or jsonb_typeof(ids) <> 'array' or jsonb_array_length(ids) = 0 or jsonb_array_length(ids) > 2000 then raise exception 'BAD: se esperaba una lista'; end if;
  update public.crm_clients c set left_new_at = now()
    where c.team_id = t and c.status_group = 'new' and c.left_new_at is null and c.ftd_at is null and c.first_seen < now() - interval '2 minutes'
      and not exists (select 1 from jsonb_array_elements(ids) x where public._clip(x->>'id', 60) = c.client_id and coalesce(public._clip(x->>'brand', 40), 'Novara Markets') = c.brand);
  get diagnostics n = row_count;
  return json_build_object('ok', true, 'gone', n);
end $$;
revoke all on function public.crm_full(jsonb) from public, anon;
grant execute on function public.crm_full(jsonb) to authenticated;

-- ---------- registro de accesos: exportaciones y cambios a ventas ajenas (lo ven team leader y admin) ----------
create table if not exists public.audit_log (
  id      bigserial primary key,
  team_id uuid not null references public.teams(id),
  user_id uuid references public.profiles(id) on delete set null,
  at      timestamptz not null default now(),
  action  text not null,
  detail  jsonb
);
create index if not exists audit_log_team_at on public.audit_log (team_id, at desc);
create or replace function public.audit_sales() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if; -- cambios hechos a mano en la base
  if tg_op = 'DELETE' and old.user_id <> auth.uid() then
    insert into public.audit_log (team_id, user_id, action, detail)
    values (old.team_id, auth.uid(), 'venta ajena borrada', jsonb_build_object('client_id', old.client_id, 'brand', old.brand, 'de', old.user_id, 'date', old.date));
  elsif tg_op = 'UPDATE' and (old.user_id <> auth.uid() or new.user_id <> old.user_id) then
    insert into public.audit_log (team_id, user_id, action, detail)
    values (new.team_id, auth.uid(), 'venta ajena editada', jsonb_build_object('client_id', new.client_id, 'brand', new.brand, 'de', old.user_id, 'a', new.user_id,
      'campos', (select coalesce(jsonb_agg(e.k), '[]'::jsonb) from jsonb_each(to_jsonb(new)) as e(k, v) where e.k not in ('updated_at', 'created_at') and to_jsonb(old) -> e.k is distinct from e.v)));
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists sales_audit on public.sales;
create trigger sales_audit after update or delete on public.sales for each row execute function public.audit_sales();
create or replace function public.audit_note(act text, detail jsonb default null) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team();
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if act not in ('exportó ventas', 'exportó respaldo', 'exportó clientes') then raise exception 'ACT: acción desconocida'; end if;
  insert into public.audit_log (team_id, user_id, action, detail) values (t, auth.uid(), act, detail);
  return json_build_object('ok', true);
end $$;

alter table public.crm_clients    enable row level security;
alter table public.crm_status_log enable row level security;
alter table public.crm_status_map enable row level security;
alter table public.audit_log      enable row level security;
drop policy if exists crm_clients_read on public.crm_clients;
create policy crm_clients_read on public.crm_clients for select to authenticated using (team_id = (select public.my_team()));
drop policy if exists crm_log_read on public.crm_status_log;
create policy crm_log_read on public.crm_status_log for select to authenticated using (team_id = (select public.my_team()));
drop policy if exists crm_agent_log_read on public.crm_agent_log;
create policy crm_agent_log_read on public.crm_agent_log for select to authenticated using (team_id = (select public.my_team()));
alter table public.crm_agent_log enable row level security;
drop policy if exists crm_map_read on public.crm_status_map;
create policy crm_map_read on public.crm_status_map for select to authenticated using (team_id = (select public.my_team()));
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (team_id = (select public.my_team()) and (select public.my_role()) in ('admin', 'leader'));
grant select on public.crm_clients, public.crm_status_log, public.crm_agent_log, public.crm_status_map, public.audit_log to authenticated;
revoke insert, update, delete, truncate on public.crm_clients, public.crm_status_log, public.crm_agent_log, public.crm_status_map, public.audit_log from authenticated;
revoke all on public.crm_clients, public.crm_status_log, public.crm_agent_log, public.crm_status_map, public.audit_log from anon;
revoke all on function public.crm_seen(jsonb), public.audit_note(text, jsonb) from public, anon;
grant execute on function public.crm_seen(jsonb), public.audit_note(text, jsonb) to authenticated;
revoke execute on function public.crm_group(text, uuid), public.audit_sales() from public, anon, authenticated;

-- ---------- banking: procesadores, sus métodos de pago y bancos con su flujo recomendado ----------
-- los métodos se repiten entre procesadores (por eso van aparte); países vacíos = todos
create table if not exists public.pay_methods (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  name       text not null check (length(btrim(name)) between 1 and 60),
  sort       integer not null default 0,
  created_at timestamptz not null default now(),
  unique (team_id, name)
);
create table if not exists public.processors (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null default public.my_team() references public.teams(id),
  name        text not null check (length(btrim(name)) between 1 and 60),
  countries   text[] not null default '{}',
  notes       text check (length(notes) <= 4000),
  status      text not null default 'ok' check (status in ('ok', 'falla')),
  status_note text check (length(status_note) <= 1000),
  status_at   timestamptz,
  status_by   uuid references public.profiles(id) on delete set null,
  active      boolean not null default true,
  sort        integer not null default 0,
  updated_at  timestamptz not null default now(),
  unique (team_id, name)
);
create table if not exists public.processor_methods (
  processor_id uuid not null references public.processors(id) on delete cascade,
  method_id    uuid not null references public.pay_methods(id) on delete cascade,
  team_id      uuid not null default public.my_team() references public.teams(id),
  countries    text[] not null default '{}', -- vacío: los del procesador
  status       text not null default 'ok' check (status in ('ok', 'falla')),
  status_note  text check (length(status_note) <= 1000),
  status_at    timestamptz,
  status_by    uuid references public.profiles(id) on delete set null,
  primary key (processor_id, method_id)
);
create table if not exists public.banks (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  name       text not null check (length(btrim(name)) between 1 and 80),
  country    text not null default '' check (length(country) <= 40),
  steps      jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 30),
  use_pm     jsonb not null default '[]' check (jsonb_typeof(use_pm) = 'array' and jsonb_array_length(use_pm) <= 20),   -- [{p: procesador|null, m: método|null}] recomendado
  avoid_pm   jsonb not null default '[]' check (jsonb_typeof(avoid_pm) = 'array' and jsonb_array_length(avoid_pm) <= 20), -- lo que no conviene
  notes      text check (length(notes) <= 4000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  unique (team_id, name, country)
);
-- cada falla o vuelta (avisa a toda la mesa en vivo); se escribe solo con pay_report()
create table if not exists public.pay_incidents (
  id           uuid primary key default gen_random_uuid(),
  team_id      uuid not null references public.teams(id),
  processor_id uuid not null references public.processors(id) on delete cascade,
  method_id    uuid references public.pay_methods(id) on delete set null,
  kind         text not null check (kind in ('falla', 'vuelve')),
  note         text check (length(note) <= 1000),
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists pay_incidents_at on public.pay_incidents (team_id, created_at desc);
-- fotos de procesadores, bancos y fallas (webp achicado por la app)
create table if not exists public.pay_files (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  ref_kind   text not null check (ref_kind in ('processor', 'bank', 'incident')),
  ref_id     uuid not null,
  mime       text not null check (mime in ('image/webp', 'image/jpeg', 'image/png')),
  data       text not null check (length(data) <= 1400000),
  w          integer, h integer,
  caption    text check (length(caption) <= 200),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists pay_files_ref on public.pay_files (team_id, ref_kind, ref_id);
-- nota de cada método en cada procesador (cómo se usa, qué pide…): se abre con la ⓘ de la tarjeta verde
alter table public.processor_methods add column if not exists note text check (length(note) <= 1000);
-- el paso anterior: cómo paga el cliente (efectivo, o digital: transferencia o tarjeta)
alter table public.pay_methods add column if not exists kind text check (kind in ('efectivo', 'transferencia', 'tarjeta'));
update public.pay_methods set kind = case
    when name ~* 'transf|spei|pse|khipu|wire' then 'transferencia'
    when name ~* 'tarjeta|card|cr[eé]dito|d[eé]bito|visa|master' then 'tarjeta'
    when name ~* 'efectivo|boleto|cash|oxxo|efecty|baloto|pagoefectivo|servipag' then 'efectivo' end
  where kind is null and name ~* 'transf|spei|pse|khipu|wire|tarjeta|card|cr[eé]dito|d[eé]bito|visa|master|efectivo|boleto|cash|oxxo|efecty|baloto|pagoefectivo|servipag';

create or replace function public.pay_editor() returns boolean language sql stable security definer set search_path = public
  as $$ select coalesce(public.my_role(), '') in ('admin', 'leader') $$;
-- reportar que un procesador (o uno de sus métodos) falla o volvió a andar
-- una falla puede ser en todos los países (fail_countries vacío) o solo en algunos
alter table public.processors add column if not exists fail_countries text[] not null default '{}';
alter table public.processor_methods add column if not exists fail_countries text[] not null default '{}';
alter table public.pay_incidents add column if not exists countries text[] not null default '{}'; -- a qué países tocó el aviso (vacío: todos)
drop function if exists public.pay_report(uuid, uuid, boolean, text);
create or replace function public.pay_report(pid uuid, mid uuid, falla boolean, note text default null, cs text[] default null) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team(); n text := nullif(left(btrim(coalesce(note, '')), 1000), ''); iid uuid;
  c text[] := coalesce((select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(cs, '{}')) x where btrim(x) <> ''), '{}');
  st text; fc text[]; scope text[]; nf text[]; nst text;
begin
  if not public.pay_editor() then raise exception 'Solo el administrador o el team leader'; end if;
  if not exists (select 1 from public.processors where id = pid and team_id = t) then raise exception 'PROC: no existe ese procesador'; end if;
  if mid is null then
    select status, fail_countries, countries into st, fc, scope from public.processors where id = pid;
  else
    select pm.status, pm.fail_countries, case when cardinality(pm.countries) > 0 then pm.countries else p.countries end into st, fc, scope
      from public.processor_methods pm join public.processors p on p.id = pm.processor_id where pm.processor_id = pid and pm.method_id = mid;
    if not found then raise exception 'METODO: ese procesador no tiene ese método'; end if;
  end if;
  if cardinality(scope) = 0 then scope := array['Colombia','México','Chile','Panamá','Guatemala','Costa Rica','Perú']; end if; -- sin países: los de la mesa
  if falla then
    nst := 'falla';
    if cardinality(c) = 0 or (st = 'falla' and cardinality(fc) = 0) then nf := '{}';                 -- en todos
    elsif st = 'falla' then nf := (select array_agg(distinct x order by x) from unnest(fc || c) x);  -- suma países
    else nf := c; end if;
    if cardinality(nf) > 0 and scope <@ nf then nf := '{}'; end if;                                 -- falla en todos donde está
  elsif cardinality(c) = 0 or st <> 'falla' then
    nst := 'ok'; nf := '{}';                                                                          -- volvió en todos
  else
    nf := (select coalesce(array_agg(x order by x), '{}') from unnest(case when cardinality(fc) = 0 then scope else fc end) x where x <> all (c));
    nst := case when cardinality(nf) = 0 then 'ok' else 'falla' end;                                 -- volvió en algunos
  end if;
  if mid is null then
    update public.processors set status = nst, fail_countries = nf, status_note = case when falla then case when st = 'falla' then coalesce(n, status_note) else n end when nst = 'falla' then status_note end,
      status_at = now(), status_by = auth.uid(), updated_at = now() where id = pid;
  else
    update public.processor_methods set status = nst, fail_countries = nf, status_note = case when falla then case when st = 'falla' then coalesce(n, status_note) else n end when nst = 'falla' then status_note end,
      status_at = now(), status_by = auth.uid() where processor_id = pid and method_id = mid;
  end if;
  insert into public.pay_incidents (team_id, processor_id, method_id, kind, note, countries, created_by)
  values (t, pid, mid, case when falla then 'falla' else 'vuelve' end, n, c, auth.uid()) returning id into iid;
  return json_build_object('ok', true, 'id', iid, 'fail_countries', nf, 'status', nst);
end $$;

do $$
declare t text;
begin
  foreach t in array array['pay_methods','processors','processor_methods','banks','pay_files'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (team_id = (select public.my_team()))', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (team_id = (select public.my_team()) and (select public.pay_editor())) with check (team_id = (select public.my_team()) and (select public.pay_editor()))', t || '_write', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
alter table public.pay_incidents enable row level security;
drop policy if exists pay_incidents_read on public.pay_incidents;
create policy pay_incidents_read on public.pay_incidents for select to authenticated using (team_id = (select public.my_team()));
grant select on public.pay_incidents to authenticated;
revoke insert, update, delete, truncate on public.pay_incidents from authenticated;
revoke all on public.pay_incidents from anon;
revoke all on function public.pay_report(uuid, uuid, boolean, text, text[]), public.pay_editor() from public, anon;
grant execute on function public.pay_report(uuid, uuid, boolean, text, text[]), public.pay_editor() to authenticated;

-- ---------- la ficha del cliente: campañas (monto mínimo y qué ve la persona en el anuncio) y comentarios ----------
-- por afiliado + campaña + país; la carga cualquiera de la mesa si falta; la cambian admin y team leader (los agentes piden el cambio)
create table if not exists public.campaign_info (
  team_id    uuid not null default public.my_team() references public.teams(id),
  aff        text not null check (length(btrim(aff)) between 1 and 60),
  camp       text not null check (length(btrim(camp)) between 1 and 120),
  country    text not null default '' check (length(country) <= 60),
  min_amount text check (length(min_amount) <= 60),
  ad_text    text check (length(ad_text) <= 2000),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (team_id, aff, camp, country)
);
create table if not exists public.campaign_requests (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  aff        text not null, camp text not null, country text not null default '',
  body       text not null check (length(btrim(body)) between 1 and 1000),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  done       boolean not null default false,
  done_by    uuid references public.profiles(id) on delete set null,
  done_at    timestamptz
);
create index if not exists campaign_requests_open on public.campaign_requests (team_id, done, created_at);
create table if not exists public.client_comments (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  brand      text not null default 'Novara Markets' check (length(brand) <= 40),
  client_id  text not null check (length(btrim(client_id)) between 1 and 60),
  body       text not null check (length(btrim(body)) between 1 and 1000),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists client_comments_cl on public.client_comments (team_id, client_id, created_at);
alter table public.campaign_info enable row level security;
alter table public.campaign_requests enable row level security;
alter table public.client_comments enable row level security;
drop policy if exists campaign_info_read on public.campaign_info;
create policy campaign_info_read on public.campaign_info for select to authenticated using (true); -- la info del anuncio es la misma para todas las mesas (y las de prueba): se comparte
drop policy if exists campaign_info_add on public.campaign_info;
create policy campaign_info_add on public.campaign_info for insert to authenticated with check (team_id = (select public.my_team()) and created_by = (select auth.uid()));
drop policy if exists campaign_info_edit on public.campaign_info;
create policy campaign_info_edit on public.campaign_info for update to authenticated using (team_id = (select public.my_team()) and (select public.pay_editor())) with check (team_id = (select public.my_team()));
drop policy if exists campaign_info_del on public.campaign_info;
create policy campaign_info_del on public.campaign_info for delete to authenticated using (team_id = (select public.my_team()) and (select public.pay_editor()));
drop policy if exists campaign_req_read on public.campaign_requests;
create policy campaign_req_read on public.campaign_requests for select to authenticated using (team_id = (select public.my_team()) and (created_by = (select auth.uid()) or (select public.pay_editor())));
drop policy if exists campaign_req_add on public.campaign_requests;
create policy campaign_req_add on public.campaign_requests for insert to authenticated with check (team_id = (select public.my_team()) and created_by = (select auth.uid()) and not done);
drop policy if exists campaign_req_done on public.campaign_requests;
create policy campaign_req_done on public.campaign_requests for update to authenticated using (team_id = (select public.my_team()) and (select public.pay_editor())) with check (team_id = (select public.my_team()));
drop policy if exists client_comments_read on public.client_comments;
create policy client_comments_read on public.client_comments for select to authenticated using (team_id = (select public.my_team()));
drop policy if exists client_comments_add on public.client_comments;
create policy client_comments_add on public.client_comments for insert to authenticated with check (team_id = (select public.my_team()) and created_by = (select auth.uid()));
drop policy if exists client_comments_del on public.client_comments;
create policy client_comments_del on public.client_comments for delete to authenticated using (team_id = (select public.my_team()) and (created_by = (select auth.uid()) or (select public.pay_editor())));
grant select, insert, update, delete on public.campaign_info, public.campaign_requests, public.client_comments to authenticated;
revoke update on public.client_comments from authenticated;
revoke all on public.campaign_info, public.campaign_requests, public.client_comments from anon;

-- palabra clave de confidencialidad del cliente: la acuerda el agente con el cliente para verificarlo en las próximas llamadas.
-- Es un dato propio del cliente (uno por cliente), lo ve y edita la mesa. Empieza sin palabra clave; se agrega/edita/borra por client_kw_set.
create table if not exists public.client_keywords (
  team_id    uuid not null default public.my_team() references public.teams(id),
  brand      text not null default 'Novara Markets' check (length(brand) <= 40),
  client_id  text not null check (length(btrim(client_id)) between 1 and 60),
  kw         text not null check (length(btrim(kw)) between 1 and 80),
  set_by     uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (team_id, brand, client_id)
);
create index if not exists client_keywords_cl on public.client_keywords (team_id, client_id);
alter table public.client_keywords enable row level security;
drop policy if exists client_keywords_read on public.client_keywords;
create policy client_keywords_read on public.client_keywords for select to authenticated using (team_id = (select public.my_team()));
grant select on public.client_keywords to authenticated;
revoke insert, update, delete, truncate on public.client_keywords from authenticated;
revoke all on public.client_keywords from anon;
-- agregar / editar / borrar (kw vacía borra) la palabra clave de un cliente
create or replace function public.client_kw_set(p_client text, p_brand text, p_kw text) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); cid text := btrim(coalesce(p_client, '')); br text := coalesce(nullif(btrim(p_brand), ''), 'Novara Markets'); k text := nullif(btrim(coalesce(p_kw, '')), '');
begin
  if t is null then raise exception 'sin mesa'; end if;
  if cid = '' then raise exception 'sin cliente'; end if;
  if k is null then delete from public.client_keywords where team_id = t and brand = br and client_id = cid; return json_build_object('ok', true, 'kw', null); end if;
  k := left(k, 80);
  insert into public.client_keywords (team_id, brand, client_id, kw, set_by, updated_at) values (t, br, cid, k, auth.uid(), now())
    on conflict (team_id, brand, client_id) do update set kw = excluded.kw, set_by = auth.uid(), updated_at = now();
  return json_build_object('ok', true, 'kw', k);
end $$;
revoke all on function public.client_kw_set(text, text, text) from public, anon;
grant execute on function public.client_kw_set(text, text, text) to authenticated;

-- ---------- llamadas: cada toque en Omega, Gizat, Voiso o VoiceSpin desde la ficha del cliente en el CRM (estimado) ----------
-- solo agente, cliente, línea y hora (ni teléfonos ni internos). Dos toques a la misma línea y cliente en menos de 7 s cuentan uno (eran 30 s hasta el 15/12/2026: se comía las rellamadas rápidas, que el CRM sí cuenta).
alter table public.teams add column if not exists min_calls integer not null default 250; -- llamadas mínimas por día (lo fija team leader/admin)
create table if not exists public.calls (
  id        bigserial primary key,
  team_id   uuid not null default public.my_team() references public.teams(id),
  user_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  brand     text not null default 'Novara Markets' check (length(brand) <= 40),
  client_id text not null check (length(btrim(client_id)) between 1 and 60),
  line      text not null check (line in ('omega', 'gizat', 'voiso', 'voicespin')),
  at        timestamptz not null default now()
);
create index if not exists calls_day on public.calls (team_id, at);
create index if not exists calls_cl on public.calls (team_id, client_id, at);
alter table public.calls enable row level security;
drop policy if exists calls_read on public.calls;
create policy calls_read on public.calls for select to authenticated using (team_id = (select public.my_team()));
grant select on public.calls to authenticated;
revoke insert, update, delete, truncate on public.calls from authenticated;
revoke all on public.calls from anon;
-- ---------- RMO por día: la historia del ritmo de cada uno (lo pidió el dueño, auditoría 23/11) ----------
-- Lo calcula la app (ritmo) y lo guarda cada 5 min: el propio agente lo suyo, y el team leader/admin lo de todos. La mesa lo lee (Equipo y Turnos).
create table if not exists public.rmo_days (
  team_id    uuid not null default public.my_team() references public.teams(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  date       date not null,
  n          integer not null default 0,      -- llamadas
  talk_ms    integer not null default 0,      -- hablado
  dead_ms    integer not null default 0,      -- tiempo muerto
  req        integer,                         -- llamadas requeridas ese día
  q          smallint check (q between 1 and 3),
  open       boolean not null default true,   -- la jornada seguía abierta al guardar
  updated_at timestamptz not null default now(),
  primary key (user_id, date));
create index if not exists rmo_days_team on public.rmo_days (team_id, date);
alter table public.rmo_days enable row level security;
drop policy if exists rmo_read on public.rmo_days;
create policy rmo_read on public.rmo_days for select to authenticated using (team_id = (select public.my_team()));
grant select on public.rmo_days to authenticated;
revoke insert, update, delete, truncate on public.rmo_days from authenticated;
revoke all on public.rmo_days from anon;
alter table public.rmo_days add column if not exists ded_ms integer not null default 0 check (ded_ms between 0 and 86400000); -- lo descontado de la jornada ese día (reunión, capacitación…)
create or replace function public.rmo_save(rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); r jsonb; u uuid; d date; n int := 0; lead boolean := coalesce(public.my_role(), '') in ('admin', 'leader');
begin
  if t is null then raise exception 'sin mesa'; end if;
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 50 then raise exception 'BAD: lista de hasta 50'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    u := case when r->>'uid' ~ '^[0-9a-f-]{36}$' then (r->>'uid')::uuid else auth.uid() end;
    if u <> auth.uid() and not lead then continue; end if; -- lo de otro solo lo guarda el team leader o el admin
    if not exists (select 1 from public.profiles p where p.id = u and p.team_id = t) then continue; end if;
    d := case when r->>'date' ~ '^\d{4}-\d\d-\d\d$' then (r->>'date')::date else current_date end;
    if d > current_date or d < current_date - 2 then continue; end if; -- solo hoy y los dos días anteriores
    insert into public.rmo_days (team_id, user_id, date, n, talk_ms, dead_ms, req, q, open, ded_ms, updated_at)
      values (t, u, d, greatest(0, least(100000, coalesce((r->>'n')::int, 0))), greatest(0, least(86400000, coalesce((r->>'talk')::int, 0))), greatest(0, least(86400000, coalesce((r->>'dead')::int, 0))),
        case when r->>'req' ~ '^\d{1,6}$' then (r->>'req')::int end, case when r->>'q' in ('1','2','3') then (r->>'q')::smallint end, coalesce(r->>'open', 'true') = 'true',
        case when r->>'ded' ~ '^\d{1,8}$' then least(86400000, (r->>'ded')::int) else 0 end, now())
      on conflict (user_id, date) do update set n = excluded.n, talk_ms = excluded.talk_ms, dead_ms = excluded.dead_ms, req = excluded.req, q = excluded.q, open = excluded.open, ded_ms = excluded.ded_ms, updated_at = now();
    n := n + 1;
  end loop;
  return json_build_object('ok', true, 'n', n);
end $$;
revoke all on function public.rmo_save(jsonb) from public, anon;
grant execute on function public.rmo_save(jsonb) to authenticated;

-- se escriben solo por acá: de a 500, con la hora del toque (la extensión las guarda si Vitalis está cerrado)
-- Lo hablado sale del CRM (el dueño, 30/11/2026: "que todo salga del CRM"): el historial de llamadas de la ficha dice la duración real
-- de cada llamada ("Actual Call Duration: 00:00:25 Hang Up"). La extensión lo lee y lo manda con dur (segundos) y res (el resultado);
-- acá se pega al toque de esa línea (±3 min) o, si el toque no llegó, entra como llamada propia con la hora del CRM.
alter table public.calls add column if not exists dur integer check (dur is null or dur between 0 and 36000);
alter table public.calls add column if not exists res text check (res is null or length(res) <= 40);
-- VoiceSpin, la cuarta línea (el dueño, 17/12/2026: "Agregaron un nuevo VOIP. 'VoiceSpin' debemos contarlo en todo el software"):
-- en una base que ya existe, la regla de la columna line se cambia por la que también deja 'voicespin' (una sola vez; no toca filas).
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.calls'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%omega%' and pg_get_constraintdef(oid) not like '%voicespin%' loop
    perform set_config('lock_timeout', '5s', true); -- si la tabla está ocupada, falla enseguida en vez de frenar a la mesa (se vuelve a correr)
    execute format('alter table public.calls drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.calls'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%voicespin%') then
    alter table public.calls add constraint calls_line_check check (line in ('omega', 'gizat', 'voiso', 'voicespin'));
  end if;
end $$;
create or replace function public.calls_add(rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team(); u uuid := auth.uid();
  r jsonb; cid text; br text; ln text; ts timestamptz; n integer := 0; d integer; rs text; old record; k integer := 0;
begin
  if t is null or u is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if rows is null or jsonb_typeof(rows) <> 'array' then raise exception 'BAD: se esperaba una lista'; end if;
  if jsonb_array_length(rows) > 500 then raise exception 'TOO_MANY: de a 500'; end if;
  -- de a un lote por agente: dos guardados a la vez del mismo toque (dos pestañas o un reintento) no se saltan el chequeo de ±7 s (15/12/2026: 180 copias de una agente el 14/12)
  perform pg_advisory_xact_lock(hashtextextended('calls_add|' || u::text, 0));
  for r in select * from jsonb_array_elements(rows) loop
    cid := public._clip(r->>'id', 60); ln := lower(coalesce(r->>'line', ''));
    if cid is null or ln not in ('omega', 'gizat', 'voiso', 'voicespin') then continue; end if;
    br := coalesce(public._clip(r->>'brand', 40), 'Novara Markets');
    begin ts := (r->>'at')::timestamptz; exception when others then ts := null; end;
    d := case when r->>'dur' ~ '^\d{1,5}$' then (r->>'dur')::int end; rs := public._clip(r->>'res', 40);
    if d is not null then -- lo que dice el CRM de una llamada: va al toque más cercano o entra solo
      if ts is null or ts > now() + interval '1 minute' or ts < now() - interval '7 days' then continue; end if;
      select * into old from public.calls c where c.team_id = t and c.user_id = u and c.client_id = cid and c.line = ln and c.at between ts - interval '3 minutes' and ts + interval '3 minutes' order by abs(extract(epoch from c.at - ts)) limit 1;
      if old.id is not null then
        if old.dur is distinct from d or old.res is distinct from rs then update public.calls set dur = d, res = rs where id = old.id; k := k + 1; end if;
      else insert into public.calls (team_id, user_id, brand, client_id, line, at, dur, res) values (t, u, br, cid, ln, ts, d, rs); n := n + 1; end if;
      continue;
    end if;
    if ts is null or ts > now() + interval '1 minute' or ts < now() - interval '2 days' then ts := now(); end if;
    if exists (select 1 from public.calls c where c.team_id = t and c.user_id = u and c.client_id = cid and c.line = ln and c.at between ts - interval '7 seconds' and ts + interval '7 seconds') then continue; end if;
    insert into public.calls (team_id, user_id, brand, client_id, line, at) values (t, u, br, cid, ln, ts);
    n := n + 1;
  end loop;
  return json_build_object('ok', true, 'added', n, 'updated', k);
end $$;
create or replace function public.set_min_calls(n integer) returns json
  language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador'; end if;
  if n is null or n < 1 or n > 2000 then raise exception 'MIN: entre 1 y 2000'; end if;
  update public.teams set min_calls = n where id = public.my_team();
  return json_build_object('ok', true, 'min', n);
end $$;
revoke all on function public.calls_add(jsonb), public.set_min_calls(integer) from public, anon;
grant execute on function public.calls_add(jsonb), public.set_min_calls(integer) to authenticated;
-- el orden de las líneas para llamar a cada cliente (el dueño, 14/12/2026: "1era vez Omega, 2da Omega, 3era Voiso, 4ta Gizat";
-- "tiene que ser configurable para los administradores, porque el orden a veces cambia"). La extensión pinta el borde del botón que toca.
alter table public.teams add column if not exists call_order text[] not null default array['omega', 'omega', 'voiso', 'gizat'];
create or replace function public.set_call_order(o text[]) returns json
  language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') <> 'admin' then raise exception 'Solo el administrador'; end if;
  if o is null or cardinality(o) < 1 or cardinality(o) > 8 then raise exception 'ORDEN: de 1 a 8 llamadas'; end if;
  if exists (select 1 from unnest(o) x where x is null or x not in ('omega', 'gizat', 'voiso', 'voicespin')) then raise exception 'ORDEN: solo omega, gizat, voiso o voicespin'; end if;
  update public.teams set call_order = o where id = public.my_team();
  return json_build_object('ok', true, 'order', o);
end $$;
revoke all on function public.set_call_order(text[]) from public, anon;
grant execute on function public.set_call_order(text[]) to authenticated;

-- ---------- estación: el Chrome del team leader con una pestaña propia por vista del CRM ----------
-- todo (Clientes: todos los status, ordenada por Modified Time, el último que cambió arriba: con esta y trx alcanza) · trx (depósitos).
-- Las de antes, por grupo de status: news (New y Talking) · cola (NA, Call Again, Hang Up) · agen (CallBack, Pending, Low Potential, Failed) · cerr (cerrados).
-- La extensión de la estación avisa cada 30 s (en horario) cómo le fue con cada vista; Vitalis muestra hace cuánto se leyó cada una
-- y avisa si la estación se calla, queda sin sesión del CRM o una vista perdió su filtro (aparecen status que no son de esa vista).
create table if not exists public.station_state (
  team_id    uuid not null references public.teams(id) on delete cascade,
  vista      text not null,
  last_ok    timestamptz,                    -- última lectura buena de esa vista
  last_try   timestamptz,                    -- último intento
  n          integer not null default 0,     -- filas que vio (clientes, o depósitos en trx)
  total      integer,                        -- el total que dice el CRM, si lo muestra
  off_pct    integer,                        -- % de clientes que no son de esa vista
  problem    text not null default '',       -- '' · login · sin-tabla · cerrada · filtro · orden (la de Clientes sin el último que cambió arriba)
  by_user    uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (team_id, vista));
alter table public.station_state drop constraint if exists station_state_vista_check;
alter table public.station_state add constraint station_state_vista_check check (vista in ('news', 'trx', 'leads'));
delete from public.station_state where vista not in ('news', 'trx', 'leads');
alter table public.station_state enable row level security;
drop policy if exists station_read on public.station_state;
create policy station_read on public.station_state for select to authenticated using (team_id = public.my_team());
-- p = todas las vistas de la estación (las que no vienen ya no son parte de ella)
create or replace function public.station_beat(p jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); r jsonb; v text; want text[]; prob text; off int; tot int; bad int; k text; c text; got text[] := '{}'; nv int := 0;
  ts_ok timestamptz; ts_try timestamptz;
begin
  if t is null then raise exception 'sin mesa'; end if;
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador'; end if;
  for r in select x from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x limit 10 loop
    v := r->>'vista';
    if v is null or v not in ('news', 'trx', 'leads') or v = any(got) then continue; end if;
    got := got || v;
    want := case v when 'news' then array['new'] end;
    prob := case when r->>'problem' in ('login', 'sin-tabla', 'cerrada') or (v = 'leads' and r->>'problem' in ('paginado', 'orden', 'columnas', 'filtro', 'tope', 'sin-lectura')) then r->>'problem' else '' end;
    ts_ok := case when r->>'ok' ~ '^\d{4}-\d\d-\d\dT[0-9:.]+Z$' then least((r->>'ok')::timestamptz, now()) end;
    ts_try := case when r->>'try' ~ '^\d{4}-\d\d-\d\dT[0-9:.]+Z$' then least((r->>'try')::timestamptz, now()) end;
    off := null;
    if want is not null and jsonb_typeof(r->'statuses') = 'object' then
      tot := 0; bad := 0;
      for k, c in select key, value from jsonb_each_text(r->'statuses') limit 80 loop
        if c !~ '^\d{1,6}$' then continue; end if;
        tot := tot + c::int;
        if not (public.crm_group(k, t) = any(want)) then bad := bad + c::int; end if;
      end loop;
      if tot > 0 then off := round(100.0 * bad / tot); end if;
      if prob = '' and tot >= 5 and off > 30 then prob := 'filtro'; end if;
    end if;
    insert into public.station_state (team_id, vista, last_ok, last_try, n, total, off_pct, problem, by_user, updated_at)
      values (t, v, ts_ok, ts_try, case when r->>'n' ~ '^\d{1,6}$' then (r->>'n')::int else 0 end,
        case when r->>'total' ~ '^\d{1,7}$' then (r->>'total')::int end, off, prob, auth.uid(), now())
      on conflict (team_id, vista) do update set last_ok = coalesce(excluded.last_ok, station_state.last_ok), last_try = coalesce(excluded.last_try, station_state.last_try),
        n = excluded.n, total = excluded.total, off_pct = excluded.off_pct, problem = excluded.problem, by_user = excluded.by_user, updated_at = now();
    nv := nv + 1;
  end loop;
  delete from public.station_state where team_id = t and not (vista = any(got));
  return json_build_object('ok', true, 'n', nv);
end $$;
revoke all on function public.station_beat(jsonb) from public, anon;
grant execute on function public.station_beat(jsonb) to authenticated;
drop function if exists public.station_sweep(jsonb);
drop function if exists public.set_queue_cap(integer);
drop function if exists public.crm_map_status(text, text);

-- ---------- cambios en vivo ----------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['sales','agenda','settings','adjustments','shifts','profiles','snippets','leads','pings','chats','chat_members','messages','tasks','task_people','targets','avatars','message_reactions','user_targets','processors','pay_incidents','banks','client_comments','campaign_info','campaign_requests','calls','teams'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------- la mesa ----------
insert into public.teams (name, invite_code)
select 'Team Matías', 'MATIAS-' || upper(substr(encode(gen_random_bytes(3), 'hex'), 1, 5))
where not exists (select 1 from public.teams);

-- La lista de la mesa (se carga una sola vez; después se maneja desde Vitalis → Ajustes → Mesa).
-- Todos entran con PIN 0000 la primera vez. El primero que crea su PIN queda como administrador.
do $$
declare
  t uuid;
  n text;
begin
  select id into t from public.teams order by created_at limit 1;
  if exists (select 1 from public.profiles where team_id = t and login is not null) then return; end if;
  foreach n in array array['Alfonso Ro', 'Arlette Ga', 'Dahiana Le', 'Elias Me', 'Elisabet An', 'Joaquín Or', 'Martín Pe',
                           'Mateo He', 'Matias Me', 'Mauricio Mo', 'Melany Go', 'Sofía Ar', 'Valentín So'] loop
    perform public._new_seat(t, n, case when n = 'Matias Me' then 'leader' else 'agent' end);
  end loop;
end $$;

-- el chat de toda la mesa
insert into public.chats (team_id, kind, name)
select t.id, 'team', 'Toda la mesa' from public.teams t
 where t.name is distinct from 'Pruebas' and not exists (select 1 from public.chats c where c.team_id = t.id and c.kind = 'team');

select name as mesa, (select count(*) from public.profiles where team_id = teams.id and active) as personas from public.teams;

-- ============================================================================
-- Vitalis: el compañero ficticio del chat de la mesa (con la foto del excompañero que le dio el nombre, con su visto bueno;
-- la foto se cargó directo en la base, en avatars, y no está en el repo).
-- Cuando alguien de la mesa hace una venta de hoy, felicita en "Toda la mesa".
-- No entra a Vitalis (sin PIN, inactivo, fuera de la lista de nombres) y no cuenta como agente.
-- ============================================================================
alter table public.profiles add column if not exists bot boolean not null default false;
create or replace function public.vitalis_bot(t uuid) returns uuid
  language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  select id into uid from public.profiles where team_id = t and bot order by created_at limit 1;
  if uid is null then
    uid := public._new_seat(t, 'Vitalis', 'agent');
    update public.profiles set active = false, bot = true, login = null where id = uid;
  end if;
  return uid;
end $$;
revoke all on function public.vitalis_bot(uuid) from public, anon, authenticated;
update public.profiles set name = 'Vitalis' where bot and name = 'Joaquín Vitalis'; -- se llamaba así al principio

create or replace function public.sale_cheer() returns trigger
  language plpgsql security definer set search_path = public, extensions as $$
declare
  b uuid; c uuid; nm text; k int; m int; d int; mh int; body text; cuando text; cat text; g text; lastb text; ml text[]; gl text[]; i int;
  hoy date := ((now() at time zone 'UTC') - interval '3 hours')::date; -- el día en Uruguay
  -- Los festejos de Vitalis (el dueño, 4/12/2026: "agregá nuevos mensajes para ventas de vitalis, más variados, menos formales y que incluyan
  -- gifs"): cada venta va con un GIF de Tenor (el chico, 220 px) y el texto abajo, en un solo mensaje "[gif:AnchoxAlto:url] texto".
  -- El GIF va con el tono del mensaje: fiesta (papelitos, fuegos, champán, aplausos), plata, mate o bichos bailando. Nunca el mismo GIF dos veces seguidas.
  g_fiesta text[] := array[
    '[gif:220x220:https://media.tenor.com/RVfiMRcRJDoAAAAM/confetti-celebrate.gif]',
    '[gif:220x125:https://media.tenor.com/jlsPtnbFvzEAAAAM/fireworks-firework.gif]',
    '[gif:220x125:https://media.tenor.com/yw7lR4A6vBAAAAAM/fireworks-firework.gif]',
    '[gif:220x220:https://media.tenor.com/OZ1NWA4lYcYAAAAM/fireworks-stars.gif]',
    '[gif:220x220:https://media.tenor.com/i4yO4zzEt_UAAAAM/fireworks-explosion.gif]',
    '[gif:220x198:https://media.tenor.com/0dQOK8qMKPcAAAAM/champagne.gif]',
    '[gif:220x284:https://media.tenor.com/FQ-5NSa2fBwAAAAM/champagne-pouring-champagne.gif]',
    '[gif:220x199:https://media.tenor.com/QQzHaOO9_nUAAAAM/celebrate-champagne.gif]',
    '[gif:220x220:https://media.tenor.com/bc42foh3-dIAAAAM/clap-clapping-emoji.gif]',
    '[gif:220x220:https://media.tenor.com/aswfWflU1kwAAAAM/hot-fire.gif]',
    '[gif:220x195:https://media.tenor.com/QnHA6XJAuLgAAAAM/dance-done-with-work.gif]'];
  g_plata text[] := array[
    '[gif:165x165:https://media.tenor.com/PnsCZ6eVO3UAAAAM/money-cash.gif]',
    '[gif:220x117:https://media.tenor.com/0OOrHhj6F5gAAAAM/cash-money.gif]',
    '[gif:220x207:https://media.tenor.com/xtaeXIcaERkAAAAM/money-count.gif]',
    '[gif:220x220:https://media.tenor.com/rVVAoQnWbHwAAAAM/payday.gif]'];
  g_mate text[] := array[
    '[gif:220x268:https://media.tenor.com/_1yFNLuxE9AAAAAM/matelisto.gif]',
    '[gif:220x235:https://media.tenor.com/Sn_fCMUGPkMAAAAM/mate.gif]',
    '[gif:220x124:https://media.tenor.com/k4W8hQ7HukoAAAAM/mate-hierba-mate.gif]',
    '[gif:220x286:https://media.tenor.com/E7oIyZmblgIAAAAM/mate.gif]'];
  g_bichos text[] := array[
    '[gif:165x161:https://media.tenor.com/aNKgtdT5ymEAAAAM/cat-dance-cat.gif]',
    '[gif:220x211:https://media.tenor.com/aGj-frNYMFEAAAAM/cat-cat-dance.gif]',
    '[gif:165x165:https://media.tenor.com/DINYn_yshaoAAAAM/cat-cat-dancing.gif]',
    '[gif:165x165:https://media.tenor.com/_NakKlSorF8AAAAM/dance-dance-dance-cute.gif]',
    '[gif:165x293:https://media.tenor.com/-qBsG1HwR4oAAAAM/cat-dance-dancing-cat.gif]',
    '[gif:165x294:https://media.tenor.com/QmWxjZNfSkIAAAAM/dog-dance-husky-dance.gif]',
    '[gif:165x293:https://media.tenor.com/o97hBa0MdSMAAAAM/dance-chihuahua-belly-dance.gif]',
    '[gif:165x165:https://media.tenor.com/oyYve-OXXksAAAAM/pug-dance.gif]',
    '[gif:165x292:https://media.tenor.com/aYYRXQNQR-MAAAAM/dancing-dog.gif]',
    '[gif:165x292:https://media.tenor.com/2PZJreb1xAoAAAAM/funny-cat-cat.gif]',
    '[gif:165x276:https://media.tenor.com/iIll9Rs1Wp4AAAAM/dancing-cat-dance.gif]'];
  m_fiesta text[] := array[
    '¡Pa, {n}! La rompiste 🎉',
    '¡Qué nivel, {n}! Otra venta adentro 🔥',
    '¡{n} está on fire! 🔥',
    '¡Saquen el champán que {n} vendió! 🍾',
    '¡Golazo de {n}! Que suene la hinchada 📣',
    'Alerta de crack: {n} cerró otra 🚨',
    '¡Bo, {n}, sos un fenómeno! 🎉',
    '¡No hay quien pare a {n}! Otra más 🚀',
    '¡Tremenda, {n}! Una masa 💥',
    '¡Arriba esos brazos, {n}! 🙌',
    '¡{n} la clavó al ángulo! ⚽'];
  m_plata text[] := array[
    '¡Llueve plata! {n} cerró otra 💸',
    '¡Caja, caja! {n} sumó una venta 💰',
    '¡{n} está facturando fuerte! 💵',
    'Se huele el bono, {n}… 👀💸',
    '¡Ka-ching! Venta de {n} 💰',
    '¡La maquinita de {n} no para! 💸'];
  m_mate text[] := array[
    '¡Vamo arriba, {n}! Esto se festeja con un amargo 🧉',
    'Que alguien le cebe un mate a {n}, se lo ganó 🧉',
    '¡Salú, {n}! Otra venta pa la mesa 🧉',
    'Termo lleno y venta adentro: grande, {n} 🧉',
    '¡{n} se ganó el primer mate de la ronda! 🧉',
    'Se festeja con bizcochos: {n} vendió 🥐'];
  m_bichos text[] := array[
    'Así quedó la mesa con la venta de {n} 🕺',
    '¡{n} vendió y salimos todos a bailar! 💃',
    'Modo festejo: ON. Gracias, {n} 🐾',
    '¡Que empiece el baile, {n} cerró otra! 🕺',
    'Hasta los bichos festejan la venta de {n} 🐾'];
  m_abre text[] := array[ -- la primera venta del día de la mesa
    '¡Arrancó el día! {n} abrió el marcador 🥇',
    '¡La primera del día es de {n}! A romperla 🚀',
    '{n} rompió el hielo: primera venta del día 🧊'];
  m_doble text[] := array[ -- la segunda de hoy de esa persona
    '¡Doblete de {n}! ⚽⚽',
    '¡{n} ya va por la segunda de hoy! 🔥',
    'Dos de dos para {n}. Esto recién empieza 😎'];
  m_triple text[] := array[
    '¡Hat-trick de {n}! 🎩 Tres hoy.',
    '¡{n} metió la tercera del día! Pidan el VAR 📺',
    '¡Tres en el día, {n}! Qué manera 🔥'];
  m_mas text[] := array[ -- cuatro o más en el día
    '¡{n} lleva {d} hoy! Esto ya es una locura 🤯',
    '¡{d} en el día! {n}, dejá algo para los demás 😂',
    '¡{n} no para más: {d} hoy! 🚀'];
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
      cat := 'fiesta';
    else
      select count(*) into d from public.sales where user_id = new.user_id and date = new.date;
      select count(*) into mh from public.sales where team_id = new.team_id and date = new.date;
      if d >= 4 then ml := m_mas; cat := (array['fiesta','plata'])[1 + floor(random() * 2)::int];
      elsif d = 3 then ml := m_triple; cat := 'fiesta';
      elsif d = 2 then ml := m_doble; cat := (array['fiesta','plata','bichos'])[1 + floor(random() * 3)::int];
      elsif mh = 1 then ml := m_abre; cat := 'fiesta';
      else
        cat := (array['fiesta','fiesta','plata','mate','bichos','bichos'])[1 + floor(random() * 6)::int];
        ml := case cat when 'plata' then m_plata when 'mate' then m_mate when 'bichos' then m_bichos else m_fiesta end;
      end if;
      body := replace(replace(ml[1 + floor(random() * array_length(ml, 1))::int], '{n}', nm), '{d}', coalesce(d, 0)::text)
        || case when k = 1 then ' Primera del mes.' when k > 1 then ' Va ' || k || ' este mes.' else '' end;
    end if;
    gl := case cat when 'plata' then g_plata when 'mate' then g_mate when 'bichos' then g_bichos else g_fiesta end;
    select mm.body into lastb from public.messages mm where mm.chat_id = c and mm.user_id = b order by mm.created_at desc limit 1;
    for i in 1..4 loop
      g := gl[1 + floor(random() * array_length(gl, 1))::int];
      exit when position(g in coalesce(lastb, '')) = 0;
    end loop;
    insert into public.messages (chat_id, user_id, body) values (c, b, g || ' ' || body);
  exception when others then null; -- felicitar nunca traba una venta
  end;
  return new;
end $$;
drop trigger if exists sales_cheer on public.sales;
create trigger sales_cheer after insert on public.sales for each row execute function public.sale_cheer();
revoke all on function public.sale_cheer() from public, anon, authenticated; -- es de un trigger: nadie la llama
create index if not exists messages_user on public.messages (user_id, created_at);

-- el admin o el team leader mandan un mensaje por Vitalis (comando /vitalis en el chat). Solo texto.
create or replace function public.vitalis_say(txt text, cid uuid default null) returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare t uuid := public.my_team(); b uuid; c uuid; mid uuid;
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el administrador o el team leader manda mensajes por Vitalis'; end if;
  txt := left(btrim(coalesce(txt, '')), 2000);
  if txt = '' then raise exception 'Escribí el mensaje'; end if;
  if txt like '[img:%' or txt like '[card:%' or txt like '[poll:%' then raise exception 'Vitalis manda solo texto'; end if;
  if cid is not null then select id into c from public.chats where id = cid and team_id = t and public.in_chat(id); end if;
  if c is null then select id into c from public.chats where team_id = t and kind = 'team' limit 1; end if; -- por defecto, a toda la mesa
  if c is null then raise exception 'No encontré el chat'; end if;
  b := public.vitalis_bot(t);
  if (select count(*) from public.messages where user_id = b and created_at > now() - interval '30 seconds') >= 8 then raise exception 'Muchos mensajes seguidos por Vitalis, esperá unos segundos'; end if;
  insert into public.messages (chat_id, user_id, body) values (c, b, txt) returning id into mid;
  return json_build_object('ok', true, 'id', mid, 'chat', c);
end $$;
grant execute on function public.vitalis_say(text, uuid) to authenticated;
revoke all on function public.vitalis_say(text, uuid) from public, anon;

-- El rol director (pedido del dueño, noviembre 2026): los de arriba. Entra con PIN y ve solo Gerencia (la mesa en números);
-- sin chat (in_chat), sin cola, sin ficha. No escribe nada: ninguna función lo deja (no es admin ni leader).
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%role%' loop
    execute format('alter table public.profiles drop constraint %I', c);
  end loop;
  alter table public.profiles add constraint profiles_role_check check (role in ('agent', 'leader', 'admin', 'director'));
end $$;

-- El cierre del día (pedido del dueño, noviembre 2026): a las 17:35 el Vitalis del team leader o del admin arma el resumen de la
-- mesa y lo manda con day_close: queda en day_closes (uno por día: el primero que llega lo manda, los demás reciben dup) y Vitalis
-- lo escribe en el privado de cada team leader y admin (el chat con Vitalis se crea acá: chat_dm no deja, porque Vitalis está inactivo).
create table if not exists public.day_closes (
  team_id uuid not null references public.teams(id),
  date    date not null,
  body    text not null,
  sent_by uuid references public.profiles(id) on delete set null,
  sent_at timestamptz not null default now(),
  primary key (team_id, date)
);
alter table public.day_closes enable row level security;
drop policy if exists day_closes_read on public.day_closes;
create policy day_closes_read on public.day_closes for select to authenticated using (team_id = public.my_team());
grant select on public.day_closes to authenticated;
create or replace function public.day_close(d date, txt text) returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare t uuid := public.my_team(); b uuid; p record; c uuid; k text; n int := 0;
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador manda el cierre'; end if;
  txt := left(btrim(coalesce(txt, '')), 2000);
  if txt = '' then raise exception 'Vacío'; end if;
  if d is null or d > current_date + 1 or d < current_date - 3 then raise exception 'Fecha fuera de rango'; end if;
  begin
    insert into public.day_closes (team_id, date, body, sent_by) values (t, d, txt, auth.uid());
  exception when unique_violation then return json_build_object('ok', true, 'dup', true);
  end;
  b := public.vitalis_bot(t);
  for p in select id from public.profiles where team_id = t and active and not bot and role in ('leader', 'admin') loop
    k := least(b::text, p.id::text) || ':' || greatest(b::text, p.id::text);
    select id into c from public.chats where team_id = t and dm_key = k;
    if c is null then insert into public.chats (team_id, kind, created_by, dm_key) values (t, 'dm', b, k) returning id into c; end if;
    insert into public.chat_members (chat_id, user_id, added_by) values (c, b, b), (c, p.id, b) on conflict do nothing;
    insert into public.messages (chat_id, user_id, body) values (c, b, txt);
    n := n + 1;
  end loop;
  return json_build_object('ok', true, 'n', n);
end $$;
grant execute on function public.day_close(date, text) to authenticated;
revoke all on function public.day_close(date, text) from public, anon;

-- Privacidad: tras idle_min minutos sin usar la compu, Vitalis se tapa y pide el PIN (por detrás sigue andando);
-- el chat pide el PIN si hace chat_lock_min minutos que no lo mirás. Los cambia el administrador.
alter table public.teams add column if not exists idle_min integer not null default 15;
alter table public.teams add column if not exists chat_lock_min integer not null default 10;
do $$ begin alter table public.teams add constraint teams_idle_min check (idle_min between 5 and 240); exception when duplicate_object then null; end $$;
do $$ begin alter table public.teams add constraint teams_chat_lock_min check (chat_lock_min between 1 and 240); exception when duplicate_object then null; end $$;
create or replace function public.set_locks(idle integer, chat integer) returns json
  language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') <> 'admin' then raise exception 'Solo el administrador'; end if;
  if idle is null or idle < 5 or idle > 240 then raise exception 'LOCK: Vitalis se cierra entre los 5 y los 240 minutos'; end if;
  if chat is null or chat < 1 or chat > 240 then raise exception 'LOCK: el chat pide el PIN entre 1 y 240 minutos'; end if;
  update public.teams set idle_min = idle, chat_lock_min = chat where id = public.my_team();
  return json_build_object('ok', true, 'idle', idle, 'chat', chat);
end $$;
revoke all on function public.set_locks(integer, integer) from public, anon;
grant execute on function public.set_locks(integer, integer) to authenticated;

-- ============================================================================
-- Varias mesas (pedido del dueño, noviembre 2026). La base ya separaba todo por team_id; acá va la puerta:
-- cada mesa tiene un slug (su dominio: vitalis-<slug>.joaquin-or24.workers.dev), la lista de nombres se pide por slug,
-- y las personas "globales" (el dueño y los directores) figuran en todas las mesas y al entrar por una pasan a ella
-- (switch_team: su perfil cambia de team_id, así toda la app sigue siendo de una mesa a la vez).
-- Compartido entre mesas: Banking, la tabla de status del CRM y los snippets globales. Lo demás es de cada mesa.
-- ============================================================================
alter table public.teams add column if not exists slug text;
alter table public.teams add column if not exists active boolean not null default true;
create unique index if not exists teams_slug on public.teams (slug);
update public.teams set slug = 'matias' where slug is null and name = 'Team Matías';
update public.teams set slug = trim(both '-' from regexp_replace(translate(lower(name), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', '-', 'g')) where slug is null;
create or replace function public.is_global() returns boolean
  language sql stable security definer set search_path = public as $$ select coalesce((select global from public.profiles where id = auth.uid() and active), false) $$;
grant execute on function public.is_global() to authenticated;
drop policy if exists team_read on public.teams;
create policy team_read on public.teams for select to authenticated using (id = (select public.my_team()) or (select public.is_global()));

-- la lista de nombres de una mesa (por slug). Sin slug y con una sola mesa, esa; con varias, la lista de mesas para elegir.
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
    select json_agg(json_build_object('id', p.id, 'name', p.name, 'role', p.role, 'pin_set', p.pin_set, 'global', p.global) order by p.global, p.name)
      from public.profiles p where (p.team_id = t.id or p.global) and p.active and p.login is not null and not p.bot), '[]'::json));
end $$;
drop function if exists public.roster();
grant execute on function public.roster(text) to anon, authenticated;

-- entrar por una mesa: si la persona es global y la mesa es otra, pasa a esa mesa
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
  return json_build_object('ok', true, 'email', p.login, 'password', sec, 'pin_set', p.pin_set);
end $$;
drop function if exists public.pin_login(uuid, text);
grant execute on function public.pin_login(uuid, text, text) to anon, authenticated;

-- las mesas (para los globales): cuántas personas, el team leader y el link
create or replace function public.teams_list() returns json
  language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', t.id, 'slug', t.slug, 'name', t.name, 'active', t.active,
    'people', (select count(*) from public.profiles p where p.team_id = t.id and p.active and not p.bot and not p.global),
    'leader', (select string_agg(p.name, ', ') from public.profiles p where p.team_id = t.id and p.active and p.role = 'leader'),
    'mine', t.id = public.my_team()) order by t.created_at), '[]'::json)
  from public.teams t where public.is_global() and t.slug is distinct from 'pruebas' $$; -- "Pruebas" es la dueña de la info de campaña de las mesas de prueba, no una mesa
grant execute on function public.teams_list() to authenticated;

-- pasar a otra mesa (solo globales): el perfil cambia de mesa; la app recarga
create or replace function public.switch_team(slug text) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if not public.is_global() then raise exception 'Solo el dueño o un director cambia de mesa'; end if;
  select id into t from public.teams where teams.slug = switch_team.slug and active;
  if t is null then raise exception 'No existe esa mesa'; end if;
  update public.profiles set team_id = t where id = auth.uid();
  return json_build_object('ok', true, 'team', t);
end $$;
grant execute on function public.switch_team(text) to authenticated;

-- crear una mesa (solo el dueño: global y admin): nombre, slug, su team leader y sus agentes. Todos entran con 0000.
create or replace function public.team_create(nm text, slug text, leader text default null, agents text[] default '{}') returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare t uuid; n text; k int := 0;
begin
  if not public.is_global() or coalesce(public.my_role(), '') <> 'admin' then raise exception 'Solo el dueño crea mesas'; end if;
  nm := regexp_replace(trim(coalesce(nm, '')), '\s+', ' ', 'g');
  slug := regexp_replace(translate(lower(trim(coalesce(nullif(slug, ''), nm))), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', '-', 'g');
  slug := trim(both '-' from slug);
  if nm = '' or length(nm) > 40 then raise exception 'NAME: escribí el nombre de la mesa (hasta 40 letras)'; end if;
  if slug = '' or length(slug) > 30 then raise exception 'SLUG: el nombre corto tiene que tener letras o números'; end if;
  if exists (select 1 from public.teams where teams.slug = team_create.slug) then raise exception 'SLUG_TAKEN: ya hay una mesa con ese nombre corto'; end if;
  insert into public.teams (name, slug, invite_code) values (nm, slug, upper(slug) || '-' || upper(substr(encode(gen_random_bytes(3), 'hex'), 1, 5))) returning id into t;
  insert into public.chats (team_id, kind, name) values (t, 'team', 'Toda la mesa');
  if coalesce(trim(leader), '') <> '' then perform public._new_seat(t, regexp_replace(trim(leader), '\s+', ' ', 'g'), 'leader'); k := k + 1; end if;
  foreach n in array coalesce(agents, '{}') loop
    n := regexp_replace(trim(coalesce(n, '')), '\s+', ' ', 'g');
    if n <> '' and length(n) <= 40 and not exists (select 1 from public.profiles where team_id = t and lower(name) = lower(n)) then perform public._new_seat(t, n, 'agent'); k := k + 1; end if;
  end loop;
  return json_build_object('ok', true, 'id', t, 'slug', slug, 'people', k);
end $$;
grant execute on function public.team_create(text, text, text, text[]) to authenticated;
revoke all on function public.teams_list(), public.switch_team(text), public.team_create(text, text, text, text[]), public.is_global() from public, anon;

-- Gerencia de todas las mesas (globales y directores): los números de cada mesa en un rango, sin pasar por las políticas de cada una
create or replace function public.ger_company(d1 date, d2 date) returns json
  language plpgsql stable security definer set search_path = public as $$
declare out json;
begin
  if not public.is_global() and coalesce(public.my_role(), '') <> 'director' then raise exception 'Solo el dueño o un director'; end if;
  select json_build_object('from', d1, 'to', d2, 'teams', coalesce((select json_agg(x order by x.name) from (
    select t.id, t.slug, t.name,
      (select count(*) from public.sales s where s.team_id = t.id and s.date between d1 and d2) ftd,
      (select count(*) from public.crm_clients c where c.team_id = t.id and c.brand <> 'Trade24Seven' and left(c.reg, 10) between d1::text and d2::text
         and (left(c.ftd_at, 10) = left(c.reg, 10) or exists (select 1 from public.sales s where s.team_id = t.id and s.brand = c.brand and s.client_id = c.client_id and s.date::text = left(c.reg, 10)))) ftd_new, -- CR (%): de los registrados, los que depositaron el mismo día
      (select count(*) from public.crm_clients c where c.team_id = t.id and c.brand <> 'Trade24Seven' and left(c.reg, 10) between d1::text and d2::text) reg,
      (select count(*) from public.crm_clients c where c.team_id = t.id and c.brand <> 'Trade24Seven' and left(c.reg, 10) between d1::text and d2::text
         and (c.first_agent is not null or c.left_new_at is not null or c.last_call is not null or c.status_group <> 'new' or c.ftd_at is not null)) atend, -- llamados: se lo vio contactado
      (select count(*) from public.crm_clients c where c.team_id = t.id and c.brand <> 'Trade24Seven' and left(c.reg, 10) between d1::text and d2::text
         and (c.status_group = 'ftd' or c.ftd_at is not null or exists (select 1 from public.sales s where s.team_id = t.id and s.brand = c.brand and s.client_id = c.client_id))) dep,
      (select round(avg(r.dead_ms)) from public.rmo_days r where r.team_id = t.id and r.date between d1 and d2) dead,
      (select count(distinct r.user_id) from public.rmo_days r where r.team_id = t.id and r.date between d1 and d2) rmo_people,
      (select count(*) from public.profiles p where p.team_id = t.id and p.active and not p.bot and not p.global and p.role in ('agent','admin')) agents,
      (select coalesce(json_agg(json_build_object('aff', a.aff, 'reg', a.reg, 'dep', a.dep, 'at', a.at) order by a.reg desc), '[]'::json) from (
         select coalesce(nullif(trim(c.aff), ''), 'sin afiliador') aff, count(*) reg,
           count(*) filter (where c.status_group = 'ftd' or c.ftd_at is not null) dep,
           count(*) filter (where c.first_agent is not null or c.left_new_at is not null or c.last_call is not null or c.status_group <> 'new' or c.ftd_at is not null) at
         from public.crm_clients c where c.team_id = t.id and c.brand <> 'Trade24Seven' and left(c.reg, 10) between d1::text and d2::text
         group by 1 order by 2 desc limit 12) a) affs
    from public.teams t where t.active) x), '[]'::json)) into out;
  return out;
end $$;
grant execute on function public.ger_company(date, date) to authenticated;
revoke all on function public.ger_company(date, date) from public, anon;

-- Compartido entre mesas: Banking (todos lo ven, lo editan admin y team leader de cualquier mesa), la tabla de status y los snippets globales
do $$
declare t text;
begin
  foreach t in array array['pay_methods','processors','processor_methods','banks','pay_files'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.pay_editor())) with check ((select public.pay_editor()))', t || '_write', t);
  end loop;
end $$;
drop policy if exists pay_incidents_read on public.pay_incidents;
create policy pay_incidents_read on public.pay_incidents for select to authenticated using (true);
drop policy if exists crm_map_read on public.crm_status_map;
create policy crm_map_read on public.crm_status_map for select to authenticated using (true);
drop policy if exists snip_read on public.snippets;
create policy snip_read on public.snippets for select to authenticated using (user_id = (select auth.uid()) or global or (shared and team_id = (select public.my_team())));


-- ---------- encuestas en el chat (pedido del dueño, 24/11/2026) ----------
-- Cualquiera arma una encuesta en cualquier chat (botón o "/vitalis encuesta ¿Pregunta? | opción | opción"). El que la arma elige si es
-- anónima, si se vota una o varias opciones, y cómo termina: cuando él la cierra, a una hora, o cuando votaron todos los del chat.
-- El mensaje es "[poll:id] pregunta" (como las fotos y las tarjetas); con /vitalis lo escribe Vitalis. Los votos se cambian hasta que cierra.
create table if not exists public.polls (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id),
  chat_id    uuid not null references public.chats(id) on delete cascade,
  message_id uuid references public.messages(id) on delete set null,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  question   text not null check (length(question) between 1 and 300),
  options    jsonb not null,
  anon       boolean not null default false,
  multi      boolean not null default false,
  all_vote   boolean not null default false,
  closes_at  timestamptz,
  closed_at  timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists polls_chat on public.polls (chat_id, created_at desc);
create table if not exists public.poll_votes (
  poll_id uuid not null references public.polls(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  opt     int not null,
  at      timestamptz not null default now(),
  primary key (poll_id, user_id, opt)
);
alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;
drop policy if exists polls_read on public.polls;
create policy polls_read on public.polls for select to authenticated using (public.in_chat(chat_id));
drop policy if exists poll_votes_read on public.poll_votes;
create policy poll_votes_read on public.poll_votes for select to authenticated using (user_id = (select auth.uid()));
grant select on public.polls, public.poll_votes to authenticated;

create or replace function public.poll_create(cid uuid, q text, opts text[], anon boolean default false, multi boolean default false, closes_at timestamptz default null, all_vote boolean default false, as_bot boolean default false) returns json
  language plpgsql security definer set search_path = public, extensions as $$
declare t uuid := public.my_team(); pid uuid; mid uuid; o text[] := '{}'; x text; au uuid := auth.uid();
begin
  if not public.in_chat(cid) then raise exception 'No estás en ese chat'; end if;
  q := left(btrim(coalesce(q, '')), 300);
  if q = '' then raise exception 'Q: escribí la pregunta'; end if;
  foreach x in array coalesce(opts, '{}') loop
    x := left(btrim(coalesce(x, '')), 80);
    if x <> '' and not (x = any (o)) then o := o || x; end if;
  end loop;
  if array_length(o, 1) is null or array_length(o, 1) < 2 then raise exception 'OPTS: poné al menos 2 opciones distintas'; end if;
  if array_length(o, 1) > 8 then raise exception 'OPTS: hasta 8 opciones'; end if;
  if closes_at is not null and closes_at <= now() then raise exception 'CLOSE: la hora de cierre ya pasó'; end if;
  if (select count(*) from public.polls where user_id = au and created_at > now() - interval '10 minutes') >= 10 then raise exception 'SLOW: muchas encuestas seguidas'; end if;
  if as_bot then au := public.vitalis_bot(t); end if;
  insert into public.polls (team_id, chat_id, user_id, question, options, anon, multi, all_vote, closes_at)
    values (t, cid, auth.uid(), q, to_jsonb(o), coalesce(anon, false), coalesce(multi, false), coalesce(all_vote, false), closes_at) returning id into pid;
  insert into public.messages (chat_id, user_id, body) values (cid, au, '[poll:' || pid || '] ' || q) returning id into mid;
  update public.polls set message_id = mid where id = pid;
  return json_build_object('ok', true, 'id', pid, 'message', mid);
end $$;

-- los que pueden votar: los del chat (en Toda la mesa, la mesa activa), sin Vitalis ni el director
create or replace function public.poll_voters(pid uuid) returns setof uuid
  language sql stable security definer set search_path = public as $$
  select p.id from public.polls x join public.chats c on c.id = x.chat_id
    join public.profiles p on p.team_id = c.team_id and p.active and not p.bot and p.role <> 'director'
      and (c.kind = 'team' or exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = p.id))
    where x.id = pid $$;

create or replace function public.poll_closed(x public.polls) returns boolean
  language sql stable as $$ select x.closed_at is not null or (x.closes_at is not null and x.closes_at <= now()) $$;

create or replace function public.poll_vote(pid uuid, opts int[]) returns json
  language plpgsql security definer set search_path = public as $$
declare x public.polls; n int; k int; everyone int; voted int;
begin
  select * into x from public.polls where id = pid for update;
  if x.id is null or not public.in_chat(x.chat_id) then raise exception 'No encontré la encuesta'; end if;
  if public.poll_closed(x) then raise exception 'CLOSED: la encuesta ya cerró'; end if;
  if coalesce((select role from public.profiles where id = auth.uid()), '') = 'director' then raise exception 'El director no vota'; end if;
  n := jsonb_array_length(x.options);
  opts := (select coalesce(array_agg(distinct v order by v), '{}') from unnest(coalesce(opts, '{}')) v where v >= 0 and v < n);
  if array_length(opts, 1) is null then raise exception 'OPT: elegí una opción'; end if;
  if not x.multi and array_length(opts, 1) > 1 then raise exception 'OPT: una sola opción'; end if;
  delete from public.poll_votes where poll_id = pid and user_id = auth.uid();
  foreach k in array opts loop insert into public.poll_votes (poll_id, user_id, opt) values (pid, auth.uid(), k); end loop;
  if x.all_vote then -- termina cuando votaron todos los del chat
    select count(*) into everyone from public.poll_voters(pid);
    select count(distinct user_id) into voted from public.poll_votes where poll_id = pid;
    if voted >= everyone then update public.polls set closed_at = now() where id = pid; end if;
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.poll_close(pid uuid) returns json
  language plpgsql security definer set search_path = public as $$
declare x public.polls;
begin
  select * into x from public.polls where id = pid;
  if x.id is null or not public.in_chat(x.chat_id) then raise exception 'No encontré la encuesta'; end if;
  if x.user_id <> auth.uid() and coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'La cierra quien la armó, el team leader o un administrador'; end if;
  update public.polls set closed_at = coalesce(closed_at, now()) where id = pid;
  return json_build_object('ok', true);
end $$;

-- las encuestas de un chat con sus resultados: cuántos por opción y, si no es anónima, quiénes; siempre lo que voté yo
create or replace function public.polls_of(cid uuid) returns json
  language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', x.id, 'message', x.message_id, 'by', x.user_id, 'q', x.question, 'options', x.options, 'anon', x.anon, 'multi', x.multi,
    'all_vote', x.all_vote, 'closes_at', x.closes_at, 'closed', public.poll_closed(x), 'closed_at', x.closed_at,
    'voters', (select count(*) from public.poll_voters(x.id)),
    'voted', (select count(distinct v.user_id) from public.poll_votes v where v.poll_id = x.id),
    'counts', (select coalesce(json_agg(c.n order by c.opt), '[]'::json) from (select g.opt, count(v.user_id) n from generate_series(0, jsonb_array_length(x.options) - 1) g(opt)
                 left join public.poll_votes v on v.poll_id = x.id and v.opt = g.opt group by g.opt) c),
    'who', case when x.anon then null else (select coalesce(json_agg(json_build_object('opt', v.opt, 'uid', v.user_id)), '[]'::json) from public.poll_votes v where v.poll_id = x.id) end,
    'mine', (select coalesce(json_agg(v.opt order by v.opt), '[]'::json) from public.poll_votes v where v.poll_id = x.id and v.user_id = auth.uid())
  ) order by x.created_at), '[]'::json)
  from public.polls x where x.chat_id = cid and public.in_chat(cid) and x.created_at > now() - interval '60 days' $$;
grant execute on function public.poll_create(uuid, text, text[], boolean, boolean, timestamptz, boolean, boolean), public.poll_vote(uuid, int[]), public.poll_close(uuid), public.polls_of(uuid) to authenticated;
revoke all on function public.poll_create(uuid, text, text[], boolean, boolean, timestamptz, boolean, boolean), public.poll_vote(uuid, int[]), public.poll_close(uuid), public.polls_of(uuid), public.poll_voters(uuid), public.poll_closed(public.polls) from public, anon;

-- ---------- la extensión de prueba (el dueño, 24/11/2026): "los agentes de otras mesas demoran demasiado en llamar a los news" ----------
-- Una mesa de prueba entra con un código (lo crea el dueño en Gerencia) y cada persona con su nombre tal como aparece en el CRM.
-- La extensión no tiene cuenta: llama a estas funciones con la clave pública y el código es la llave. Guarda solo news (New y Talking),
-- cuándo dejaron de serlo, las llamadas (toques en Omega/Gizat/Voiso/VoiceSpin) y la info de la campaña, que se comparte entre todas las mesas.
create table if not exists public.trial_desks (
  code       text primary key check (code ~ '^[A-Z0-9]{6}$'),
  name       text not null check (length(btrim(name)) between 2 and 40),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  active     boolean not null default true
);
-- el horario de cada mesa de prueba (como teams.hours_from/to, 15/12/2026: Toty hasta las 00:00); la extensión lo recibe en trial_board
alter table public.trial_desks add column if not exists hours_from smallint not null default 540;
alter table public.trial_desks add column if not exists hours_to smallint not null default 1050;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trial_desks_hours_ok') then
    alter table public.trial_desks add constraint trial_desks_hours_ok check (hours_from >= 0 and hours_to <= 1440 and hours_from < hours_to);
  end if;
end $$;
create table if not exists public.trial_people (
  desk       text not null references public.trial_desks(code) on delete cascade,
  name       text not null check (length(btrim(name)) between 2 and 80),
  role       text not null default 'agent' check (role in ('agent', 'tl')),
  device     text,
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  primary key (desk, name)
);
create table if not exists public.trial_news (
  desk          text not null references public.trial_desks(code) on delete cascade,
  brand         text not null default 'Novara Markets',
  client_id     text not null,
  name          text,
  country       text,
  reg           text,            -- AAAA-MM-DD HH:MM, como en el CRM
  agent         text,            -- el Sales Rep del CRM (el nombre con el que entra el agente)
  camp          text,
  aff           text,
  status        text,            -- New o Talking
  first_seen    timestamptz not null default now(),
  first_seen_by text,
  last_seen     timestamptz not null default now(),
  left_new_at   timestamptz,     -- dejó de ser new (otro status, o desapareció de la lista)
  first_call_at timestamptz,     -- la primera llamada que se vio (toque, o paso a Talking)
  first_call_by text,
  primary key (desk, brand, client_id)
);
create index if not exists trial_news_reg on public.trial_news (desk, reg);
create table if not exists public.trial_calls (
  id        bigserial primary key,
  desk      text not null references public.trial_desks(code) on delete cascade,
  agent     text not null,
  brand     text not null default 'Novara Markets',
  client_id text not null,
  line      text not null check (line in ('omega', 'gizat', 'voiso', 'voicespin')),
  at        timestamptz not null
);
create index if not exists trial_calls_day on public.trial_calls (desk, at);
-- VoiceSpin también en la prueba (el dueño, 17/12/2026: "Agregaron un nuevo VOIP. 'VoiceSpin' debemos contarlo en todo el software"):
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.trial_calls'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%omega%' and pg_get_constraintdef(oid) not like '%voicespin%' loop
    perform set_config('lock_timeout', '5s', true); -- si la tabla está ocupada, falla enseguida en vez de frenar a la mesa (se vuelve a correr)
    execute format('alter table public.trial_calls drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.trial_calls'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%voicespin%') then
    alter table public.trial_calls add constraint trial_calls_line_check check (line in ('omega', 'gizat', 'voiso', 'voicespin'));
  end if;
end $$;
alter table public.trial_desks enable row level security;
alter table public.trial_people enable row level security;
alter table public.trial_news enable row level security;
alter table public.trial_calls enable row level security;
-- nadie lee las tablas directo: todo por funciones (el dueño y los directores ven el resumen con trial_desks_list)
drop policy if exists trial_desks_read on public.trial_desks;
create policy trial_desks_read on public.trial_desks for select to authenticated using ((select public.is_global()) or coalesce((select public.my_role()), '') = 'director');

-- la mesa "Pruebas": dueña de la info de campaña que cargan las mesas de prueba (compartida con todas)
insert into public.teams (name, invite_code, slug, active) select 'Pruebas', 'PRUEBAS-' || upper(substr(encode(gen_random_bytes(3), 'hex'), 1, 5)), 'pruebas', false
  where not exists (select 1 from public.teams where slug = 'pruebas');

create or replace function public._trial_desk(cd text) returns text language sql stable security definer set search_path = public
  as $$ select d.code from public.trial_desks d where d.code = upper(btrim(coalesce(cd, ''))) and d.active $$;
create or replace function public._trial_now_mvd() returns text language sql stable set search_path = ''
  as $$ select to_char(now() at time zone 'America/Montevideo', 'YYYY-MM-DD') $$;

-- el dueño crea una mesa de prueba: devuelve el código (6 letras y números)
create or replace function public.trial_desk_create(nm text) returns json
  language plpgsql security definer set search_path = public as $$
declare c text; n text := public._clip(nm, 40);
begin
  if not public.is_global() or coalesce(public.my_role(), '') <> 'admin' then raise exception 'Solo el dueño'; end if;
  if n is null or length(n) < 2 then raise exception 'NOMBRE: falta el nombre de la mesa'; end if;
  loop
    c := upper(translate(substr(encode(gen_random_bytes(6), 'base64'), 1, 6), '+/=0O1Il', 'ABCDEFGH'));
    exit when not exists (select 1 from public.trial_desks where code = c);
  end loop;
  insert into public.trial_desks (code, name, created_by) values (c, n, auth.uid());
  return json_build_object('ok', true, 'code', c, 'name', n);
end $$;
revoke all on function public.trial_desk_create(text) from public, anon;
grant execute on function public.trial_desk_create(text) to authenticated;

-- entrar con el código y el nombre (el que aparece en el CRM como Sales Rep)
create or replace function public.trial_join(code text, nm text, rl text, device text) returns json
  language plpgsql security definer set search_path = public as $$
declare d text := public._trial_desk(code); n text := public._clip(nm, 80); r text := case when rl = 'tl' then 'tl' else 'agent' end;
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  if n is null or length(n) < 2 then return json_build_object('ok', false, 'err', 'Falta tu nombre (como aparece en el CRM)'); end if;
  insert into public.trial_people (desk, name, role, device) values (d, n, r, public._clip(device, 80))
    on conflict (desk, name) do update set role = excluded.role, device = excluded.device, last_seen = now();
  return json_build_object('ok', true, 'desk', (select k.name from public.trial_desks k where k.code = d), 'code', d, 'name', n, 'role', r);
end $$;

-- lo que vio la extensión: solo news (New y Talking) y FTD; cualquier otro status (o desaparecer de la lista) = dejó de ser new. Y las llamadas (ln).
-- Devuelve los news nuevos de este agente (fresh), para avisarle
create or replace function public.trial_seen(code text, nm text, rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare d text := public._trial_desk(code); n text := public._clip(nm, 80); r jsonb; cid text; br text; st text; k text; rg text; ag text; cur record;
  n_new int := 0; n_chg int := 0; fresh jsonb := '[]'::jsonb; ln text; at_ timestamptz; fa text;
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then raise exception 'BAD: de a 500'; end if;
  update public.trial_people set last_seen = now() where desk = d and name = n;
  for r in select * from jsonb_array_elements(rows) loop
    cid := public._clip(r->>'id', 60); if cid is null then continue; end if;
    br := coalesce(public._clip(r->>'brand', 40), 'Novara Markets');
    ln := r->>'ln';
    if ln in ('omega', 'gizat', 'voiso', 'voicespin') then -- una llamada
      at_ := case when r->>'at' ~ '^\d{4}-\d\d-\d\dT' then least((r->>'at')::timestamptz, now() + interval '1 minute') else now() end;
      -- de a uno por agente, lead y línea: si el mismo toque llega dos veces a la vez (un reintento), el segundo ya ve al primero y no se guarda (15/12/2026)
      perform pg_advisory_xact_lock(hashtext('trial_call|' || d || '|' || n || '|' || cid || '|' || ln));
      if not exists (select 1 from public.trial_calls c where c.desk = d and c.agent = n and c.client_id = cid and c.line = ln and abs(extract(epoch from c.at - at_)) < 30) then
        insert into public.trial_calls (desk, agent, brand, client_id, line, at) values (d, n, br, cid, ln, at_);
        update public.trial_news set first_call_at = least(coalesce(first_call_at, at_), at_), first_call_by = coalesce(first_call_by, n) where desk = d and brand = br and client_id = cid;
      end if;
      continue;
    end if;
    if coalesce(r->>'gone', '') in ('1', 'true') then
      update public.trial_news set left_new_at = now() where desk = d and brand = br and client_id = cid and left_new_at is null;
      if found then n_chg := n_chg + 1; end if;
      continue;
    end if;
    st := public.crm_canon(public._clip(r->>'status', 60));
    if public.crm_not_sales(st) then st := null; end if;
    k := public.crm_key(st);
    fa := public._clip(r->>'ftd', 16);
    rg := public._clip(r->>'reg', 16);
    if rg is not null and rg !~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' then rg := null; end if;
    ag := public._clip(r->>'agent', 80);
    select * into cur from public.trial_news where desk = d and brand = br and client_id = cid for update;
    if st is not null and not (k like 'new%' or k = 'talking') or fa is not null then -- otro status o depositó: dejó de ser new
      if found and cur.left_new_at is null then
        update public.trial_news set left_new_at = now(), last_seen = now(), agent = coalesce(ag, agent), status = case when fa is not null then 'FTD' else status end,
          first_call_at = coalesce(first_call_at, now()), first_call_by = coalesce(first_call_by, ag, agent) where desk = d and brand = br and client_id = cid;
        n_chg := n_chg + 1;
      end if;
      continue;
    end if;
    if st is null then continue; end if;
    if not found then
      insert into public.trial_news (desk, brand, client_id, name, country, reg, agent, camp, aff, status, first_seen_by, first_call_at, first_call_by)
        values (d, br, cid, public._clip(r->>'name', 120), public._clip(r->>'country', 60), rg, ag, public._clip(r->>'camp', 120), public._clip(r->>'aff', 60), st, n,
                case when k = 'talking' then now() end, case when k = 'talking' then coalesce(ag, n) end)
        on conflict do nothing;
      n_new := n_new + 1;
      if k like 'new%' and ag is not null and lower(ag) = lower(n) then fresh := fresh || jsonb_build_object('id', cid, 'name', public._clip(r->>'name', 120), 'country', public._clip(r->>'country', 60), 'reg', rg); end if;
    else
      if cur.left_new_at is not null then -- new una sola vez: la fila se toma, el status no
        update public.trial_news set last_seen = now(), agent = coalesce(ag, agent), name = coalesce(public._clip(r->>'name', 120), name) where desk = d and brand = br and client_id = cid;
        continue;
      end if;
      update public.trial_news set name = coalesce(public._clip(r->>'name', 120), name), country = coalesce(public._clip(r->>'country', 60), country), reg = coalesce(rg, reg),
        agent = coalesce(ag, agent), camp = coalesce(public._clip(r->>'camp', 120), camp), aff = coalesce(public._clip(r->>'aff', 60), aff), status = st, last_seen = now(),
        first_call_at = case when k = 'talking' then coalesce(first_call_at, now()) else first_call_at end,
        first_call_by = case when k = 'talking' then coalesce(first_call_by, ag, agent) else first_call_by end
        where desk = d and brand = br and client_id = cid;
      if st is distinct from cur.status then n_chg := n_chg + 1; end if;
    end if;
  end loop;
  return json_build_object('ok', true, 'new', n_new, 'changed', n_chg, 'fresh', fresh);
end $$;

-- el tablero de la mesa de prueba: los que siguen en New (y hace cuánto), y la velocidad al new de hoy por agente
create or replace function public.trial_board(code text) returns json
  language plpgsql stable security definer set search_path = public as $$
declare d text := public._trial_desk(code); te text := public._trial_now_mvd(); out json;
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  select json_build_object('ok', true, 'desk', (select k.name from public.trial_desks k where k.code = d), 'day', te,
    'hours', (select json_build_object('from', k.hours_from, 'to', k.hours_to) from public.trial_desks k where k.code = d),
    'news', coalesce((select json_agg(json_build_object('id', x.client_id, 'name', x.name, 'country', x.country, 'agent', x.agent, 'reg', x.reg, 'since', x.first_seen,
        'talking', public.crm_key(x.status) = 'talking', 'called', x.first_call_at is not null, 'min', round(extract(epoch from now() - coalesce(
          case when x.reg ~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$' then (x.reg || ':00')::timestamp at time zone 'America/Montevideo' end, x.first_seen)) / 60)) order by x.first_seen desc)
      from public.trial_news x where x.desk = d and x.left_new_at is null and x.last_seen > now() - interval '2 days'
        -- solo los de la gente de la mesa (los que entraron con la extensión): la lista del team leader puede traer news de todas las mesas
        -- (15/12/2026: "a Gonzalo Gu, el nuevo TL, le están llegando notificaciones de los news de todas las mesas")
        and exists (select 1 from public.trial_people p where p.desk = d and lower(btrim(p.name)) = lower(btrim(x.agent)))), '[]'::json),
    'agents', coalesce((select json_agg(json_build_object('name', a.name, 'role', a.role, 'news', a.news, 'called', a.called, 'calls', a.calls, 'med', a.med, 'p90', a.p90, 'slow', a.slow, 'last', a.last) order by a.news desc, a.name)
      from (select p.name, p.role,
          (select count(*) from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te) news,
          (select count(*) from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te and x.first_call_at is not null) called,
          (select count(*) from public.trial_calls c where c.desk = d and c.agent = p.name and c.at >= (te || ' 00:00')::timestamp at time zone 'America/Montevideo') calls,
          (select percentile_cont(0.5) within group (order by m) from (select extract(epoch from x.first_call_at - ((x.reg || ':00')::timestamp at time zone 'America/Montevideo')) / 60 m
             from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te and x.reg ~ ':' and x.first_call_at is not null) q where m between 0 and 1440) med,
          (select percentile_cont(0.9) within group (order by m) from (select extract(epoch from x.first_call_at - ((x.reg || ':00')::timestamp at time zone 'America/Montevideo')) / 60 m
             from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te and x.reg ~ ':' and x.first_call_at is not null) q where m between 0 and 1440) p90,
          (select count(*) from public.trial_news x where x.desk = d and lower(x.agent) = lower(p.name) and left(x.reg, 10) = te and x.reg ~ ':' and x.first_call_at is not null
             and extract(epoch from x.first_call_at - ((x.reg || ':00')::timestamp at time zone 'America/Montevideo')) / 60 > 5) slow,
          (select max(c.at) from public.trial_calls c where c.desk = d and c.agent = p.name) last
        from public.trial_people p where p.desk = d) a), '[]'::json)) into out;
  return out;
end $$;

-- la info de la campaña del cliente (compartida entre todas las mesas): la suya y las otras del afiliador en su país
drop function if exists public.trial_camp(text, text, text, text);
create or replace function public.trial_camp(code text, aff_ text, camp_ text, country_ text, cid_ text default null) returns json
  language plpgsql stable security definer set search_path = public as $$
declare d text := public._trial_desk(code); a text := public._clip(aff_, 60); c text := public._clip(camp_, 120); p text := public._clip(country_, 60); x record; cl json := null;
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  if cid_ is not null then -- lo que la mesa sabe del cliente (si lo vio en una lista): completa lo que no vino
    select * into x from public.trial_news n where n.desk = d and n.client_id = public._clip(cid_, 60) order by n.last_seen desc limit 1;
    if found then a := coalesce(a, x.aff); c := coalesce(c, x.camp); p := coalesce(p, x.country);
      cl := json_build_object('name', x.name, 'country', x.country, 'aff', x.aff, 'camp', x.camp, 'agent', x.agent, 'status', case when x.left_new_at is not null then 'Dejó de ser new' else x.status end, 'reg', x.reg, 'called', x.first_call_at is not null); end if;
  end if;
  if a is null then return json_build_object('ok', true, 'camps', '[]'::json, 'cl', cl); end if;
  return json_build_object('ok', true, 'aff', a, 'camp', c, 'country', p, 'cl', cl, 'camps', coalesce((select json_agg(json_build_object('camp', y.camp, 'min', y.min_amount, 'ad', y.ad_text, 'mine', lower(y.camp) = lower(coalesce(c, ''))) order by (lower(y.camp) = lower(coalesce(c, ''))) desc, y.camp)
    from (select distinct on (lower(i.camp)) i.camp, i.min_amount, i.ad_text from public.campaign_info i where lower(i.aff) = lower(a) and (p is null or lower(i.country) = lower(p) or i.country = '')
          order by lower(i.camp), (i.min_amount is not null) desc, i.updated_at desc) y), '[]'::json));
end $$;
create or replace function public.trial_camp_set(code text, nm text, aff_ text, camp_ text, country_ text, min_ text, ad_ text) returns json
  language plpgsql security definer set search_path = public as $$
declare d text := public._trial_desk(code); t uuid; a text := public._clip(aff_, 60); c text := public._clip(camp_, 120); p text := coalesce(public._clip(country_, 60), '');
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  if a is null or c is null then return json_build_object('ok', false, 'err', 'Falta el afiliador o la campaña'); end if;
  select id into t from public.teams where slug = 'pruebas';
  insert into public.campaign_info (team_id, aff, camp, country, min_amount, ad_text, created_by, updated_by)
    values (t, a, c, p, public._clip(min_, 60), public._clip(ad_, 2000), null, null)
    on conflict (team_id, aff, camp, country) do update set min_amount = excluded.min_amount, ad_text = excluded.ad_text, updated_at = now();
  return json_build_object('ok', true);
end $$;

-- la página de invitación: quién invita (el dueño, con su foto)
create or replace function public.trial_invite() returns json
  language sql stable security definer set search_path = public as $$
  select json_build_object('name', p.name, 'mime', a.mime, 'data', a.data)
  from public.profiles p left join public.avatars a on a.user_id = p.id
  where p.global and p.role = 'admin' order by p.created_at limit 1 $$;

-- el dueño y los directores: las mesas de prueba con su gente y su velocidad al new de hoy
create or replace function public.trial_desks_list() returns json
  language sql stable security definer set search_path = public as $$
  select case when public.is_global() or coalesce(public.my_role(), '') = 'director' then coalesce((select json_agg(json_build_object(
      'code', d.code, 'name', d.name, 'created_at', d.created_at, 'people', (select count(*) from public.trial_people p where p.desk = d.code),
      'news_today', (select count(*) from public.trial_news x where x.desk = d.code and left(x.reg, 10) = public._trial_now_mvd()),
      'in_new', (select count(*) from public.trial_news x where x.desk = d.code and x.left_new_at is null and x.last_seen > now() - interval '2 days'),
      'med', (select percentile_cont(0.5) within group (order by m) from (select extract(epoch from x.first_call_at - ((x.reg || ':00')::timestamp at time zone 'America/Montevideo')) / 60 m
         from public.trial_news x where x.desk = d.code and left(x.reg, 10) = public._trial_now_mvd() and x.reg ~ ':' and x.first_call_at is not null) q where m between 0 and 1440),
      'last', (select max(p.last_seen) from public.trial_people p where p.desk = d.code)) order by d.created_at desc) from public.trial_desks d where d.active), '[]'::json)
    else '[]'::json end $$;
revoke all on function public.trial_desks_list() from public, anon;
grant execute on function public.trial_desks_list() to authenticated;
-- las de la extensión: con la clave pública (el código es la llave)
-- las transacciones que lee el team leader de prueba (el dueño, 15/12/2026: "que pueda subir transactions, aunque aun no pueda ver nada
-- dentro de Vitalis"): solo los FTD aprobados de la tabla de Transactions, sin nombres. Se guardan para después; por ahora nadie las muestra.
-- Un FTD de un lead que estaba en New lo saca de New (status FTD), como cuando se ve en una lista.
create table if not exists public.trial_ftds (
  desk       text not null references public.trial_desks(code) on delete cascade,
  brand      text not null default 'Novara Markets',
  client_id  text not null,
  tx         text not null default '',
  day        date not null,
  tm         text,
  amount     numeric,
  country    text,
  aff        text,
  camp       text,
  reg        text,
  agent      text,
  seen_by    text,
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  primary key (desk, brand, client_id, tx)
);
alter table public.trial_ftds enable row level security;
create or replace function public.trial_ftds(code text, nm text, rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare d text := public._trial_desk(code); r jsonb; cid text; br text; n_new int := 0; rg text; dy date;
begin
  if d is null then return json_build_object('ok', false, 'err', 'Ese código no existe'); end if;
  if not exists (select 1 from public.trial_people p where p.desk = d and p.name = public._clip(nm, 80) and p.role = 'tl') then return json_build_object('ok', false, 'err', 'Solo el team leader de prueba'); end if;
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then raise exception 'BAD: de a 500'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    cid := public._clip(r->>'id', 60); if cid is null then continue; end if;
    if coalesce(r->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then continue; end if;
    dy := (r->>'date')::date; if dy > current_date + 1 or dy < current_date - 400 then continue; end if;
    br := coalesce(public._clip(r->>'brand', 40), 'Novara Markets');
    rg := public._clip(r->>'reg', 16); if rg is not null and rg !~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' then rg := null; end if;
    insert into public.trial_ftds as f (desk, brand, client_id, tx, day, tm, amount, country, aff, camp, reg, agent, seen_by)
      values (d, br, cid, coalesce(public._clip(r->>'tx', 80), ''), dy, public._clip(r->>'time', 8),
              case when r->>'amount' ~ '^-?\d+(\.\d+)?$' then (r->>'amount')::numeric end,
              public._clip(r->>'country', 60), public._clip(r->>'aff', 60), public._clip(r->>'camp', 120), rg, public._clip(r->>'agent', 80), public._clip(nm, 80))
      on conflict (desk, brand, client_id, tx) do update set last_seen = now(), agent = coalesce(excluded.agent, f.agent), amount = coalesce(excluded.amount, f.amount);
    if (select f.first_seen = f.last_seen from public.trial_ftds f where f.desk = d and f.brand = br and f.client_id = cid and f.tx = coalesce(public._clip(r->>'tx', 80), '')) then n_new := n_new + 1; end if;
    update public.trial_news set left_new_at = coalesce(left_new_at, now()), status = 'FTD', first_call_at = coalesce(first_call_at, now()), first_call_by = coalesce(first_call_by, agent)
      where desk = d and brand = br and client_id = cid and (left_new_at is null or status is distinct from 'FTD');
  end loop;
  return json_build_object('ok', true, 'new', n_new);
end $$;
revoke all on function public.trial_ftds(text, text, jsonb) from public;
grant execute on function public.trial_ftds(text, text, jsonb) to anon, authenticated;
grant execute on function public.trial_join(text, text, text, text), public.trial_seen(text, text, jsonb), public.trial_board(text), public.trial_camp(text, text, text, text, text), public.trial_camp_set(text, text, text, text, text, text, text), public.trial_invite() to anon, authenticated;
revoke all on function public._trial_desk(text) from public, anon;

-- ---------- sin nombres de clientes (el dueño, 25/11/2026: "saquemos el nombre de los clientes en todo Vitalis") ----------
-- La extensión y la app ya no los mandan; por si algo viejo los manda, la base los descarta siempre. Lo guardado se borró una vez (update … set name = null).
create or replace function public.strip_client_name() returns trigger language plpgsql set search_path = '' as $$
begin new.name := null; return new; end $$;
drop trigger if exists sales_no_name on public.sales;
create trigger sales_no_name before insert or update of name on public.sales for each row execute function public.strip_client_name();
drop trigger if exists leads_no_name on public.leads;
create trigger leads_no_name before insert or update of name on public.leads for each row execute function public.strip_client_name();
drop trigger if exists crm_clients_no_name on public.crm_clients;
create trigger crm_clients_no_name before insert or update of name on public.crm_clients for each row execute function public.strip_client_name();
drop trigger if exists trial_news_no_name on public.trial_news;
create trigger trial_news_no_name before insert or update of name on public.trial_news for each row execute function public.strip_client_name();

-- ---------- Banking 2 (pedidos del encargado de Banking, 25/11/2026) ----------
-- Rutas dentro de un procesador (PayPros → Cash y Bank): un procesador con parent_id es una ruta del padre; una falla del padre tapa a sus rutas.
alter table public.processors add column if not exists parent_id uuid references public.processors(id) on delete cascade;
-- El mismo nombre de método puede existir con otro tipo (Banco Popular en efectivo y Banco Popular digital).
alter table public.pay_methods drop constraint if exists pay_methods_team_id_name_key;
create unique index if not exists pay_methods_uniq on public.pay_methods (team_id, lower(btrim(name)), coalesce(kind, ''));
-- El orden recomendado por banco es la lista entera de opciones (procesador · método) arrastrada por el admin; "mejor no usar" se fue: esos van últimos.
alter table public.banks drop constraint if exists banks_use_pm_check;
alter table public.banks add constraint banks_use_pm_check check (jsonb_typeof(use_pm) = 'array' and jsonb_array_length(use_pm) <= 120);
-- Una falla (o vuelta) de varios métodos a la vez: un solo aviso, con la lista
alter table public.pay_incidents add column if not exists method_ids uuid[] not null default '{}';

create or replace function public._pay_set(pid uuid, mid uuid, falla boolean, n text, c text[]) returns text[]
  language plpgsql security definer set search_path = public as $$
declare st text; fc text[]; scope text[]; nf text[]; nst text;
begin
  if mid is null then
    select status, fail_countries, countries into st, fc, scope from public.processors where id = pid;
  else
    select pm.status, pm.fail_countries, case when cardinality(pm.countries) > 0 then pm.countries else p.countries end into st, fc, scope
      from public.processor_methods pm join public.processors p on p.id = pm.processor_id where pm.processor_id = pid and pm.method_id = mid;
    if not found then raise exception 'METODO: ese procesador no tiene ese método'; end if;
  end if;
  if cardinality(scope) = 0 then scope := array['Colombia','México','Chile','Panamá','Guatemala','Costa Rica','Perú']; end if;
  if falla then
    nst := 'falla';
    if cardinality(c) = 0 or (st = 'falla' and cardinality(fc) = 0) then nf := '{}';
    elsif st = 'falla' then nf := (select array_agg(distinct x order by x) from unnest(fc || c) x);
    else nf := c; end if;
    if cardinality(nf) > 0 and scope <@ nf then nf := '{}'; end if;
  elsif cardinality(c) = 0 or st <> 'falla' then
    nst := 'ok'; nf := '{}';
  else
    nf := (select coalesce(array_agg(x order by x), '{}') from unnest(case when cardinality(fc) = 0 then scope else fc end) x where x <> all (c));
    nst := case when cardinality(nf) = 0 then 'ok' else 'falla' end;
  end if;
  if mid is null then
    update public.processors set status = nst, fail_countries = nf, status_note = case when falla then case when st = 'falla' then coalesce(n, status_note) else n end when nst = 'falla' then status_note end,
      status_at = now(), status_by = auth.uid(), updated_at = now() where id = pid;
  else
    update public.processor_methods set status = nst, fail_countries = nf, status_note = case when falla then case when st = 'falla' then coalesce(n, status_note) else n end when nst = 'falla' then status_note end,
      status_at = now(), status_by = auth.uid() where processor_id = pid and method_id = mid;
  end if;
  return nf;
end $$;
revoke all on function public._pay_set(uuid, uuid, boolean, text, text[]) from public, anon, authenticated;

-- varios métodos a la vez (mids vacío = todo el procesador); pay_report(pid, mid, …) sigue andando igual
create or replace function public.pay_report_many(pid uuid, mids uuid[], falla boolean, note text default null, cs text[] default null) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team(); n text := nullif(left(btrim(coalesce(note, '')), 1000), ''); iid uuid; m uuid; nf text[];
  c text[] := coalesce((select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(cs, '{}')) x where btrim(x) <> ''), '{}');
  ms uuid[] := coalesce((select array_agg(distinct x) from unnest(coalesce(mids, '{}')) x), '{}');
begin
  if not public.pay_editor() then raise exception 'Solo el administrador o el team leader'; end if;
  if not exists (select 1 from public.processors where id = pid and team_id = t) then raise exception 'PROC: no existe ese procesador'; end if;
  if cardinality(ms) = 0 then nf := public._pay_set(pid, null, falla, n, c);
  else foreach m in array ms loop nf := public._pay_set(pid, m, falla, n, c); end loop; end if;
  insert into public.pay_incidents (team_id, processor_id, method_id, method_ids, kind, note, countries, created_by)
  values (t, pid, case when cardinality(ms) = 1 then ms[1] end, ms, case when falla then 'falla' else 'vuelve' end, n, c, auth.uid()) returning id into iid;
  return json_build_object('ok', true, 'id', iid, 'fail_countries', nf);
end $$;
create or replace function public.pay_report(pid uuid, mid uuid, falla boolean, note text default null, cs text[] default null) returns json
  language sql security definer set search_path = public as $$
  select public.pay_report_many(pid, case when mid is null then '{}'::uuid[] else array[mid] end, falla, note, cs) $$;
revoke all on function public.pay_report_many(uuid, uuid[], boolean, text, text[]) from public, anon;
grant execute on function public.pay_report_many(uuid, uuid[], boolean, text, text[]) to authenticated;

-- ---------- Knowledgebase (pedido del dueño, 25/11/2026): guías para el agente, formato blog, muy visual ----------
-- Artículos por tema con bloques (texto, paso a paso con galería, decir / no decir, video por link, checklist, pregunta).
-- Escriben admin y team leader, y quien el admin marque (profiles.kb_editor). Lo lee la mesa; un artículo global lo ven todas las mesas.
-- "Ruta del nuevo": los artículos con `ruta` (orden) forman los primeros pasos del agente nuevo; cada uno marca "Lo leí" (kb_reads).
alter table public.profiles add column if not exists kb_editor boolean not null default false;
create or replace function public.kb_editor() returns boolean language sql stable security definer set search_path = public
  as $$ select coalesce(public.my_role(), '') in ('admin', 'leader') or exists (select 1 from public.profiles p where p.id = auth.uid() and p.kb_editor and p.active) $$;
grant execute on function public.kb_editor() to authenticated;
revoke all on function public.kb_editor() from public, anon;

create table if not exists public.kb_articles (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  global     boolean not null default false,
  topic      text not null default 'vitalis' check (length(topic) <= 40),
  title      text not null check (length(title) between 1 and 120),
  summary    text check (length(summary) <= 300),
  blocks     jsonb not null default '[]' check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) <= 60 and pg_column_size(blocks) <= 400000),
  published  boolean not null default false,
  ruta       integer check (ruta is null or ruta between 1 and 99),
  sort       integer not null default 0,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists kb_articles_team on public.kb_articles (team_id, published, topic);
create table if not exists public.kb_files (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  article_id uuid not null references public.kb_articles(id) on delete cascade,
  mime       text not null check (mime in ('image/webp', 'image/jpeg', 'image/png')),
  data       text not null check (length(data) <= 1400000),
  w          integer, h integer,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists kb_files_art on public.kb_files (article_id);
create table if not exists public.kb_reads (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  article_id uuid not null references public.kb_articles(id) on delete cascade,
  read_at    timestamptz not null default now(),
  primary key (user_id, article_id)
);
create table if not exists public.kb_votes (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  article_id uuid not null references public.kb_articles(id) on delete cascade,
  ok         boolean not null,
  created_at timestamptz not null default now(),
  primary key (user_id, article_id)
);
alter table public.kb_articles enable row level security;
alter table public.kb_files    enable row level security;
alter table public.kb_reads    enable row level security;
alter table public.kb_votes    enable row level security;
-- lee: lo publicado de la mesa o global; el que escribe ve también los borradores de su mesa. Escribe: el editor, en su mesa.
drop policy if exists kb_art_read on public.kb_articles;
create policy kb_art_read on public.kb_articles for select to authenticated
  using ((published and (global or team_id = (select public.my_team()))) or (team_id = (select public.my_team()) and (select public.kb_editor())));
drop policy if exists kb_art_write on public.kb_articles;
create policy kb_art_write on public.kb_articles for all to authenticated
  using (team_id = (select public.my_team()) and (select public.kb_editor())) with check (team_id = (select public.my_team()) and (select public.kb_editor()));
drop policy if exists kb_files_read on public.kb_files;
create policy kb_files_read on public.kb_files for select to authenticated
  using (exists (select 1 from public.kb_articles a where a.id = article_id)); -- la misma visibilidad que el artículo
drop policy if exists kb_files_write on public.kb_files;
create policy kb_files_write on public.kb_files for all to authenticated
  using (team_id = (select public.my_team()) and (select public.kb_editor())) with check (team_id = (select public.my_team()) and (select public.kb_editor()));
drop policy if exists kb_reads_own on public.kb_reads;
create policy kb_reads_own on public.kb_reads for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists kb_reads_lead on public.kb_reads;
create policy kb_reads_lead on public.kb_reads for select to authenticated using ((select public.kb_editor()) and public.in_my_team(user_id)); -- quién va por dónde
drop policy if exists kb_votes_own on public.kb_votes;
create policy kb_votes_own on public.kb_votes for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists kb_votes_read on public.kb_votes;
create policy kb_votes_read on public.kb_votes for select to authenticated using (exists (select 1 from public.kb_articles a where a.id = article_id and a.team_id = (select public.my_team())));
-- la cuenta de "me sirvió / no me quedó claro" por artículo (sin quién)
create or replace function public.kb_stats() returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', a.id, 'ok', (select count(*) from public.kb_votes v where v.article_id = a.id and v.ok), 'no', (select count(*) from public.kb_votes v where v.article_id = a.id and not v.ok),
    'reads', (select count(*) from public.kb_reads r where r.article_id = a.id))), '[]'::json)
  from public.kb_articles a where a.team_id = public.my_team() and public.kb_editor() $$;
grant execute on function public.kb_stats() to authenticated;
revoke all on function public.kb_stats() from public, anon;

-- Knowledgebase al estilo LiveChat (25/11/2026): categorías propias (nombre + ícono) y el artículo escrito como documento (HTML limpio en `body`)
create table if not exists public.kb_categories (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id),
  global     boolean not null default false,
  name       text not null check (length(name) between 1 and 60),
  icon       text not null default 'book' check (length(icon) <= 20),
  descr      text check (length(descr) <= 200),
  sort       integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.kb_categories enable row level security;
drop policy if exists kb_cat_read on public.kb_categories;
create policy kb_cat_read on public.kb_categories for select to authenticated using (global or team_id = (select public.my_team()));
drop policy if exists kb_cat_write on public.kb_categories;
create policy kb_cat_write on public.kb_categories for all to authenticated
  using (team_id = (select public.my_team()) and (select public.kb_editor())) with check (team_id = (select public.my_team()) and (select public.kb_editor()));
alter table public.kb_articles add column if not exists category_id uuid references public.kb_categories(id) on delete set null;
alter table public.kb_articles add column if not exists body text not null default '';
alter table public.kb_articles drop constraint if exists kb_articles_body_check;
alter table public.kb_articles add constraint kb_articles_body_check check (length(body) <= 400000);
create index if not exists kb_articles_cat on public.kb_articles (category_id);

-- Sin perfil del cliente (el dueño, 26/11/2026): Vitalis se enfoca en la campaña, no en el cliente. La tabla y la función se borran con lo guardado.
drop function if exists public.prof_save(text, text, jsonb);
drop table if exists public.client_profiles;

-- ---------- Banking 3 (el dueño, 26/11/2026): procesadores, sub-procesadores, métodos y bancos, todo editable y por país ----------
-- Un método es un renglón propio del procesador (o del sub-procesador, que es un procesador con parent_id), con UN país:
-- "Nequi · Colombia" y "Nequi · Panamá" conviven en la misma caja. Se ordena arrastrando (sort). El catálogo compartido (pay_methods +
-- processor_methods) se migra acá y se borra.
create table if not exists public.methods (
  id           uuid primary key default gen_random_uuid(),
  team_id      uuid not null default public.my_team() references public.teams(id),
  processor_id uuid not null references public.processors(id) on delete cascade,
  name         text not null check (length(btrim(name)) between 1 and 60),
  kind         text check (kind in ('efectivo', 'transferencia', 'tarjeta')),
  country      text not null default '' check (length(country) <= 40), -- '' = todos los países
  note         text check (length(note) <= 1000),
  status       text not null default 'ok' check (status in ('ok', 'falla')),
  status_note  text check (length(status_note) <= 1000),
  status_at    timestamptz,
  status_by    uuid references public.profiles(id) on delete set null,
  sort         integer not null default 0,
  src          uuid, -- de qué pay_methods vino (migración)
  created_at   timestamptz not null default now()
);
-- (methods_uniq se fue el 2/12/2026: un método ahora tiene varios países y no se pisa con otro igual en esos países: methods_guard)
create index if not exists methods_proc on public.methods (processor_id, sort);
alter table public.methods enable row level security;
drop policy if exists methods_read on public.methods;
create policy methods_read on public.methods for select to authenticated using (true);
drop policy if exists methods_write on public.methods;
create policy methods_write on public.methods for all to authenticated using ((select public.pay_editor())) with check ((select public.pay_editor()));
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'methods') then
    alter publication supabase_realtime add table public.methods;
  end if;
end $$;
-- migración: cada método asignado pasa a un renglón por país (los países del método, si no los del procesador, si no "todos")
do $$ begin
  if to_regclass('public.processor_methods') is not null then
    insert into public.methods (team_id, processor_id, name, kind, country, note, status, status_note, status_at, status_by, sort, src)
    select pm.team_id, pm.processor_id, m.name, m.kind, c.country, pm.note,
      case when pm.status = 'falla' and (cardinality(pm.fail_countries) = 0 or c.country = '' or c.country = any (pm.fail_countries)) then 'falla' else 'ok' end,
      pm.status_note, pm.status_at, pm.status_by, m.sort, m.id
    from public.processor_methods pm join public.pay_methods m on m.id = pm.method_id join public.processors p on p.id = pm.processor_id
    cross join lateral (select unnest(case when cardinality(pm.countries) > 0 then pm.countries when cardinality(p.countries) > 0 then p.countries else array['']::text[] end) as country) c
    where not exists (select 1 from public.methods x where x.processor_id = pm.processor_id and x.src = m.id and x.country = c.country)
    on conflict do nothing;
    -- el orden por banco: {p, m} viejo → {m: el renglón de ese procesador en el país del banco}
    update public.banks b set
      use_pm = coalesce((select jsonb_agg(jsonb_build_object('m', x.id) order by e.ord) from jsonb_array_elements(b.use_pm) with ordinality e(v, ord)
        join lateral (select id from public.methods x where x.processor_id = nullif(e.v->>'p', '')::uuid and x.src = nullif(e.v->>'m', '')::uuid and (x.country = b.country or x.country = '' or b.country = '') order by (x.country = b.country) desc limit 1) x on true), '[]'::jsonb),
      avoid_pm = coalesce((select jsonb_agg(jsonb_build_object('m', x.id) order by e.ord) from jsonb_array_elements(b.avoid_pm) with ordinality e(v, ord)
        join lateral (select id from public.methods x where x.processor_id = nullif(e.v->>'p', '')::uuid and x.src = nullif(e.v->>'m', '')::uuid and (x.country = b.country or x.country = '' or b.country = '') order by (x.country = b.country) desc limit 1) x on true), '[]'::jsonb)
    where exists (select 1 from jsonb_array_elements(b.use_pm) e where e ? 'p') or exists (select 1 from jsonb_array_elements(b.avoid_pm) e where e ? 'p');
    -- el historial: los métodos viejos apuntan al renglón nuevo
    alter table public.pay_incidents drop constraint if exists pay_incidents_method_id_fkey;
    update public.pay_incidents i set method_id = (select x.id from public.methods x where x.processor_id = i.processor_id and x.src = i.method_id order by x.country limit 1)
      where i.method_id is not null and exists (select 1 from public.pay_methods m where m.id = i.method_id);
    update public.pay_incidents i set method_ids = coalesce((select array_agg(distinct x.id) from unnest(i.method_ids) o join public.methods x on x.processor_id = i.processor_id and x.src = o), '{}')
      where exists (select 1 from unnest(i.method_ids) o join public.pay_methods m on m.id = o);
    update public.pay_incidents set method_id = null where method_id is not null and not exists (select 1 from public.methods x where x.id = method_id);
    drop table public.processor_methods;
    drop table public.pay_methods;
  end if;
end $$;
alter table public.pay_incidents drop constraint if exists pay_incidents_method_id_fkey;
alter table public.pay_incidents add constraint pay_incidents_method_id_fkey foreign key (method_id) references public.methods(id) on delete set null;
-- la falla de un método es del método (ya tiene su país); la del procesador puede ser en todos los países o en algunos (fail_countries)
create or replace function public._pay_set(pid uuid, mid uuid, falla boolean, n text, c text[]) returns text[]
  language plpgsql security definer set search_path = public as $$
declare st text; fc text[]; scope text[]; nf text[]; nst text;
begin
  if mid is not null then
    select status into st from public.methods where id = mid and processor_id = pid;
    if not found then raise exception 'METODO: ese procesador no tiene ese método'; end if;
    update public.methods set status = case when falla then 'falla' else 'ok' end,
      status_note = case when falla then case when st = 'falla' then coalesce(n, status_note) else n end end,
      status_at = now(), status_by = auth.uid() where id = mid;
    return '{}';
  end if;
  select status, fail_countries, countries into st, fc, scope from public.processors where id = pid;
  if cardinality(scope) = 0 then scope := array['Colombia','México','Chile','Panamá','Guatemala','Costa Rica','Perú']; end if;
  if falla then
    nst := 'falla';
    if cardinality(c) = 0 or (st = 'falla' and cardinality(fc) = 0) then nf := '{}';
    elsif st = 'falla' then nf := (select array_agg(distinct x order by x) from unnest(fc || c) x);
    else nf := c; end if;
    if cardinality(nf) > 0 and scope <@ nf then nf := '{}'; end if;
  elsif cardinality(c) = 0 or st <> 'falla' then
    nst := 'ok'; nf := '{}';
  else
    nf := (select coalesce(array_agg(x order by x), '{}') from unnest(case when cardinality(fc) = 0 then scope else fc end) x where x <> all (c));
    nst := case when cardinality(nf) = 0 then 'ok' else 'falla' end;
  end if;
  update public.processors set status = nst, fail_countries = nf, status_note = case when falla then case when st = 'falla' then coalesce(n, status_note) else n end when nst = 'falla' then status_note end,
    status_at = now(), status_by = auth.uid(), updated_at = now() where id = pid;
  return nf;
end $$;
revoke all on function public._pay_set(uuid, uuid, boolean, text, text[]) from public, anon, authenticated;
-- el orden, arrastrando: pay_order('proc', ids) ordena procesadores (o sub-procesadores); pay_order('method', ids, pid) ordena los métodos de una caja y, si vienen de otra, los pasa a esa
create or replace function public.pay_order(kind text, ids uuid[], parent uuid default null) returns void
  language plpgsql security definer set search_path = public as $$
declare i int;
begin
  if not public.pay_editor() then raise exception 'Solo el administrador o el team leader'; end if;
  if kind = 'proc' then
    for i in 1..coalesce(cardinality(ids), 0) loop update public.processors set sort = i, updated_at = now() where id = ids[i]; end loop;
  elsif kind = 'method' then
    if parent is not null and not exists (select 1 from public.processors where id = parent) then raise exception 'PROC: no existe esa caja'; end if;
    for i in 1..coalesce(cardinality(ids), 0) loop
      update public.methods set sort = i, processor_id = coalesce(parent, processor_id) where id = ids[i];
    end loop;
  else raise exception 'ORDEN: proc o method'; end if;
end $$;
revoke all on function public.pay_order(text, uuid[], uuid) from public, anon;
grant execute on function public.pay_order(text, uuid[], uuid) to authenticated;

-- ---------- el piso: depósitos aprobados de las otras mesas (el dueño, 30/11/2026) ----------
-- La estación (Transactions) ve los depósitos de todo el piso. Un Sales Rep que no es de la mesa no es un "desvinculado":
-- es de otra mesa. Su venta no cuenta para la mesa, pero sí sirve: la campaña caliente del día aunque no vendamos nosotros,
-- y la actividad de cada campaña en todo el piso. Compartido entre mesas (lectura para todos); sin nombre del cliente, solo el ID.
create table if not exists public.floor_sales (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null default public.my_team() references public.teams(id), -- la mesa que lo vio
  date       date not null,
  time       text,
  client_id  text not null,
  country    text,
  aff        text,
  camp       text,
  amount     numeric(12,2),
  tx         text,
  reg        text,
  brand      text not null default 'Novara Markets',
  rep        text,  -- el Sales Rep tal como aparece en el CRM
  "desk"     text,  -- la mesa, si el CRM la dice
  created_at timestamptz not null default now()
);
create unique index if not exists floor_sales_uniq on public.floor_sales (brand, client_id);
create index if not exists floor_sales_date on public.floor_sales (date);
alter table public.floor_sales enable row level security;
drop policy if exists floor_sales_read on public.floor_sales;
create policy floor_sales_read on public.floor_sales for select to authenticated using (true);
revoke insert, update, delete on public.floor_sales from authenticated;
create or replace function public.floor_add(rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team(); r jsonb; n integer := 0; d date; am numeric;
begin
  if t is null or coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'NO_PERM: solo team leader o admin'; end if;
  if rows is null or jsonb_typeof(rows) <> 'array' then raise exception 'BAD: se esperaba una lista'; end if;
  if jsonb_array_length(rows) > 500 then raise exception 'TOO_MANY: de a 500'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    begin d := (r->>'date')::date; exception when others then d := null; end;
    begin am := (r->>'amount')::numeric; exception when others then am := null; end;
    if d is null or public._clip(r->>'id', 60) is null then continue; end if;
    -- un Sales Rep que sí es de la mesa no va al piso (la app ya lo separó, pero por las dudas)
    if exists (select 1 from public.profiles p where p.team_id = t and p.active and public._clip(r->>'rep', 80) is not null
               and (translate(lower(p.name), 'áéíóúüñ', 'aeiouun') = translate(lower(r->>'rep'), 'áéíóúüñ', 'aeiouun')
                 or translate(lower(coalesce(p.crm_name, '')), 'áéíóúüñ', 'aeiouun') = translate(lower(r->>'rep'), 'áéíóúüñ', 'aeiouun'))) then continue; end if;
    insert into public.floor_sales (team_id, date, time, client_id, country, aff, camp, amount, tx, reg, brand, rep, "desk")
      values (t, d, public._clip(r->>'time', 5), public._clip(r->>'id', 60), public._clip(r->>'country', 60), public._clip(r->>'aff', 60), public._clip(r->>'camp', 120), am,
              public._clip(r->>'tx', 60), public._clip(r->>'reg', 16), coalesce(public._clip(r->>'brand', 40), 'Novara Markets'), public._clip(r->>'rep', 80), public._clip(r->>'desk', 80))
      on conflict (brand, client_id) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return json_build_object('ok', true, 'added', n);
end $$;
revoke all on function public.floor_add(jsonb) from public, anon;
grant execute on function public.floor_add(jsonb) to authenticated;

-- Solo la mesa cuenta para la mesa (el dueño, 1/12/2026: la venta de Dayana Se entró a Team Matías desde una pestaña con el código viejo):
-- una venta nueva a nombre de alguien que no está activo en esa mesa (desvinculado, de otra mesa) no entra a sales: va al piso.
create or replace function public.sales_mesa_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select id, name, crm_name, active, team_id into p from public.profiles where id = new.user_id;
  if p.id is null or p.team_id is distinct from new.team_id or p.active then return new; end if; -- de la mesa (o de afuera: lo rechazan las reglas)
  if auth.uid() is not null and (new.team_id is distinct from public.my_team() or coalesce(public.my_role(), '') not in ('admin', 'leader')) then return new; end if; -- solo el team leader o el admin de esa mesa
  if exists (select 1 from public.sales s where s.team_id = new.team_id and s.client_id = new.client_id and lower(s.brand) = lower(coalesce(new.brand, 'Novara Markets'))) then return null; end if; -- ya estaba (una venta vieja)
  if new.client_id is not null and new.date is not null then
    insert into public.floor_sales (team_id, date, time, client_id, country, aff, camp, amount, tx, reg, brand, rep)
      values (new.team_id, new.date, new.time, new.client_id, new.country, new.aff, new.camp, new.amount, new.tx, new.reg,
              coalesce(new.brand, 'Novara Markets'), coalesce(p.crm_name, p.name))
      on conflict (brand, client_id) do nothing;
  end if;
  return null;
end $$;
drop trigger if exists sales_mesa_guard on public.sales;
create trigger sales_mesa_guard before insert on public.sales for each row execute function public.sales_mesa_guard();

-- Legalizar editable (el dueño, 1/12/2026: "necesito tener la capacidad de modificar la información para no pedirte todo cambio"):
-- lo de cada país (qué POI y POR sirven, cómo conseguirlo, las empresas y sus pasos) va en legal_info cuando alguien lo edita;
-- sin fila, la app usa lo que trae el código (LG y LG_EMP). Compartido entre mesas, como Banking: lo leen todos, lo editan admin y team leader.
create table if not exists public.legal_info (
  pais text primary key check (char_length(pais) between 1 and 40),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table if not exists public.legal_info_log ( -- cada versión que se reemplaza (para volver atrás a mano si hace falta)
  id bigserial primary key,
  pais text not null,
  data jsonb,
  by uuid,
  at timestamptz not null default now()
);
alter table public.legal_info enable row level security;
alter table public.legal_info_log enable row level security;
drop policy if exists legal_info_read on public.legal_info;
create policy legal_info_read on public.legal_info for select to authenticated using (true);
grant select on public.legal_info to authenticated;
-- sin políticas de escritura: todo pasa por legal_set; el historial no lo lee nadie desde la app
create or replace function public.legal_set(p text, d jsonb) returns json
  language plpgsql security definer set search_path = public as $$
begin
  if not public.pay_editor() then raise exception 'Solo el admin o el team leader editan legalizar'; end if;
  p := btrim(coalesce(p, ''));
  if p = '' or char_length(p) > 40 then raise exception 'PAIS'; end if;
  if d is not null and (jsonb_typeof(d) <> 'object' or octet_length(d::text) > 500000) then raise exception 'DATOS'; end if;
  insert into public.legal_info_log (pais, data, by) select pais, data, auth.uid() from public.legal_info where pais = p;
  if d is null then
    delete from public.legal_info where pais = p; -- volver a lo original
  else
    insert into public.legal_info (pais, data, updated_by, updated_at) values (p, d, auth.uid(), now())
      on conflict (pais) do update set data = excluded.data, updated_by = excluded.updated_by, updated_at = now();
  end if;
  return json_build_object('ok', true);
end $$;
revoke all on function public.legal_set(text, jsonb) from public, anon;
grant execute on function public.legal_set(text, jsonb) to authenticated;

-- ============================================================================
-- Knowledgebase ↔ banking (el dueño, 1/12/2026: "necesito poder asociar un banco o método de pago a un artículo del knowledgebase").
-- kb_articles.bk = [{t: 'banco'|'metodo', n: nombre, c: país ('' = todos)}], por nombre (sirve para un banco de la lista sin armar y para el
-- mismo método en cualquier procesador). Lo escriben los mismos que escriben guías (kb_art_write). Re-ejecutable.
alter table public.kb_articles add column if not exists bk jsonb not null default '[]'::jsonb;
alter table public.kb_articles drop constraint if exists kb_articles_bk_check;
alter table public.kb_articles add constraint kb_articles_bk_check check (jsonb_typeof(bk) = 'array' and jsonb_array_length(bk) <= 30 and length(bk::text) <= 8000);

-- ============================================================================
-- Mejoras (1/12/2026, revisión de lo que ya existe): permisos e índices. Re-ejecutable, no toca datos.
revoke all on function public.sales_mesa_guard() from public, anon, authenticated; -- es de un trigger: nadie la llama
revoke all on function public.chat_since() from public, anon;
grant execute on function public.chat_since() to authenticated;
alter function public.poll_closed(public.polls) set search_path = public;
create index if not exists agenda_user on public.agenda (user_id);
create index if not exists calls_user on public.calls (user_id, at);
create index if not exists leads_user on public.leads (user_id);
create index if not exists pings_to on public.pings (to_id);
create index if not exists pings_from on public.pings (from_id);
create index if not exists chat_reads_chat on public.chat_reads (chat_id);
create index if not exists polls_message on public.polls (message_id);
create index if not exists profiles_team on public.profiles (team_id);

-- ============================================================================
-- El análisis de la semana (el dueño, 1/12/2026: "analizar debilidades de los agentes… que te lo envíe todos los lunes";
-- a cada agente lo suyo, al team leader agente por agente). El texto lo arma la app (analisis.js) con lo que ya hay;
-- acá solo se manda: Vitalis le escribe por privado a cada agente el suyo y a los team leaders y admins todos.
-- Una vez por semana y mesa (week_reports frena al segundo que lo intenta). Re-ejecutable.
create table if not exists public.week_reports (
  team_id uuid not null references public.teams(id) on delete cascade,
  week    date not null, -- el lunes de la semana analizada
  sent_by uuid references public.profiles(id) on delete set null,
  sent_at timestamptz not null default now(),
  primary key (team_id, week)
);
alter table public.week_reports enable row level security; -- nadie la lee desde la app: solo frena el duplicado
create or replace function public._vitalis_dm(t uuid, b uuid, u uuid, txt text) returns void
  language plpgsql security definer set search_path = public as $$
declare k text := least(b::text, u::text) || ':' || greatest(b::text, u::text); c uuid;
begin
  select id into c from public.chats where team_id = t and dm_key = k;
  if c is null then insert into public.chats (team_id, kind, created_by, dm_key) values (t, 'dm', b, k) returning id into c; end if;
  insert into public.chat_members (chat_id, user_id, added_by) values (c, b, b), (c, u, b) on conflict do nothing;
  insert into public.messages (chat_id, user_id, body) values (c, b, txt);
end $$;
revoke all on function public._vitalis_dm(uuid, uuid, uuid, text) from public, anon, authenticated;
create or replace function public.week_send(w date, items jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); b uuid; x jsonb; p record; u uuid; txt text; n int := 0;
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador manda el análisis'; end if;
  if w is null or extract(isodow from w) <> 1 or w > current_date or w < current_date - 21 then raise exception 'Semana fuera de rango'; end if;
  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 200 then raise exception 'DATOS'; end if;
  begin
    insert into public.week_reports (team_id, week, sent_by) values (t, w, auth.uid());
  exception when unique_violation then return json_build_object('ok', true, 'dup', true);
  end;
  b := public.vitalis_bot(t);
  for x in select value from jsonb_array_elements(items) loop
    txt := left(btrim(coalesce(x->>'txt', '')), 2000);
    if txt = '' then continue; end if;
    if coalesce(x->>'lead', '') = 'true' then
      for p in select id from public.profiles where team_id = t and active and not bot and role in ('leader', 'admin') loop
        perform public._vitalis_dm(t, b, p.id, txt); n := n + 1;
      end loop;
    else
      begin u := (x->>'uid')::uuid; exception when others then continue; end;
      if exists (select 1 from public.profiles where id = u and team_id = t and active and not bot and role = 'agent') then
        perform public._vitalis_dm(t, b, u, txt); n := n + 1;
      end if;
    end if;
  end loop;
  return json_build_object('ok', true, 'n', n);
end $$;
revoke all on function public.week_send(date, jsonb) from public, anon;
grant execute on function public.week_send(date, jsonb) to authenticated;

-- ============================================================================
-- La previa (el dueño, 2/12/2026: "sumemos la previa… que se mande un mensaje apenas esté pronto"): al arrancar el día de trabajo,
-- Vitalis escribe en "Toda la mesa" la previa (lo de ayer, la campaña caliente y el objetivo del mes).
-- El texto (y los datos de la tarjeta de home) los arma la app (previa.js); acá se manda una sola vez por día y mesa.
-- Sin regla, tema ni guía del día (los sacó el dueño al elegir la tarjeta). Re-ejecutable.
create table if not exists public.previas (
  team_id uuid not null references public.teams(id) on delete cascade,
  date    date not null,
  body    text,          -- lo que mandó Vitalis (null: todavía no salió)
  msg_id  uuid references public.messages(id) on delete set null,
  sent_by uuid references public.profiles(id) on delete set null,
  sent_at timestamptz,
  primary key (team_id, date)
);
alter table public.previas add column if not exists data jsonb; -- lo mismo en datos: la tarjeta de home se dibuja de acá
alter table public.previas enable row level security;
drop policy if exists previas_read on public.previas;
create policy previas_read on public.previas for select to authenticated using (team_id = public.my_team() and coalesce(public.my_role(), '') <> 'director');
drop function if exists public.previa_send(date, text);
create or replace function public.previa_send(d date, txt text, data jsonb default null) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); p record; b uuid; c uuid; msg text; m uuid;
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador manda la previa'; end if;
  if d is null or d > current_date + 1 or d < current_date - 1 then raise exception 'Fecha fuera de rango'; end if;
  txt := left(btrim(coalesce(txt, '')), 1500);
  if txt = '' then raise exception 'Vacío'; end if;
  insert into public.previas (team_id, date) values (t, d) on conflict do nothing;
  select * into p from public.previas where team_id = t and date = d for update;
  if p.sent_at is not null then return json_build_object('ok', true, 'dup', true); end if;
  msg := left(txt, 2000);
  select id into c from public.chats where team_id = t and kind = 'team' order by created_at limit 1;
  if c is null then raise exception 'La mesa no tiene chat'; end if;
  b := public.vitalis_bot(t);
  insert into public.messages (chat_id, user_id, body) values (c, b, msg) returning id into m;
  if data is not null and (jsonb_typeof(data) <> 'object' or pg_column_size(data) > 16000) then data := null; end if;
  update public.previas set body = msg, data = previa_send.data, msg_id = m, sent_by = auth.uid(), sent_at = now() where team_id = t and date = d;
  return json_build_object('ok', true, 'msg', m);
end $$;
revoke all on function public.previa_send(date, text, jsonb) from public, anon;
grant execute on function public.previa_send(date, text, jsonb) to authenticated;
drop function if exists public.previa_tema(date, text); -- el tema del día se fue (2/12/2026)

-- ============================================================================
-- El cierre de Almendra (el dueño, 14/12/2026, "todo eso": "resumen automático de cierre de jornada para el chat de la mesa").
-- A la hora del cierre, el Vitalis del team leader o del admin arma con Almendra unos renglones del día (FTDs, quién vendió, el mes
-- contra el target, la campaña que anduvo y dónde buscar lates mañana; nunca clientes) y Vitalis lo escribe en "Toda la mesa".
-- Uno por día y mesa: el primero lo manda, los demás reciben dup. Re-ejecutable; no borra datos.
create table if not exists public.almendra_cierres (
  team_id uuid not null references public.teams(id) on delete cascade,
  date    date not null,
  body    text,
  msg_id  uuid references public.messages(id) on delete set null,
  sent_by uuid references public.profiles(id) on delete set null,
  sent_at timestamptz,
  primary key (team_id, date)
);
alter table public.almendra_cierres enable row level security;
drop policy if exists almendra_cierres_read on public.almendra_cierres;
create policy almendra_cierres_read on public.almendra_cierres for select to authenticated using (team_id = public.my_team() and coalesce(public.my_role(), '') <> 'director');
create or replace function public.almendra_cierre_send(d date, txt text) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); p record; b uuid; c uuid; m uuid;
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador manda el cierre'; end if;
  if d is null or d > current_date + 1 or d < current_date - 1 then raise exception 'Fecha fuera de rango'; end if;
  txt := left(btrim(coalesce(txt, '')), 1500);
  if txt = '' then raise exception 'Vacío'; end if;
  insert into public.almendra_cierres (team_id, date) values (t, d) on conflict do nothing;
  select * into p from public.almendra_cierres where team_id = t and date = d for update;
  if p.sent_at is not null then return json_build_object('ok', true, 'dup', true); end if;
  select id into c from public.chats where team_id = t and kind = 'team' order by created_at limit 1;
  if c is null then raise exception 'La mesa no tiene chat'; end if;
  b := public.vitalis_bot(t);
  insert into public.messages (chat_id, user_id, body) values (c, b, txt) returning id into m;
  update public.almendra_cierres set body = txt, msg_id = m, sent_by = auth.uid(), sent_at = now() where team_id = t and date = d;
  return json_build_object('ok', true, 'msg', m);
end $$;
revoke all on function public.almendra_cierre_send(date, text) from public, anon;
grant execute on function public.almendra_cierre_send(date, text) to authenticated;

-- ============================================================================
-- El coaching de la semana (el dueño, 2/12/2026: "sumemos … el coaching para el teamleader"): del análisis de la semana, el team
-- leader charla 10 minutos con cada agente un punto y anota lo que acordaron; la semana siguiente el análisis dice si mejoró.
-- Una fila por agente y semana analizada (el lunes). La lee el agente (la suya) y el team leader y los admins (todas).
-- La primera vez, Vitalis le escribe al agente por privado lo que acordaron. Re-ejecutable.
create table if not exists public.coaching (
  team_id uuid not null references public.teams(id) on delete cascade,
  week    date not null,  -- el lunes de la semana analizada
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind    text not null default 'otro', -- de qué punto del análisis: camp · pais · speed · dead · calls · lates · hora · ftd · otro
  k       text,                          -- la campaña (comboKey), el país o la hora
  punto   text not null check (length(punto) between 1 and 400),
  acuerdo text check (acuerdo is null or length(acuerdo) <= 600),
  done_by uuid references public.profiles(id) on delete set null,
  done_at timestamptz not null default now(),
  primary key (team_id, week, user_id)
);
alter table public.coaching enable row level security;
drop policy if exists coaching_read on public.coaching;
create policy coaching_read on public.coaching for select to authenticated
  using (team_id = (select public.my_team()) and (user_id = (select auth.uid()) or coalesce((select public.my_role()), '') in ('leader', 'admin')));
create or replace function public.coaching_set(w date, uid uuid, kind text, k text, punto text, acuerdo text) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team(); had boolean; nm text; b uuid; pt text := left(btrim(coalesce(punto, '')), 400); ac text := nullif(left(btrim(coalesce(acuerdo, '')), 600), '');
  kd text := coalesce(nullif(btrim(coalesce(kind, '')), ''), 'otro');
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then raise exception 'Solo el team leader o el administrador anota el coaching'; end if;
  if w is null or extract(isodow from w) <> 1 or w > current_date or w < current_date - 70 then raise exception 'Semana fuera de rango'; end if;
  if not exists (select 1 from public.profiles where id = uid and team_id = t and active and not bot and role = 'agent') then raise exception 'Solo con agentes de la mesa'; end if;
  if kd not in ('camp', 'pais', 'speed', 'dead', 'calls', 'lates', 'hora', 'ftd', 'otro') then kd := 'otro'; end if;
  if pt = '' then
    delete from public.coaching c where c.team_id = t and c.week = w and c.user_id = uid;
    return json_build_object('ok', true, 'deleted', true);
  end if;
  select exists (select 1 from public.coaching c where c.team_id = t and c.week = w and c.user_id = uid) into had;
  insert into public.coaching as c (team_id, week, user_id, kind, k, punto, acuerdo, done_by, done_at)
    values (t, w, uid, kd, left(nullif(btrim(coalesce(k, '')), ''), 200), pt, ac, auth.uid(), now())
    on conflict (team_id, week, user_id) do update set kind = excluded.kind, k = excluded.k, punto = excluded.punto, acuerdo = excluded.acuerdo, done_by = excluded.done_by, done_at = now();
  if not had then
    select split_part(name, ' ', 1) into nm from public.profiles where id = auth.uid();
    b := public.vitalis_bot(t);
    perform public._vitalis_dm(t, b, uid, left('lo que charlaste con ' || coalesce(nm, 'tu team leader') || E':\n• ' || pt ||
      case when ac is not null then E'\n\nlo que acordaron: ' || ac else '' end || E'\n\nla semana que viene vemos si mejoró, en rendimiento → análisis.', 2000));
  end if;
  return json_build_object('ok', true, 'new', not had);
end $$;
revoke all on function public.coaching_set(date, uuid, text, text, text, text) from public, anon;
grant execute on function public.coaching_set(date, uuid, text, text, text, text) to authenticated;

-- ---------- Íconos de los procesadores (el dueño, 2/12/2026: "iconos personalizados a los procesadores de banking… que los podamos cargar solo los administradores") ----------
-- un ícono por procesador (o sub-procesador) en pay_files con ref_kind 'icon'; lo sube, cambia o quita solo un administrador (de cualquier mesa: Banking es compartido)
alter table public.pay_files drop constraint if exists pay_files_ref_kind_check;
alter table public.pay_files add constraint pay_files_ref_kind_check check (ref_kind in ('processor', 'bank', 'incident', 'icon', 'folder', 'banklogo')); -- folder: el logo de una carpeta (abajo, pay_folders); banklogo: el de un banco (abajo)
alter table public.pay_files drop constraint if exists pay_files_icon_size;
alter table public.pay_files add constraint pay_files_icon_size check (ref_kind not in ('icon', 'folder', 'banklogo') or length(data) <= 120000);
create unique index if not exists pay_files_icon on public.pay_files (ref_id) where ref_kind = 'icon';
drop policy if exists pay_files_write on public.pay_files;
create policy pay_files_write on public.pay_files for all to authenticated
  using ((select public.pay_editor()) and ref_kind <> 'icon') with check ((select public.pay_editor()) and ref_kind <> 'icon');
drop policy if exists pay_files_icon_write on public.pay_files;
create policy pay_files_icon_write on public.pay_files for all to authenticated
  using (ref_kind = 'icon' and coalesce((select public.my_role()), '') = 'admin') with check (ref_kind = 'icon' and coalesce((select public.my_role()), '') = 'admin');
-- al borrar un procesador (también un team leader, también los sub-procesadores que se van con él) se van sus fotos y su ícono
create or replace function public.processors_files_gc() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  delete from public.pay_files where ref_id = old.id and ref_kind in ('processor', 'icon');
  return old;
end $$;
revoke all on function public.processors_files_gc() from public, anon, authenticated;
drop trigger if exists processors_files_gc on public.processors;
create trigger processors_files_gc after delete on public.processors for each row execute function public.processors_files_gc();

-- ---------- Métodos en varios países y fallas por país (el dueño, 2/12/2026: "que los métodos que agrego dentro de procesadores o
-- sub-procesadores pueda asignarlos a más de un país… al reportar fallas en procesadores o métodos no tiene por qué ser en todos los
-- países: puede ser en uno, en más de uno, en todos o ninguno") ----------
-- countries: los países del método ('{}' = todos); fail_countries: dónde falla ('{}' con status 'falla' = en todos sus países).
-- La columna country queda de antes (la nueva app la deja en '').
alter table public.methods add column if not exists countries text[] not null default '{}';
alter table public.methods add column if not exists fail_countries text[] not null default '{}';
drop index if exists public.methods_uniq;
update public.methods set countries = array[country] where country <> '' and cardinality(countries) = 0;
-- limpia los países, deja la falla dentro de los países del método y no deja dos iguales (nombre y tipo) en los mismos países de una caja
create or replace function public.methods_guard() returns trigger
  language plpgsql set search_path = public as $$
begin
  if cardinality(coalesce(new.countries, '{}')) = 0 and coalesce(new.country, '') <> '' then new.countries := array[new.country]; end if; -- una pestaña vieja
  new.countries := coalesce((select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(new.countries, '{}')) x where btrim(x) <> ''), '{}');
  new.fail_countries := coalesce((select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(new.fail_countries, '{}')) x
    where btrim(x) <> '' and (cardinality(new.countries) = 0 or btrim(x) = any (new.countries))), '{}');
  if new.status <> 'falla' then new.fail_countries := '{}';
  elsif cardinality(new.fail_countries) > 0 and cardinality(new.countries) > 0 and new.countries <@ new.fail_countries then new.fail_countries := '{}'; -- en todos sus países
  elsif cardinality(new.fail_countries) = 0 and tg_op = 'UPDATE' and old.status = 'falla' and cardinality(old.fail_countries) > 0 and not (old.countries @> new.countries and new.countries @> old.countries) then
    new.status := 'ok'; -- le sacaron los países donde fallaba
  end if;
  if exists (select 1 from public.methods o where o.processor_id = new.processor_id and o.id <> new.id
               and lower(btrim(o.name)) = lower(btrim(new.name)) and coalesce(o.kind, '') = coalesce(new.kind, '')
               and (cardinality(o.countries) = 0 or cardinality(new.countries) = 0 or o.countries && new.countries)) then
    raise exception using errcode = '23505', message = 'METODO: ya hay uno con ese nombre y tipo en esos países';
  end if;
  return new;
end $$;
drop trigger if exists methods_guard on public.methods;
create trigger methods_guard before insert or update on public.methods for each row execute function public.methods_guard();

-- la falla de un procesador o de un método: dónde falla (con 'falla' agrega esos países; con vuelta, los saca; sin países, en todos / ninguno)
create or replace function public._pay_set(pid uuid, mid uuid, falla boolean, n text, c text[]) returns text[]
  language plpgsql security definer set search_path = public as $$
declare st text; fc text[]; scope text[]; nf text[]; nst text;
begin
  if mid is null then
    select status, fail_countries, countries into st, fc, scope from public.processors where id = pid;
  else
    select status, fail_countries, countries into st, fc, scope from public.methods where id = mid and processor_id = pid;
    if not found then raise exception 'METODO: ese procesador no tiene ese método'; end if;
  end if;
  if cardinality(scope) = 0 then scope := array['Colombia','México','Chile','Panamá','Guatemala','Costa Rica','Perú']; end if;
  if falla then
    nst := 'falla';
    if cardinality(c) = 0 or (st = 'falla' and cardinality(fc) = 0) then nf := '{}';
    elsif st = 'falla' then nf := (select array_agg(distinct x order by x) from unnest(fc || c) x);
    else nf := c; end if;
    if cardinality(nf) > 0 and scope <@ nf then nf := '{}'; end if;
  elsif cardinality(c) = 0 or st <> 'falla' then
    nst := 'ok'; nf := '{}';
  else
    nf := (select coalesce(array_agg(x order by x), '{}') from unnest(case when cardinality(fc) = 0 then scope else fc end) x where x <> all (c));
    nst := case when cardinality(nf) = 0 then 'ok' else 'falla' end;
  end if;
  if mid is null then
    update public.processors set status = nst, fail_countries = nf, status_note = case when falla then case when st = 'falla' then coalesce(n, status_note) else n end when nst = 'falla' then status_note end,
      status_at = now(), status_by = auth.uid(), updated_at = now() where id = pid;
  else
    update public.methods set status = nst, fail_countries = nf, status_note = case when falla then case when st = 'falla' then coalesce(n, status_note) else n end when nst = 'falla' then status_note end,
      status_at = now(), status_by = auth.uid() where id = mid;
  end if;
  return nf;
end $$;
revoke all on function public._pay_set(uuid, uuid, boolean, text, text[]) from public, anon, authenticated;

-- "¿dónde falla?": deja exactamente esos países fallando en todo el procesador (mids vacío) o en esos métodos; sin países = anda.
-- Avisa lo que cambió: un aviso de falla con los países nuevos y uno de vuelta con los que volvieron.
create or replace function public.pay_fail_set(pid uuid, mids uuid[], cs text[], note text default null) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team(); n text := nullif(left(btrim(coalesce(note, '')), 1000), '');
  c text[] := coalesce((select array_agg(distinct btrim(x) order by btrim(x)) from unnest(coalesce(cs, '{}')) x where btrim(x) <> ''), '{}');
  ms uuid[] := coalesce((select array_agg(distinct x) from unnest(coalesce(mids, '{}')) x), '{}');
  allp text[] := array['Colombia','México','Chile','Panamá','Guatemala','Costa Rica','Perú'];
  tg uuid; st text; fc text[]; sc text[]; old text[]; nw text[]; a text[]; d text[];
  add_c text[] := '{}'; rem_c text[] := '{}'; add_m uuid[] := '{}'; rem_m uuid[] := '{}'; add_all boolean := true; rem_all boolean := true; fi uuid; vi uuid;
begin
  if not public.pay_editor() then raise exception 'Solo el administrador o el team leader'; end if;
  if not exists (select 1 from public.processors where id = pid) then raise exception 'PROC: no existe ese procesador'; end if;
  if cardinality(c) > 12 then raise exception 'PAIS: hasta 12 países'; end if;
  foreach tg in array (case when cardinality(ms) = 0 then array[null::uuid] else ms end) loop
    if tg is null then
      select status, fail_countries, countries into st, fc, sc from public.processors where id = pid;
    else
      select status, fail_countries, countries into st, fc, sc from public.methods where id = tg and processor_id = pid;
      if not found then raise exception 'METODO: ese procesador no tiene ese método'; end if;
    end if;
    if cardinality(sc) = 0 then sc := allp; end if;
    if tg is null then sc := (select array_agg(distinct x order by x) from unnest(sc || c) x); -- los países del procesador solo informan
    end if;
    old := case when st <> 'falla' then '{}' when cardinality(fc) = 0 then sc else fc end;
    nw := coalesce((select array_agg(x order by x) from unnest(c) x where x = any (sc)), '{}');
    a := coalesce((select array_agg(x order by x) from unnest(nw) x where x <> all (old)), '{}');
    d := coalesce((select array_agg(x order by x) from unnest(old) x where x <> all (nw)), '{}');
    if cardinality(a) > 0 then
      add_c := (select array_agg(distinct x order by x) from unnest(add_c || a) x); if tg is not null then add_m := add_m || tg; end if;
      if not (cardinality(old) = 0 and sc <@ nw) then add_all := false; end if;
    end if;
    if cardinality(d) > 0 then
      rem_c := (select array_agg(distinct x order by x) from unnest(rem_c || d) x); if tg is not null then rem_m := rem_m || tg; end if;
      if not (cardinality(nw) = 0 and sc <@ old) then rem_all := false; end if;
    end if;
    if tg is null then
      update public.processors set status = case when cardinality(nw) > 0 then 'falla' else 'ok' end,
        fail_countries = case when cardinality(nw) > 0 and sc <@ nw then '{}' else nw end,
        status_note = case when cardinality(nw) = 0 then null else coalesce(n, status_note) end,
        status_at = case when cardinality(a) + cardinality(d) > 0 then now() else status_at end, status_by = case when cardinality(a) + cardinality(d) > 0 then auth.uid() else status_by end,
        updated_at = now() where id = pid;
    else
      update public.methods set status = case when cardinality(nw) > 0 then 'falla' else 'ok' end,
        fail_countries = case when cardinality(nw) > 0 and sc <@ nw then '{}' else nw end,
        status_note = case when cardinality(nw) = 0 then null else coalesce(n, status_note) end,
        status_at = case when cardinality(a) + cardinality(d) > 0 then now() else status_at end, status_by = case when cardinality(a) + cardinality(d) > 0 then auth.uid() else status_by end
        where id = tg;
    end if;
  end loop;
  if cardinality(add_c) > 0 then
    insert into public.pay_incidents (team_id, processor_id, method_id, method_ids, kind, note, countries, created_by)
    values (t, pid, case when cardinality(add_m) = 1 then add_m[1] end, add_m, 'falla', n, case when add_all then '{}' else add_c end, auth.uid()) returning id into fi;
  end if;
  if cardinality(rem_c) > 0 then
    insert into public.pay_incidents (team_id, processor_id, method_id, method_ids, kind, note, countries, created_by)
    values (t, pid, case when cardinality(rem_m) = 1 then rem_m[1] end, rem_m, 'vuelve', case when cardinality(add_c) = 0 then n end, case when rem_all then '{}' else rem_c end, auth.uid()) returning id into vi;
  end if;
  return json_build_object('ok', true, 'falla', fi, 'vuelve', vi, 'added', add_c, 'removed', rem_c);
end $$;
revoke all on function public.pay_fail_set(uuid, uuid[], text[], text) from public, anon;
grant execute on function public.pay_fail_set(uuid, uuid[], text[], text) to authenticated;

-- Banking: el orden de lo que se ofrece en efectivo, por país (el dueño, 3/12/2026: "dame la posibilidad de modificar el orden de métodos
-- de pago para cuando el agente selecciona Efectivo"). Como el de un banco: use_pm = disponibles en orden; avoid_pm = no disponibles (registro).
-- Compartido entre mesas como todo Banking: lo leen todos, lo editan admin y team leader (pay_editor).
create table if not exists public.cash_orders (
  country    text primary key check (length(btrim(country)) between 1 and 40),
  use_pm     jsonb not null default '[]' check (jsonb_typeof(use_pm) = 'array' and jsonb_array_length(use_pm) <= 120),
  avoid_pm   jsonb not null default '[]' check (jsonb_typeof(avoid_pm) = 'array' and jsonb_array_length(avoid_pm) <= 120),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.cash_orders enable row level security;
drop policy if exists cash_orders_read on public.cash_orders;
create policy cash_orders_read on public.cash_orders for select to authenticated using (true);
drop policy if exists cash_orders_write on public.cash_orders;
create policy cash_orders_write on public.cash_orders for all to authenticated using ((select public.pay_editor())) with check ((select public.pay_editor()));
grant select, insert, update, delete on public.cash_orders to authenticated;
revoke all on public.cash_orders from anon;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cash_orders') then
    alter publication supabase_realtime add table public.cash_orders;
  end if;
end $$;

-- ---------- Banking: carpetas en el orden (el dueño, 3/12/2026: "dame la posibilidad de meter varios métodos en una carpeta, tanto para
-- efectivo como para bancos, y que esas carpetas aparezcan como desplegables… ponerle a esas carpetas su respectivo nombre y logo") ----------
-- pay_folders: la carpeta (nombre); el logo, en pay_files con ref_kind 'folder' (uno por carpeta, chico). Qué métodos tiene y dónde va lo dice
-- cada orden: en banks.use_pm / cash_orders.use_pm una carpeta es {"f": id, "ms": [ids de métodos]} y un método suelto {"m": id}.
-- Compartida entre bancos y mesas como todo Banking: la leen todos, la editan admin y team leader (pay_editor; el logo también).
create table if not exists public.pay_folders (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(btrim(name)) between 1 and 40),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.pay_folders enable row level security;
drop policy if exists pay_folders_read on public.pay_folders;
create policy pay_folders_read on public.pay_folders for select to authenticated using (true);
drop policy if exists pay_folders_write on public.pay_folders;
create policy pay_folders_write on public.pay_folders for all to authenticated using ((select public.pay_editor())) with check ((select public.pay_editor()));
grant select, insert, update, delete on public.pay_folders to authenticated;
revoke all on public.pay_folders from anon;
create unique index if not exists pay_files_folder on public.pay_files (ref_id) where ref_kind = 'folder';
-- al borrar una carpeta se va su logo
create or replace function public.pay_folders_files_gc() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  delete from public.pay_files where ref_id = old.id and ref_kind = 'folder';
  return old;
end $$;
revoke all on function public.pay_folders_files_gc() from public, anon, authenticated;
drop trigger if exists pay_folders_files_gc on public.pay_folders;
create trigger pay_folders_files_gc after delete on public.pay_folders for each row execute function public.pay_folders_files_gc();
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pay_folders') then
    alter publication supabase_realtime add table public.pay_folders;
  end if;
end $$;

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

-- ---------- Banking: el logo de cada banco (el dueño, 4/12/2026: "dame la posibilidad de editar los bancos, borrarlos, cambiarle el nombre, rutas y
-- el logo igual que como procesadores y las carpetas") ----------
-- pay_files con ref_kind 'banklogo', uno por banco (chico, como el de una carpeta); lo suben admin y team leader (pay_files_write: pay_editor).
-- La constraint y el tamaño ya lo incluyen arriba (Íconos de los procesadores). Al borrar un banco se van sus fotos y su logo.
create unique index if not exists pay_files_banklogo on public.pay_files (ref_id) where ref_kind = 'banklogo';
create or replace function public.banks_files_gc() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  delete from public.pay_files where ref_id = old.id and ref_kind in ('bank', 'banklogo');
  return old;
end $$;
revoke all on function public.banks_files_gc() from public, anon, authenticated;
drop trigger if exists banks_files_gc on public.banks;
create trigger banks_files_gc after delete on public.banks for each row execute function public.banks_files_gc();

-- ---------- descuentos de la jornada (el dueño, 4/12/2026: "agreguemos un sistema de deducciones de jornada. por ejemplo: si hace 10 minutos
-- estás afk que te pregunte si estabas en los 10. agreguemos que el teamleader pueda agregar minutos de reunión a todas o a seleccionadas
-- personas y demás") ----------
-- Un tramo del día que no cuenta como tiempo muerto y achica el mínimo del día en proporción: reunión, capacitación, sistema caído, permiso u
-- otro. Lo carga el team leader o el admin a toda la mesa o a algunos (ded_add), y el agente para sí cuando Vitalis le pregunta "¿estabas en
-- los 10?" después de 10 min sin usar la compu y contesta "en una reunión" (no "permiso": ese lo da el team leader). Se quita con ded_del: el
-- team leader o el admin cualquiera; el agente, solo lo que marcó él. Lo lee cada uno lo suyo, y el team leader y el admin toda la mesa.
create table if not exists public.jornada_ded (
  id         bigint generated always as identity primary key,
  team_id    uuid not null references public.teams(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  s          timestamptz not null,
  e          timestamptz not null,
  kind       text not null check (kind in ('reunion', 'capacitacion', 'sistema', 'permiso', 'otro')),
  note       text check (note is null or char_length(note) <= 200),
  added_by   uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (e > s and e - s <= interval '10 hours'));
create unique index if not exists jornada_ded_uniq on public.jornada_ded (user_id, s, e);
create index if not exists jornada_ded_team on public.jornada_ded (team_id, s);
alter table public.jornada_ded enable row level security;
drop policy if exists jornada_ded_read on public.jornada_ded;
create policy jornada_ded_read on public.jornada_ded for select to authenticated using (
  team_id = (select public.my_team()) and (user_id = (select auth.uid()) or coalesce((select public.my_role()), '') in ('admin', 'leader')));
grant select on public.jornada_ded to authenticated;
revoke insert, update, delete, truncate on public.jornada_ded from authenticated;
revoke all on public.jornada_ded from anon;
create or replace function public.ded_add(uids uuid[], s timestamptz, e timestamptz, kind text, note text default null) returns json
  language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  t uuid := public.my_team(); u uuid := auth.uid(); lead boolean := coalesce(public.my_role(), '') in ('admin', 'leader');
  x uuid; n integer := 0; nid bigint; ids bigint[] := '{}'; nt text := nullif(left(btrim(coalesce(note, '')), 200), '');
begin
  if t is null or u is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if kind is null or kind not in ('reunion', 'capacitacion', 'sistema', 'permiso', 'otro') then raise exception 'BAD: ¿qué fue?'; end if;
  if s is null or e is null or e <= s then raise exception 'BAD: el horario no cierra'; end if;
  if e - s > interval '10 hours' then raise exception 'BAD: más de 10 horas'; end if;
  if s < now() - interval '3 days' or s > now() + interval '14 hours' then raise exception 'BAD: solo de hoy'; end if;
  if uids is null or cardinality(uids) = 0 or cardinality(uids) > 80 then raise exception 'BAD: ¿a quiénes?'; end if;
  if not lead and (cardinality(uids) <> 1 or uids[1] is distinct from u or kind = 'permiso') then
    raise exception 'FORBIDDEN: solo el team leader descuenta tiempo a otros';
  end if;
  foreach x in array uids loop
    if not exists (select 1 from public.profiles p where p.id = x and p.team_id = t and p.active and not coalesce(p.bot, false) and p.role <> 'director') then continue; end if;
    insert into public.jornada_ded (team_id, user_id, s, e, kind, note, added_by) values (t, x, ded_add.s, ded_add.e, ded_add.kind, nt, u)
      on conflict (user_id, s, e) do nothing returning id into nid;
    if nid is not null then n := n + 1; ids := ids || nid; nid := null; end if;
  end loop;
  return json_build_object('ok', true, 'n', n, 'ids', ids);
end $$;
create or replace function public.ded_del(i bigint) returns json
  language plpgsql security definer set search_path = public as $$
declare r public.jornada_ded;
begin
  select * into r from public.jornada_ded where id = i;
  if r.id is null or r.team_id is distinct from public.my_team() then raise exception 'NOT_FOUND: ya no está'; end if;
  if not (coalesce(public.my_role(), '') in ('admin', 'leader') or (r.user_id = auth.uid() and r.added_by = auth.uid())) then
    raise exception 'FORBIDDEN: lo quita el team leader';
  end if;
  delete from public.jornada_ded where id = i;
  return json_build_object('ok', true);
end $$;
revoke all on function public.ded_add(uuid[], timestamptz, timestamptz, text, text), public.ded_del(bigint) from public, anon;
grant execute on function public.ded_add(uuid[], timestamptz, timestamptz, text, text), public.ded_del(bigint) to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'jornada_ded') then
    alter publication supabase_realtime add table public.jornada_ded;
  end if;
end $$;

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

-- ---------- leads exactos: la lista completa de leads de la mesa (el dueño, 9/12/2026: "que a partir de ahora el conteo de leads sea exacto") ----------
-- Comparó el reporte de la empresa (1 al 8/12: 925 leads) con Vitalis (954): los FTDs daban igual (27), los leads no. Vitalis solo veía a un
-- cliente mientras estaba en New/Talking: nunca se enteraba si después lo pasaban a otro agente o a otra mesa, ni de los que nadie llegó a ver.
-- La única cuenta exacta es la del CRM: una tercera pestaña de la estación ("Leads": la lista de clientes de la mesa con todos los status,
-- la más nueva arriba) que la extensión recorre página por página, solo leyendo. Llega por partes (roster_put) y se cierra con roster_fin:
--   · el agente de cada lead pasa a ser el que dice el CRM ahora (así cuenta la empresa);
--   · el lead que nadie vio en New y ya tiene otro status entra como "dejó de ser new";
--   · el que no está en la lista dos lecturas seguidas ya no es de la mesa (gone_at) y no se cuenta. Nunca uno con una venta de la mesa
--     ni uno que está en New/Talking ahora.
-- Del resto de los status no se guarda nada (solo news y FTDs): el status se usa en el momento para saber si sigue en New.
alter table public.crm_clients add column if not exists ros_at timestamptz;             -- la última vez que estuvo en la lista de leads
alter table public.crm_clients add column if not exists ros_miss smallint not null default 0; -- lecturas seguidas en las que faltó
create table if not exists public.crm_roster_in ( -- las partes de una lectura, hasta que se cierra
  team_id uuid not null references public.teams(id) on delete cascade,
  pass    text not null,
  part    integer not null,
  rows    jsonb not null,
  at      timestamptz not null default now(),
  primary key (team_id, pass, part)
);
create table if not exists public.crm_roster_state ( -- cómo le fue a la última lectura de cada mesa
  team_id    uuid primary key references public.teams(id) on delete cascade,
  at         timestamptz,        -- la última lectura buena
  full_at    timestamptz,        -- la última lectura buena del mes entero
  from_day   text,               -- desde qué día de registro cubrió la última
  since      text,               -- desde qué día de registro hay lista (el más viejo que cubrió alguna)
  max_reg    text,               -- el registro más nuevo que vio
  n          integer,            -- leads de la mesa registrados desde `since`
  total      integer,            -- el total que dice el CRM
  pages      integer,
  problem    text not null default '', -- por qué no sirvió la última: filtro · faltan · incompleto · vacio
  fails      integer not null default 0,
  info       jsonb,
  updated_at timestamptz not null default now()
);
alter table public.crm_roster_in enable row level security;
alter table public.crm_roster_state enable row level security;
revoke all on public.crm_roster_in, public.crm_roster_state from anon, authenticated;
drop policy if exists crm_roster_state_read on public.crm_roster_state;
create policy crm_roster_state_read on public.crm_roster_state for select to authenticated using (team_id = (select public.my_team()));
grant select on public.crm_roster_state to authenticated;
alter table public.station_state drop constraint if exists station_state_vista_check;
alter table public.station_state add constraint station_state_vista_check check (vista in ('news', 'trx', 'leads'));

-- una parte de la lectura (hasta 500 filas: id, country, reg, agent, status, camp, aff, desk)
create or replace function public.roster_put(p_pass text, p_part integer, p_rows jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare t uuid := public.my_team();
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if coalesce(public.my_role(), '') not in ('leader', 'admin') then raise exception 'Solo el team leader o el administrador'; end if;
  if p_pass is null or p_pass !~ '^[A-Za-z0-9_-]{6,40}$' or p_part is null or p_part < 0 or p_part > 80 then raise exception 'BAD: lectura mal armada'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'BAD: de a 500'; end if;
  delete from public.crm_roster_in where team_id = t and at < now() - interval '3 hours'; -- lecturas que nunca se cerraron
  insert into public.crm_roster_in (team_id, pass, part, rows) values (t, p_pass, p_part, p_rows)
    on conflict (team_id, pass, part) do update set rows = excluded.rows, at = now();
  return json_build_object('ok', true);
end $$;

-- cerrar la lectura: p_info = {parts, from: 'AAAA-MM-DD' (desde qué día de registro es completa), full, total, pages, brand}
create or replace function public.roster_fin(p_pass text, p_info jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_team(); br text; d_from text; parts integer; got integer; n integer; n_for integer; cov integer; n_miss integer;
  n_new integer := 0; n_chg integer := 0; n_gone integer := 0; mesa text[]; why text := ''; is_full boolean; today text;
begin
  if t is null then raise exception 'NO_SESSION: volvé a entrar'; end if;
  if coalesce(public.my_role(), '') not in ('leader', 'admin') then raise exception 'Solo el team leader o el administrador'; end if;
  if p_pass is null or p_pass !~ '^[A-Za-z0-9_-]{6,40}$' or p_info is null or jsonb_typeof(p_info) <> 'object' then raise exception 'BAD: lectura mal armada'; end if;
  d_from := p_info->>'from'; today := to_char((now() at time zone 'America/Montevideo') + interval '1 day', 'YYYY-MM-DD');
  if d_from is null or d_from !~ '^\d{4}-\d{2}-\d{2}$' or d_from > today or d_from < to_char(now() - interval '100 days', 'YYYY-MM-DD') then raise exception 'BAD: desde cuándo'; end if;
  parts := case when p_info->>'parts' ~ '^\d{1,2}$' then (p_info->>'parts')::integer else -1 end;
  br := coalesce(public._clip(p_info->>'brand', 40), 'Novara Markets');
  is_full := coalesce(p_info->>'full', '') in ('1', 'true');
  if p_info->>'at' ~ '^\d{4}-\d\d-\d\dT[0-9:.]+Z$' and (p_info->>'at')::timestamptz < now() - interval '30 minutes' then -- una lectura de hace rato (Vitalis estuvo cerrado): ya no dice cómo está el CRM
    delete from public.crm_roster_in where team_id = t and pass = p_pass;
    return json_build_object('ok', false, 'why', 'viejo');
  end if;
  select count(*) into got from public.crm_roster_in where team_id = t and pass = p_pass;
  if got = 0 and exists (select 1 from public.crm_roster_state where team_id = t and info->>'pass' = p_pass) then return json_build_object('ok', true, 'dup', true); end if; -- ya se cerró (llegó dos veces)
  p_info := p_info || jsonb_build_object('pass', p_pass);
  drop table if exists pg_temp._ros;
  create temp table _ros on commit drop as
    select distinct on (cid) cid, country, reg, agent, camp, aff, desk, isnew from (
      select public._clip(x->>'id', 60) cid, public._clip(x->>'country', 60) country, public._clip(x->>'reg', 16) reg, public._clip(x->>'agent', 80) agent,
             public._clip(x->>'camp', 120) camp, public._clip(x->>'aff', 60) aff, public._clip(x->>'desk', 80) desk,
             case when public._clip(x->>'status', 60) is not null then public.crm_group(public.crm_canon(public._clip(x->>'status', 60)), t) = 'new' end isnew
        from public.crm_roster_in i, jsonb_array_elements(i.rows) x where i.team_id = t and i.pass = p_pass) z
    where cid is not null and reg ~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' and left(reg, 10) <= today -- también los de un día antes de `from`: el borde no se da por ido
    order by cid, reg;
  delete from public.crm_roster_in where team_id = t and pass = p_pass;
  select count(*) into n from _ros;
  select coalesce(array_agg(translate(lower(x), 'áéíóúüñ', 'aeiouun')), '{}') into mesa from (
    select name from public.profiles where team_id = t and active union select crm_name from public.profiles where team_id = t and active and crm_name is not null) z(x);
  select count(*) into n_for from _ros where agent is not null and not (translate(lower(agent), 'áéíóúüñ', 'aeiouun') = any(mesa));
  -- los que ya teníamos de esos días y no están en la lista (sin contar los que están en New/Talking ahora, los recién vistos y los que tienen una venta de la mesa)
  select count(*), count(*) filter (where not exists (select 1 from _ros r where r.cid = c.client_id)) into cov, n_miss
    from public.crm_clients c where c.team_id = t and c.brand = br and c.reg >= d_from and c.gone_at is null
      and not (c.status_group = 'new' and c.left_new_at is null) and c.first_seen < now() - interval '30 minutes'
      and not exists (select 1 from public.sales s where s.team_id = t and s.client_id = c.client_id);
  if parts < 1 or got <> parts then why := 'incompleto';
  elsif n = 0 then why := 'vacio';
  elsif n_for > greatest(5, n * 0.25) then why := 'filtro'; -- la lista no está filtrada por la mesa: son clientes de todo el piso
  elsif cov >= 40 and n_miss > cov * 0.5 then why := 'faltan'; -- falta más de la mitad de lo que había: la lista perdió algo (un filtro de más). No se acepta sola: hasta que vuelva el filtro, nadie se da por ido
  end if;
  if why <> '' then
    insert into public.crm_roster_state (team_id, problem, fails, info, updated_at) values (t, why, 1, p_info, now())
      on conflict (team_id) do update set problem = excluded.problem, fails = crm_roster_state.fails + 1, info = excluded.info, updated_at = now();
    return json_build_object('ok', false, 'why', why, 'n', n, 'ajenos', n_for, 'faltan', n_miss);
  end if;
  -- 1) los que ya están: el agente es el del CRM ahora; si ya tiene otro status, dejó de ser new; vuelve si se lo había dado por ido
  update public.crm_clients c set
      crm_agent = coalesce(r.agent, c.crm_agent), country = coalesce(c.country, r.country), camp = coalesce(c.camp, r.camp), aff = coalesce(c.aff, r.aff), desk = coalesce(r.desk, c.desk),
      reg = coalesce(c.reg, r.reg),
      first_agent = case when c.first_agent is null and r.isnew is false then coalesce(r.agent, c.crm_agent) else c.first_agent end,
      left_new_at = case when c.status_group = 'new' and c.left_new_at is null and r.isnew is false and c.first_seen < now() - interval '2 minutes' then now() else c.left_new_at end,
      ros_at = now(), ros_miss = 0, gone_at = null,
      last_seen = case when c.gone_at is not null or (r.agent is not null and r.agent is distinct from c.crm_agent)
        or (c.status_group = 'new' and c.left_new_at is null and r.isnew is false and c.first_seen < now() - interval '2 minutes') then now() else c.last_seen end -- lo que cambia le llega a la mesa
    from _ros r
    where c.team_id = t and c.brand = br and c.client_id = r.cid
      and (c.ros_at is null or c.ros_miss > 0 or c.gone_at is not null
        or (r.agent is not null and r.agent is distinct from c.crm_agent)
        or (c.status_group = 'new' and c.left_new_at is null and r.isnew is false and c.first_seen < now() - interval '2 minutes'));
  get diagnostics n_chg = row_count;
  -- 2) los que nadie vio en New y ya tienen otro status: entran como "dejó de ser new" (los que siguen en New los trae la pestaña de news, con su aviso)
  insert into public.crm_clients (team_id, brand, client_id, country, reg, status, status_group, crm_agent, camp, aff, desk, first_agent, first_seen_by, last_seen_by, left_new_at, ros_at)
    select t, br, r.cid, r.country, r.reg, 'New', 'new', r.agent, r.camp, r.aff, r.desk, r.agent, auth.uid(), auth.uid(), now() - interval '1 second', now()
      from _ros r where r.isnew is false and not exists (select 1 from public.crm_clients c where c.team_id = t and c.brand = br and c.client_id = r.cid)
    on conflict do nothing;
  get diagnostics n_new = row_count;
  -- 3) los que faltan en la lista: a la segunda lectura seguida ya no son de la mesa
  update public.crm_clients c set ros_miss = c.ros_miss + 1,
      gone_at = case when c.ros_miss >= 1 then now() end, last_seen = case when c.ros_miss >= 1 then now() else c.last_seen end
    where c.team_id = t and c.brand = br and c.reg >= d_from and c.gone_at is null
      and not (c.status_group = 'new' and c.left_new_at is null) and c.first_seen < now() - interval '30 minutes'
      and not exists (select 1 from public.sales s where s.team_id = t and s.client_id = c.client_id)
      and not exists (select 1 from _ros r where r.cid = c.client_id);
  select count(*) into n_gone from public.crm_clients c where c.team_id = t and c.brand = br and c.reg >= d_from and c.gone_at > now() - interval '5 seconds';
  -- el que se había dado por ido y después tuvo una venta de la mesa (la venta entró tarde): vuelve a contar
  update public.crm_clients c set gone_at = null, ros_miss = 0, last_seen = now()
    where c.team_id = t and c.gone_at is not null and exists (select 1 from public.sales s where s.team_id = t and s.client_id = c.client_id);
  insert into public.crm_roster_state (team_id, at, full_at, from_day, since, max_reg, total, pages, problem, fails, info, updated_at)
    values (t, now(), case when is_full then now() end, d_from, d_from, (select max(reg) from _ros),
      case when p_info->>'total' ~ '^\d{1,7}$' then (p_info->>'total')::integer end, case when p_info->>'pages' ~ '^\d{1,4}$' then (p_info->>'pages')::integer end, '', 0, p_info, now())
    on conflict (team_id) do update set at = now(), full_at = coalesce(excluded.full_at, crm_roster_state.full_at), from_day = excluded.from_day,
      since = least(coalesce(crm_roster_state.since, excluded.since), excluded.since), max_reg = greatest(coalesce(crm_roster_state.max_reg, ''), excluded.max_reg),
      total = excluded.total, pages = excluded.pages, problem = '', fails = 0, info = excluded.info, updated_at = now();
  update public.crm_roster_state s set n = (select count(*) from public.crm_clients c where c.team_id = t and c.brand = br and c.reg >= s.since and c.gone_at is null) where s.team_id = t;
  return json_build_object('ok', true, 'n', n, 'new', n_new, 'changed', n_chg, 'gone', n_gone, 'ajenos', n_for);
end $$;
revoke all on function public.roster_put(text, integer, jsonb), public.roster_fin(text, jsonb) from public, anon;
grant execute on function public.roster_put(text, integer, jsonb), public.roster_fin(text, jsonb) to authenticated;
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

-- ---------- errores del navegador (auditoría 14/12/2026, IT: "captura de errores") ----------
-- Lo que se rompe en la página de cada uno (window.onerror y promesas sin catch) se guarda acá: mesa, quién, versión de la página (build),
-- el mensaje, el principio del stack y la URL. Sin datos de clientes. Cada uno escribe lo suyo (la app manda como mucho 20 por día); lo leen
-- el team leader y el admin de la mesa (Gerencia → "errores de la semana"). El guardián frena más de 40 por día por persona (sin error: se
-- descarta) y va borrando lo de más de 30 días. Si la tabla falta, la app no manda nada (`errOk`).
create table if not exists public.client_errors (
  id         bigint generated always as identity primary key,
  team_id    uuid not null default public.my_team() references public.teams(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  build      text check (build is null or char_length(build) <= 40),
  msg        text not null check (char_length(msg) between 1 and 500),
  stack      text check (stack is null or char_length(stack) <= 1500),
  url        text check (url is null or char_length(url) <= 300),
  at         timestamptz not null default now()
);
create index if not exists client_errors_team_at on public.client_errors (team_id, at desc);
create index if not exists client_errors_user_at on public.client_errors (user_id, at desc);
create index if not exists client_errors_at on public.client_errors (at); -- el guardián borra lo de más de 30 días
alter table public.client_errors enable row level security;
drop policy if exists client_errors_insert on public.client_errors;
create policy client_errors_insert on public.client_errors for insert to authenticated
  with check (user_id = (select auth.uid()) and team_id = (select public.my_team()));
drop policy if exists client_errors_read on public.client_errors;
create policy client_errors_read on public.client_errors for select to authenticated
  using (team_id = (select public.my_team()) and coalesce((select public.my_role()), '') in ('admin', 'leader'));
grant select, insert on public.client_errors to authenticated;
revoke update, delete, truncate on public.client_errors from authenticated;
revoke all on public.client_errors from anon;
create or replace function public.client_error_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.client_errors where user_id = new.user_id and at > now() - interval '1 day') >= 40 then return null; end if;
  delete from public.client_errors where at < now() - interval '30 days';
  return new;
end $$;
revoke all on function public.client_error_guard() from public, anon, authenticated;
drop trigger if exists client_errors_guard on public.client_errors;
create trigger client_errors_guard before insert on public.client_errors for each row execute function public.client_error_guard();

-- ---------- retención (auditoría 14/12/2026, IT): lo viejo se borra solo, una vez por semana ----------
-- purge_old() borra las llamadas y los cambios de status de más de 90 días, y el sonido de los audios (chat_audio_data) y las imágenes
-- (chat_files) del chat de más de 60 días. Los mensajes quedan: la imagen se ve como "Imagen borrada" y el audio, al tocarlo, "Ese audio
-- ya no está" (chat_audios se queda, así la burbuja se dibuja igual). pings ya se borra a los 7 días (ping_guard) y client_errors a los 30
-- (client_error_guard). La corre pg_cron los domingos a las 3:30 de Montevideo (6:30 UTC, job `vitalis_purge_old`); si pg_cron no está
-- (la base de prueba), queda la función sola. Nadie la llama desde la app: solo el cron (postgres; la función lo chequea y además está revocada).
create or replace function public.purge_old() returns json
  language plpgsql security definer set search_path = public as $$
declare n_calls int; n_log int; n_aud int; n_img int; pub boolean;
begin
  if current_user not in ('postgres', 'supabase_admin') then raise exception 'FORBIDDEN: solo el cron'; end if;
  -- calls está en tiempo real: cada fila borrada sería un evento DELETE para cada Vitalis abierto (miles por vez). Se la saca de la
  -- publicación mientras se borra (en la misma transacción no se publica nada) y se la vuelve a poner enseguida.
  pub := exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calls');
  if pub then alter publication supabase_realtime drop table public.calls; end if;
  delete from public.calls where at < now() - interval '90 days';
  get diagnostics n_calls = row_count;
  if pub then alter publication supabase_realtime add table public.calls; end if;
  delete from public.crm_status_log where seen_at < now() - interval '90 days';
  get diagnostics n_log = row_count;
  delete from public.chat_audio_data d using public.chat_audios a where a.id = d.id and a.created_at < now() - interval '60 days';
  get diagnostics n_aud = row_count;
  delete from public.chat_files where created_at < now() - interval '60 days';
  get diagnostics n_img = row_count;
  return json_build_object('calls', n_calls, 'status_log', n_log, 'audios', n_aud, 'imagenes', n_img, 'at', now());
end $$;
revoke all on function public.purge_old() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension pg_cron with schema pg_catalog;
  end if;
end $$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vitalis_purge_old';
    perform cron.schedule('vitalis_purge_old', '30 6 * * 0', 'select public.purge_old()');
  end if;
end $$;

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

-- ============================================================
-- Leads del CRM: "sigue en la lista" separado de "cambió" (18/12/2026, etapa 1 de la optimización)
-- La auditoría del 18/12: crm_seen reescribía last_seen en cada lead que la extensión mandaba, aunque nada hubiera cambiado, y como
-- crmDelta pedía "lo que tiene last_seen nuevo", todas las pestañas de la mesa volvían a pedir esos leads (~48 pedidos por minuto).
-- Ahora:
--   last_seen  = sigue en la lista del CRM (lo usa la limpieza de news de 1 h). Se guarda como mucho cada 5 min si nada más cambió.
--   changed_at = cambió algo de verdad (status, agente, llamada, depósito, dejó de ser new, se fue de la mesa). crmDelta pide por esta.
-- Lo hace un disparador para todos los que escriben (crm_seen, crm_full, roster_fin, roster_put), así ninguno se olvida.
-- Re-ejecutable; no borra nada. La app nueva se fija si existe changed_at (chgOk); sin la columna, sigue como antes con last_seen.
-- ============================================================
-- con un valor por defecto que no cambia fila a fila, Postgres no reescribe la tabla (los leads de antes quedan con la hora de la migración)
alter table public.crm_clients add column if not exists changed_at timestamptz not null default now();
create index if not exists crm_clients_chg on public.crm_clients (team_id, changed_at);
create index if not exists crm_clients_aff on public.crm_clients (team_id, aff); -- las campañas de un afiliador (la ficha)
create index if not exists crm_status_log_day on public.crm_status_log (team_id, seen_at); -- los cambios de status de hoy (stLogDelta)

create or replace function public.crm_clients_chg() returns trigger
  language plpgsql set search_path = public as $$
declare
  a jsonb; b jsonb;
begin
  if tg_op = 'INSERT' then new.changed_at := now(); return new; end if;
  -- lo que no es "cambió": cuándo se lo vio y quién, y las cuentas internas de la lectura de leads
  a := to_jsonb(new) - 'last_seen' - 'last_seen_by' - 'changed_at';
  b := to_jsonb(old) - 'last_seen' - 'last_seen_by' - 'changed_at';
  if (a - 'ros_at' - 'ros_miss') is distinct from (b - 'ros_at' - 'ros_miss') then
    new.changed_at := now();
    return new;
  end if;
  new.changed_at := old.changed_at;
  -- solo "sigue en la lista" y ya se guardó hace menos de 5 min: no se escribe nada
  if a is not distinct from b and old.last_seen > now() - interval '5 minutes' then return null; end if;
  return new;
end $$;
revoke all on function public.crm_clients_chg() from public, anon, authenticated;
-- "z": corre después de crm_clients_no_name (los disparadores van en orden alfabético), así compara el nombre ya borrado
drop trigger if exists crm_clients_zchg on public.crm_clients;
create trigger crm_clients_zchg before insert or update on public.crm_clients for each row execute function public.crm_clients_chg();
