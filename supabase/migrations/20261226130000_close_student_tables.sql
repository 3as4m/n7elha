-- Student access, step 2 of 2: close the tables to the public key.
-- Apply only once the app that uses the st_* functions (20261226120000) is live.
-- Phones now go through those functions; the tables answer only to the teacher
-- who owns the game.

-- Drop every existing policy on these tables, so nothing old stays open.
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' and tablename in (
    'game_students', 'question_responses', 'hack_events', 'lava_towers', 'lava_state',
    'paint_fight_strokes', 'physical_used_questions', 'physical_last_scan',
    'lava_floor_builds', 'dodgeball_timer_taps', 'hvz_actions') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "Teacher reads own game"   on public.game_students for select to authenticated using (public.owns_session(session_id));
create policy "Teacher changes own game" on public.game_students for update to authenticated using (public.owns_session(session_id)) with check (public.owns_session(session_id));
create policy "Teacher removes a player" on public.game_students for delete to authenticated using (public.owns_session(session_id));
create policy "Teacher reads own game"   on public.question_responses for select to authenticated using (public.owns_session(session_id));
create policy "Teacher reads own game"   on public.hack_events for select to authenticated using (public.owns_session(session_id));
create policy "Teacher reads own game"   on public.lava_towers for select to authenticated using (public.owns_session(session_id));
create policy "Teacher runs the lava"    on public.lava_state for all to authenticated using (public.owns_session(session_id)) with check (public.owns_session(session_id));
-- Paint only: cell numbers and random ids, no names. Phones replay it live.
create policy "Paint readable"           on public.paint_fight_strokes for select using (true);

-- Games: the teacher's own. Phones look a game up through st_find / st_session.
drop policy if exists "Sessions readable publicly" on public.game_sessions;
create policy "Teacher reads own games" on public.game_sessions for select to authenticated using (auth.uid() = teacher_id);

-- Questions carry the right answer: owner only.
drop policy if exists "Questions readable for active sessions" on public.questions;

-- Old functions that took a student id and believed whatever the phone said.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in (
              'crypto_rush_answer', 'crypto_rush_reward', 'crypto_rush_hack', 'lava_floor_answer', 'lava_floor_assign',
              'lava_floor_referee', 'lava_floor_apply_answer', 'lava_floor_spend', 'dld_apply_answer', 'dld_void_fall',
              'dld_spend', 'hvz_apply_answer', 'hvz_spend_cash', 'hvz_credit_cash', 'dodgeball_apply_answer',
              'dodgeball_add_life', 'auto_end_stale_sessions') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
