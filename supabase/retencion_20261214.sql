-- Migración 14/12/2026: retención (auditoría 14/12/2026). Re-ejecutable. Borra solo lo viejo que dice abajo, una vez por semana con pg_cron.
-- Lo mismo está al final de supabase/vitalis.sql. Requiere pg_cron (Supabase lo tiene; si no se puede habilitar acá, Database → Extensions → pg_cron y volver a correr).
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
