-- Íconos de los procesadores (2/12/2026): pegar en Supabase → SQL Editor → Run. Es re-ejecutable y no borra datos.
alter table public.pay_files drop constraint if exists pay_files_ref_kind_check;
alter table public.pay_files add constraint pay_files_ref_kind_check check (ref_kind in ('processor', 'bank', 'incident', 'icon'));
alter table public.pay_files drop constraint if exists pay_files_icon_size;
alter table public.pay_files add constraint pay_files_icon_size check (ref_kind <> 'icon' or length(data) <= 120000);
create unique index if not exists pay_files_icon on public.pay_files (ref_id) where ref_kind = 'icon';
drop policy if exists pay_files_write on public.pay_files;
create policy pay_files_write on public.pay_files for all to authenticated
  using ((select public.pay_editor()) and ref_kind <> 'icon') with check ((select public.pay_editor()) and ref_kind <> 'icon');
drop policy if exists pay_files_icon_write on public.pay_files;
create policy pay_files_icon_write on public.pay_files for all to authenticated
  using (ref_kind = 'icon' and coalesce((select public.my_role()), '') = 'admin') with check (ref_kind = 'icon' and coalesce((select public.my_role()), '') = 'admin');
create or replace function public.processors_files_gc() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  delete from public.pay_files where ref_id = old.id and ref_kind in ('processor', 'icon');
  return old;
end $$;
revoke all on function public.processors_files_gc() from public, anon, authenticated;
drop trigger if exists processors_files_gc on public.processors;
create trigger processors_files_gc after delete on public.processors for each row execute function public.processors_files_gc();
