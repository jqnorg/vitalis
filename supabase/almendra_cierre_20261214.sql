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
