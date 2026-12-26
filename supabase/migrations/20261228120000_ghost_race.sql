-- Ghost Race (settings.mode = 'ghostrace'), a homework game. Rules: src/lib/ghostRace.ts.
-- st_answer is the 20261227120000 version with 'ghostrace' next to 'guesswho'.

alter table public.game_students
  add column if not exists race_ms int,       -- the first race's time; what the class is ranked on
  add column if not exists race_run jsonb;    -- that race's time (ms) at each question: the ghost others race

create or replace function public.st_answer(p_key uuid, p_question uuid, p_pick int, p_id uuid, p_ms int default 0)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := st__id(p_key);
  g game_students; s game_sessions; q questions; r question_responses;
  v_mode text; v_ok boolean; v_points int := 0; v_deck jsonb; v_streak int; v_mult int; v_dur numeric; v_drop int;
begin
  if v_id is null then return jsonb_build_object('error', 'gone'); end if;
  select * into g from game_students where id = v_id for update;
  select * into s from game_sessions where id = g.session_id;
  select * into q from questions where id = p_question and quiz_id = s.quiz_id;
  if q.id is null then return jsonb_build_object('error', 'question'); end if;

  select * into r from question_responses where id = p_id;
  if r.id is not null then
    if r.student_id <> v_id or r.question_id <> p_question then return jsonb_build_object('error', 'question'); end if;
    return jsonb_build_object('correct', r.is_correct, 'correct_index', q.correct_index, 'points', coalesce(r.points, 0),
      'deck', (select deck from student_keys where student_id = v_id), 'me', st__me(v_id));
  end if;

  if not st__open(s, g) then return jsonb_build_object('error', 'closed'); end if;
  if exists (select 1 from question_responses where student_id = v_id and answered_at > now() - interval '300 milliseconds')
    then return jsonb_build_object('error', 'fast'); end if;

  v_mode := coalesce(s.settings->>'mode', 'crypto_rush');
  p_pick := greatest(-1, least(3, coalesce(p_pick, -1)));
  v_ok := p_pick = q.correct_index;

  -- One go per question: Classic and question-list homework, and Nafs placement.
  -- Who Is It and Ghost Race ask a missed question again; only the first try counts,
  -- a later right one still moves the student on (the phone reads `correct`).
  if ((v_mode in ('classic', 'homework') and coalesce(s.settings->>'assign', '') = 'true') or v_mode in ('homework', 'guesswho', 'ghostrace')
      or (v_mode = 'classic' and exists (select 1 from questions where quiz_id = s.quiz_id and nafs_level is not null)))
     and exists (select 1 from question_responses where student_id = v_id and question_id = p_question)
  then
    return jsonb_build_object('correct', v_ok, 'correct_index', q.correct_index, 'points', 0, 'repeat', true, 'me', st__me(v_id));
  end if;

  if v_mode = 'classic' and v_ok then
    v_dur := coalesce(nullif((s.settings->>'timePerQ')::numeric, 0), 20);
    v_points := round(100 + 900 * greatest(0, least(1, 1 - greatest(0, coalesce(p_ms, 0)) / 1000.0 / v_dur)));
  elsif v_mode in ('hotpotato', 'guesswho', 'ghostrace') and v_ok then v_points := 100;
  elsif v_mode = 'humansvszombies' and v_ok then v_points := 10;
  end if;

  insert into question_responses (id, session_id, student_id, question_id, question_index, answer_index, is_correct, points)
  values (p_id, s.id, v_id, p_question,
          (select coalesce(max(question_index), 0) + 1 from question_responses where student_id = v_id),
          p_pick, v_ok, v_points);

  if v_mode = 'homework' then
    null; -- counted once, by st_finish
  elsif v_mode = 'lavafloor' then
    perform lava_floor_answer(v_id, v_ok);
  elsif v_mode = 'dontlookdown' then
    -- mirrors INCOME_TIERS, STREAK_INSURANCE_TIERS, MULTIPLIER_INSURANCE_TIERS
    -- and streakMultiplier in src/lib/dontLookDown.ts
    if v_ok then
      v_streak := g.streak + 1;
      v_mult := case when v_streak >= 8 then 4 when v_streak >= 5 then 3 when v_streak >= 2 then 2 else 1 end;
      v_points := v_mult * (array[1, 5, 20, 100, 500])[greatest(1, least(5, g.income_tier))];
      update game_students set total_answers = total_answers + 1, correct_answers = correct_answers + 1,
        streak = v_streak, crypto = crypto + v_points where id = v_id;
    else
      v_drop := (array[null, 3, 2, 1]::int[])[greatest(1, least(4, g.streak_drain_tier))];
      update game_students set total_answers = total_answers + 1,
        streak = case when v_drop is null then 0 else greatest(0, streak - v_drop) end,
        crypto = floor(crypto * (1 - (array[50, 35, 20, 5])[greatest(1, least(4, g.cash_insurance_tier))] / 100.0))::bigint
        where id = v_id;
    end if;
  else
    update game_students set total_answers = total_answers + 1,
      correct_answers = correct_answers + v_ok::int, crypto = crypto + v_points where id = v_id;
  end if;

  if v_mode = 'crypto_rush' then
    v_deck := case when v_ok then st__deck() end;
    update student_keys set deck = v_deck, allow = null, hack_target = null where student_id = v_id;
  end if;

  return jsonb_build_object('correct', v_ok, 'correct_index', q.correct_index, 'points', v_points, 'deck', v_deck, 'me', st__me(v_id));
end $$;

-- The first race is over. Taken once, and only when every question of the quiz has
-- been answered. The times come from the phone, so they're held to a full, rising
-- list no faster than a person can tap through (1.6 s between questions).
create or replace function public.st_race_finish(p_key uuid, p_run jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key); g game_students; s game_sessions; v_total int; v_run int[]; v_prev int := -1600; v_t int; v_clean int[] := '{}';
begin
  if v_id is null then return jsonb_build_object('error', 'gone'); end if;
  select * into g from game_students where id = v_id for update;
  select * into s from game_sessions where id = g.session_id;
  if s.settings->>'mode' is distinct from 'ghostrace' or g.race_ms is not null then return jsonb_build_object('me', st__me(v_id)); end if;

  select count(*) into v_total from questions where quiz_id = s.quiz_id;
  if v_total = 0 or (select count(distinct r.question_id) from question_responses r join questions q on q.id = r.question_id and q.quiz_id = s.quiz_id where r.student_id = v_id) < v_total
    then return jsonb_build_object('error', 'unfinished', 'me', st__me(v_id)); end if;
  if jsonb_typeof(p_run) is distinct from 'array' or jsonb_array_length(p_run) <> v_total
     or exists (select 1 from jsonb_array_elements(p_run) e where jsonb_typeof(e) <> 'number')
    then return jsonb_build_object('error', 'run', 'me', st__me(v_id)); end if;

  select array_agg(least(7200000, greatest(0, e::numeric))::int order by n) into v_run from jsonb_array_elements_text(p_run) with ordinality x(e, n);
  foreach v_t in array v_run loop
    v_prev := greatest(v_t, v_prev + 1600);
    v_clean := v_clean || v_prev;
  end loop;
  update game_students set race_ms = greatest(1, v_prev), race_run = to_jsonb(v_clean) where id = v_id;
  return jsonb_build_object('me', st__me(v_id));
end $$;
revoke all on function public.st_race_finish(uuid, jsonb) from public;
grant execute on function public.st_race_finish(uuid, jsonb) to anon, authenticated;
