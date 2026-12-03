-- ───────────────────────────────────────────────────────────────────────────
-- Assign (play at home)
--
-- An assignment is an ordinary game session (Don't Look Down or Classic) with
-- settings.assign = true, open for days while each student plays on their own
-- clock (see src/lib/assign.ts). Like the old homework mode it must be exempt
-- from the stale-session reaper, which otherwise force-finishes anything left
-- 'running' for 30 minutes and would kill the link half an hour after it was
-- shared. It ends when the teacher closes it, or when clients see settings.dueAt
-- has passed.
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.auto_end_stale_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ended_count integer;
BEGIN
  WITH stale AS (
    UPDATE public.game_sessions
    SET status   = 'finished',
        ended_at = now()
    WHERE status = 'running'
      AND COALESCE(settings->>'mode', '') <> 'homework'
      AND COALESCE(settings->>'assign', 'false') <> 'true'
      AND COALESCE(started_at, created_at) < now() - interval '30 minutes'
    RETURNING id
  )
  SELECT count(*) INTO ended_count FROM stale;

  RETURN ended_count;
END;
$$;
