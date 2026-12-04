-- Banking: el logo de cada banco (4/12/2026). Lo mismo que en vitalis.sql; re-ejecutable, no borra datos.
alter table public.pay_files drop constraint if exists pay_files_ref_kind_check;
alter table public.pay_files add constraint pay_files_ref_kind_check check (ref_kind in ('processor', 'bank', 'incident', 'icon', 'folder', 'banklogo'));
alter table public.pay_files drop constraint if exists pay_files_icon_size;
alter table public.pay_files add constraint pay_files_icon_size check (ref_kind not in ('icon', 'folder', 'banklogo') or length(data) <= 120000);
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
