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
