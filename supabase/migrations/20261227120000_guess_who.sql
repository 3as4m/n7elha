-- Who Is It (settings.mode = 'guesswho'), a homework game. Rules: src/lib/guessWho.ts.
-- st_answer is the 20261226120000 version plus two 'guesswho' lines.

alter table public.game_students
  add column if not exists who_wins int not null default 0,
  add column if not exists who_round int not null default 0;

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
  -- Who Is It asks a missed question again; only the first try counts, a later
  -- right one still earns the student their turn (the phone reads `correct`).
  if ((v_mode in ('classic', 'homework') and coalesce(s.settings->>'assign', '') = 'true') or v_mode in ('homework', 'guesswho')
      or (v_mode = 'classic' and exists (select 1 from questions where quiz_id = s.quiz_id and nafs_level is not null)))
     and exists (select 1 from question_responses where student_id = v_id and question_id = p_question)
  then
    return jsonb_build_object('correct', v_ok, 'correct_index', q.correct_index, 'points', 0, 'repeat', true, 'me', st__me(v_id));
  end if;

  if v_mode = 'classic' and v_ok then
    v_dur := coalesce(nullif((s.settings->>'timePerQ')::numeric, 0), 20);
    v_points := round(100 + 900 * greatest(0, least(1, 1 - greatest(0, coalesce(p_ms, 0)) / 1000.0 / v_dur)));
  elsif v_mode in ('hotpotato', 'guesswho') and v_ok then v_points := 100;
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

-- A round won. The board lives on the phone, so the win is taken on trust but
-- fenced in: fixed amounts (mirrors winPoints), each round once and in order,
-- and never more wins than questions answered.
create or replace function public.st_who_win(p_key uuid, p_round int, p_left int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key); g game_students; s game_sessions;
begin
  if v_id is null then return jsonb_build_object('error', 'gone'); end if;
  select * into g from game_students where id = v_id for update;
  select * into s from game_sessions where id = g.session_id;
  if s.settings->>'mode' = 'guesswho' and st__open(s, g)
     and p_round > g.who_round and p_round <= g.total_answers and g.who_wins < g.total_answers then
    update game_students set who_round = p_round, who_wins = who_wins + 1,
      crypto = crypto + 200 + 10 * greatest(1, least(20, coalesce(p_left, 1))) where id = v_id;
  end if;
  return jsonb_build_object('me', st__me(v_id));
end $$;
revoke all on function public.st_who_win(uuid, int, int) from public;
grant execute on function public.st_who_win(uuid, int, int) to anon, authenticated;
