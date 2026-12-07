---
name: migracion-supabase
description: Usar cuando un cambio de Vitalis necesita algo nuevo en la base (tabla, columna, función, política, trigger) o un arreglo de datos: cómo escribir la migración, probarla, aplicarla en Supabase y verificarla.
---

# Una migración de Supabase para Vitalis

Proyecto `vitalis` (exmxdkiqodxjqkhdykpj). La base es de todas las mesas: un error se nota en todas.

## Escribirla
1. Va **en dos lugares**: al final de la sección que corresponda en `supabase/vitalis.sql` (el esquema entero, re-ejecutable) y sola en `supabase/<tema>_<AAAAMMDD>.sql` (lo que se aplica).
2. **Re-ejecutable y sin borrar datos**: `create table if not exists`, `alter table … add column if not exists`, `create or replace function`, `drop policy if exists` + `create policy`, `drop trigger if exists` + `create trigger`; para el tiempo real, agregar a `supabase_realtime` solo si no está.
3. **Seguridad**: RLS en toda tabla nueva; leer y escribir por mesa (`my_team()`, `my_role()`, `pay_editor()`, `is_global()` según el caso); las funciones `security definer` con `set search_path = public`, chequeando quién llama y tirando errores claros (`'FORBIDDEN: …'`); `revoke … from public, anon` y `grant execute … to authenticated`. Nunca nombres de clientes (el trigger `strip_client_name`).
4. En plpgsql, si una variable se llama igual que una columna: `#variable_conflict use_column` y calificar los valores (`fn.s`).
5. **La app se fija si existe** (como `dedOk`, `chatDelOk`, `foldOk`): sin la migración, lo nuevo no se ofrece y nada falla. Así la app puede subir antes.

## Probarla
- `test/server.mjs`: si hay tabla nueva con clave que no es `id`, sumarla al mapa `PK`.
- `test/sql.test.mjs`: qué puede cada uno (agente, team leader, admin, otra mesa, anon) y lo que no; correr hasta `Todo OK`.
- Sobre la base como está ahora: `cd test && node migracion_check.mjs ../supabase/<archivo>.sql <commit de la última migración aplicada>`.

## Aplicarla
1. Con el conector: `apply_migration` (nombre `<tema>_<AAAAMMDD>`, el contenido del archivo suelto). Va **después del push** si la app se fija si existe; **antes**, si la app la necesita sí o sí.
2. El conector le pide confirmación al dueño. Si se corta sin respuesta, **no reintentar en el mismo turno**: mandarle el archivo (SendUserFile) y pedirle que lo pegue en Supabase → SQL Editor → Run. Se puede reintentar cuando él escriba de nuevo.
3. **Verificar** solo leyendo (`execute_sql`), por ejemplo:
   `select to_regclass('public.<tabla>') is not null, exists(select 1 from information_schema.columns where table_name='<tabla>' and column_name='<col>')`.
4. Updates o borrados de muchas filas: el conector no los deja. Van en `supabase/arreglo_<tema>_<AAAAMMDD>.sql` y los corre el dueño.

Nunca: la clave secret/service_role en el repo, borrar datos de la mesa, cambiar PINs.
