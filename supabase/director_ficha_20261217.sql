-- El director ve la ficha completa de cada agente (el dueño, 17/12/2026: "El director tiene que ver todo"): lee turnos, agenda,
-- ajustes, faltas y tareas de la mesa en la que está, como el team leader. Solo lectura; re-ejecutable y no borra datos.
drop policy if exists lead_agenda on public.agenda;
create policy lead_agenda on public.agenda for select to authenticated using ((select public.my_role()) in ('admin','leader','director') and public.in_my_team(user_id)); -- el director lee para la ficha (17/12/2026)
drop policy if exists lead_shifts on public.shifts;
create policy lead_shifts on public.shifts for select to authenticated using ((select public.my_role()) in ('admin','leader','director') and public.in_my_team(user_id)); -- el director lee para la ficha (17/12/2026)
drop policy if exists lead_adjustments on public.adjustments;
create policy lead_adjustments on public.adjustments for select to authenticated using ((select public.my_role()) in ('admin','leader','director') and public.in_my_team(user_id)); -- el director lee para la ficha (17/12/2026)
create or replace function public.team_days() returns table (user_id uuid, faltas jsonb, laborables jsonb, libres jsonb)
  language sql stable security definer set search_path = public as $$
  select s.user_id, coalesce(s.cfg->'faltas', '[]'::jsonb), s.cfg->'laborables', s.cfg->'libres'
    from public.settings s join public.profiles p on p.id = s.user_id
   where p.team_id = public.my_team() and public.my_role() in ('admin', 'leader', 'director') $$;
create or replace function public.can_see_task(tid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tasks t where t.id = tid and t.team_id = public.my_team()
    and (public.my_role() in ('admin', 'leader', 'director') or t.created_by = auth.uid()
         or exists (select 1 from public.task_people p where p.task_id = t.id and p.user_id = auth.uid()))) $$;
