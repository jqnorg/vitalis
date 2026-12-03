-- Banking: carpetas en el orden de un banco o del efectivo (3/12/2026). Lo mismo que en vitalis.sql; re-ejecutable, no borra datos.
alter table public.pay_files drop constraint if exists pay_files_ref_kind_check;
alter table public.pay_files add constraint pay_files_ref_kind_check check (ref_kind in ('processor', 'bank', 'incident', 'icon', 'folder'));
alter table public.pay_files drop constraint if exists pay_files_icon_size;
alter table public.pay_files add constraint pay_files_icon_size check (ref_kind not in ('icon', 'folder') or length(data) <= 120000);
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

