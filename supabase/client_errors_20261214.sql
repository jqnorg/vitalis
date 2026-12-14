-- Migración 14/12/2026: la tabla client_errors (errores del navegador, auditoría 14/12/2026). Re-ejecutable; no borra datos.
-- Lo mismo está al final de supabase/vitalis.sql.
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
