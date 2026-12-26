-- Student access, step 1 of 2 (additive: old phones keep working).
--
-- Students have no login. Until now a phone read and wrote the tables directly
-- with the public key, so anyone could read every student's name and answers,
-- change any score, and see the right answers. From here on:
--
--   * Joining gives a phone a secret key (student_keys). Every st_* function
--     takes that key and works only on that student and that game.
--   * Questions reach the phone without the right answer. st_answer checks the
--     pick, counts it and scores it here, then tells the phone what was right.
--   * Phones hear about changes through empty "something changed" pings on the
--     broadcast channel room-<session id>, then re-read through st_* functions.
--
-- Step 2 (20261226130000) closes the tables to the public key.

create table if not exists public.student_keys (
  student_id  uuid primary key references public.game_students(id) on delete cascade,
  session_id  uuid not null references public.game_sessions(id) on delete cascade,
  key         uuid not null unique default gen_random_uuid(),
  last_seen   timestamptz not null default now(),
  -- Crypto Rush: the three cards dealt for the last right answer, what the
  -- picked card allows next ('hack' | 'password'), and who is being hacked.
  deck        jsonb,
  allow       text,
  hack_target uuid,
  -- Pass It: blasts already taken off this student's points.
  blasts      text[] not null default '{}'
);
alter table public.student_keys enable row level security; -- no policies: nobody reads it directly
revoke all on public.student_keys from anon, authenticated;

alter table public.question_responses add column if not exists points int;
create index if not exists question_responses_student_idx on public.question_responses (student_id);
create index if not exists game_students_session_idx on public.game_students (session_id);

-- ── helpers (not callable from outside) ─────────────────────────────────────

create or replace function public.st__id(p_key uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select k.student_id from student_keys k join game_students g on g.id = k.student_id
   where k.key = p_key and g.approved
$$;

create or replace function public.st__me(p_student uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(g) from game_students g where g.id = p_student
$$;

-- An assignment past its due date, or a student's own play time run out.
create or replace function public.st__open(s public.game_sessions, g public.game_students) returns boolean
language sql stable set search_path = public as $$
  select s.status = 'running'
     and (nullif(s.settings->>'dueAt', '') is null or now() < (s.settings->>'dueAt')::timestamptz)
     and not (coalesce(s.settings->>'assign', '') = 'true' and s.settings->>'mode' = 'dontlookdown'
              and now() > g.joined_at + make_interval(secs => coalesce((s.settings->>'minutes')::numeric, 5)::float8 * 60 + 30))
$$;

-- ── the game ────────────────────────────────────────────────────────────────

create or replace function public.st_session(p_session uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select (to_jsonb(s) - 'teacher_id') || jsonb_build_object('quizzes', jsonb_build_object('id', q.id, 'title', q.title))
    from game_sessions s left join quizzes q on q.id = s.quiz_id where s.id = p_session
$$;

create or replace function public.st_find(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select st_session(id) from game_sessions where code = p_code and status in ('lobby', 'running') limit 1
$$;

create or replace function public.st_join(
  p_session uuid, p_name text, p_password text default null, p_color int default null, p_face int default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s game_sessions; g game_students; v_name text; v_key uuid; v_n int; v_seen timestamptz;
begin
  v_name := left(btrim(coalesce(p_name, '')), 40);
  if v_name = '' then return jsonb_build_object('error', 'name'); end if;
  select * into s from game_sessions where id = p_session;
  if s.id is null or s.status not in ('lobby', 'running')
     or (nullif(s.settings->>'dueAt', '') is not null and now() >= (s.settings->>'dueAt')::timestamptz)
  then return jsonb_build_object('error', 'closed'); end if;

  perform pg_advisory_xact_lock(hashtext('join' || p_session::text));

  -- The same name in a running game is that student on a new phone or a cleared
  -- browser: hand the player back, score intact. Never while the first phone is
  -- still playing, so nobody can take over a classmate by typing their name.
  select * into g from game_students
   where session_id = p_session and approved and lower(btrim(name)) = lower(v_name) order by joined_at limit 1;
  if g.id is not null then
    if s.status <> 'running' then return jsonb_build_object('error', 'taken'); end if;
    select last_seen into v_seen from student_keys where student_id = g.id;
    if v_seen > now() - interval '30 seconds' then return jsonb_build_object('error', 'active'); end if;
    insert into student_keys (student_id, session_id) values (g.id, p_session)
      on conflict (student_id) do update set key = gen_random_uuid(), last_seen = now()
      returning key into v_key;
    return jsonb_build_object('student', st__me(g.id), 'key', v_key, 'back', true);
  end if;

  select count(*) into v_n from game_students where session_id = p_session;
  if v_n >= 300 then return jsonb_build_object('error', 'full'); end if;

  insert into game_students (session_id, name, password, avatar_color, avatar_face, team, fight_hue)
  values (p_session, v_name, nullif(left(p_password, 40), ''), p_color, p_face,
          case when s.settings->>'mode' = 'humansvszombies' then 'human' end,
          case when s.settings->>'mode' = 'paintfight' then round((v_n * 137.508) % 360)::smallint end)
  returning * into g;
  insert into student_keys (student_id, session_id) values (g.id, p_session) returning key into v_key;
  return jsonb_build_object('student', st__me(g.id), 'key', v_key);
end $$;

-- A phone that joined before keys existed gets one, once.
create or replace function public.st_claim(p_session uuid, p_student uuid) returns uuid
language sql volatile security definer set search_path = public as $$
  insert into student_keys (student_id, session_id)
  select id, session_id from game_students where id = p_student and session_id = p_session and approved
  on conflict (student_id) do nothing
  returning key
$$;

-- This student's row, and the class for the leaderboard (no passwords).
-- Null when the key is no good any more: removed by the teacher, or the same
-- player was picked up on another phone.
create or replace function public.st_load(p_key uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key); v_session uuid;
begin
  if v_id is null then return null; end if;
  update student_keys set last_seen = now() where student_id = v_id and last_seen < now() - interval '8 seconds';
  select session_id into v_session from game_students where id = v_id;
  return jsonb_build_object('me', st__me(v_id), 'students', coalesce((
    select jsonb_agg(to_jsonb(g) - 'password' order by g.crypto desc, g.joined_at)
      from game_students g where g.session_id = v_session and g.approved), '[]'::jsonb));
end $$;

create or replace function public.st_questions(p_key uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'text', q.text, 'options', q.options, 'position', q.position,
      'image_url', q.image_url, 'difficulty', q.difficulty, 'nafs_level', q.nafs_level) order by q.position), '[]'::jsonb)
    from game_students g join game_sessions s on s.id = g.session_id join questions q on q.quiz_id = s.quiz_id
   where g.id = st__id(p_key)
$$;

-- Everything this student has answered, and the questions they got wrong with
-- the right answer (which they were already shown when they answered).
create or replace function public.st_review(p_key uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('question_id', r.question_id, 'answer_index', r.answer_index,
        'is_correct', r.is_correct) order by r.question_index)
        from question_responses r where r.student_id = st__id(p_key)), '[]'::jsonb),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'text', q.text, 'options', q.options,
        'correct_index', q.correct_index, 'image_url', q.image_url))
        from questions q where q.id in (select r.question_id from question_responses r
          where r.student_id = st__id(p_key) and not r.is_correct)), '[]'::jsonb))
$$;

-- ── answering ───────────────────────────────────────────────────────────────

create or replace function public.st__deck() returns jsonb
language sql volatile set search_path = public as $$
  -- mirrors POOL and PASSWORD_CARD_CHANCE in src/lib/cryptoRush.ts
  select jsonb_agg(case when random() < 0.05 then '{"kind":"password"}'::jsonb else
    ('[{"kind":"flat","value":10},{"kind":"flat","value":20},{"kind":"flat","value":30},{"kind":"flat","value":50},
       {"kind":"mult","value":2},{"kind":"mult","value":3},{"kind":"hack"},{"kind":"dud"}]'::jsonb)
      -> (floor(random() * 8)::int + n * 0) end)
  from generate_series(1, 3) n
$$;

-- p_pick: the option tapped, -1 when the time ran out.
-- p_id:   made up by the phone, one per question shown. Sending the same answer
--         twice (a retry on bad Wi-Fi) returns the first result and counts once.
-- p_ms:   how long the student took; only Classic's speed points use it.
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
  if ((v_mode in ('classic', 'homework') and coalesce(s.settings->>'assign', '') = 'true') or v_mode = 'homework'
      or (v_mode = 'classic' and exists (select 1 from questions where quiz_id = s.quiz_id and nafs_level is not null)))
     and exists (select 1 from question_responses where student_id = v_id and question_id = p_question)
  then
    return jsonb_build_object('correct', v_ok, 'correct_index', q.correct_index, 'points', 0, 'repeat', true, 'me', st__me(v_id));
  end if;

  if v_mode = 'classic' and v_ok then
    v_dur := coalesce(nullif((s.settings->>'timePerQ')::numeric, 0), 20);
    v_points := round(100 + 900 * greatest(0, least(1, 1 - greatest(0, coalesce(p_ms, 0)) / 1000.0 / v_dur)));
  elsif v_mode = 'hotpotato' and v_ok then v_points := 100;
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

-- Old question-list homework: the totals are written once, at the end.
create or replace function public.st_finish(p_key uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key);
begin
  update game_students g set
    total_answers = (select count(*) from question_responses r where r.student_id = v_id),
    correct_answers = (select count(*) from question_responses r where r.student_id = v_id and r.is_correct)
   from game_sessions s where g.id = v_id and s.id = g.session_id and s.settings->>'mode' = 'homework';
  return st__me(v_id);
end $$;

-- ── Crypto Rush ─────────────────────────────────────────────────────────────

create or replace function public.st_card(p_key uuid, p_index int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key); k student_keys; c jsonb;
begin
  select * into k from student_keys where student_id = v_id for update;
  c := k.deck -> p_index;
  if c is null or p_index < 0 then return jsonb_build_object('error', 'card'); end if;
  if c->>'kind' = 'flat' then update game_students set crypto = crypto + (c->>'value')::bigint where id = v_id;
  elsif c->>'kind' = 'mult' then update game_students set crypto = crypto * (c->>'value')::bigint where id = v_id;
  end if;
  update student_keys set deck = null, hack_target = null,
    allow = case when c->>'kind' in ('hack', 'password') then c->>'kind' end where student_id = v_id;
  return jsonb_build_object('card', c, 'me', st__me(v_id));
end $$;

-- Picks who gets hacked (the top fifth a little more often) and five passwords
-- to choose from. Which one is real stays here.
create or replace function public.st_hack_start(p_key uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key); k student_keys; v_session uuid; t record; v_choices jsonb;
begin
  select * into k from student_keys where student_id = v_id for update;
  if k.allow is distinct from 'hack' then return jsonb_build_object('error', 'card'); end if;
  select session_id into v_session from game_students where id = v_id;
  select id, name, coalesce(password, 'ghost_byte') as pwd into t from (
    select g.id, g.name, g.password,
           case when row_number() over (order by g.crypto desc) <= greatest(1, ceil(count(*) over () * 0.2)) then 1.1 else 1 end as w
      from game_students g where g.session_id = v_session and g.id <> v_id and g.approved) x
   order by -ln(1 - random()) / x.w limit 1;
  if t.id is null then return jsonb_build_object('error', 'none'); end if;
  select jsonb_agg(p order by random()) into v_choices from (
    select t.pwd as p union all
    select p from (
      select p from (
        select distinct g.password as p, 0 as o from game_students g
         where g.session_id = v_session and g.id not in (v_id, t.id) and g.password is not null
        union
        select f, 1 from unnest(array['null_route', '0xDEAD', 'admin_root', 'guest_42', 'no_signal', 'root_kit', 'byte_me']) f) d
       where p <> t.pwd order by o, random() limit 4) decoys) c;
  update student_keys set hack_target = t.id where student_id = v_id;
  return jsonb_build_object('target_id', t.id, 'target_name', t.name, 'choices', v_choices);
end $$;

create or replace function public.st_hack(p_key uuid, p_password text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key); k student_keys; r record; v_open boolean;
begin
  select * into k from student_keys where student_id = v_id for update;
  if k.allow is distinct from 'hack' or k.hack_target is null then return jsonb_build_object('error', 'card'); end if;
  update student_keys set allow = null, hack_target = null where student_id = v_id; -- one guess
  select s.status = 'running' into v_open from game_students g join game_sessions s on s.id = g.session_id where g.id = v_id;
  if not v_open then return jsonb_build_object('error', 'closed'); end if;
  select * into r from crypto_rush_hack(v_id, k.hack_target, p_password, 0.3 + random()::numeric * 0.4);
  return jsonb_build_object('success', coalesce(r.success, false), 'transferred', coalesce(r.transferred, 0), 'me', st__me(v_id));
end $$;

create or replace function public.st_password(p_key uuid, p_password text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key);
begin
  update student_keys set allow = null where student_id = v_id and allow = 'password';
  if not found or coalesce(btrim(p_password), '') = '' then return jsonb_build_object('error', 'card'); end if;
  update game_students set password = left(p_password, 40) where id = v_id;
  return jsonb_build_object('me', st__me(v_id));
end $$;

create or replace function public.st_breach_done(p_key uuid) returns void
language sql volatile security definer set search_path = public as $$
  update game_students set is_breached = false where id = st__id(p_key)
$$;

-- ── Pass It ─────────────────────────────────────────────────────────────────

-- A bomb went off in this student's hands: half their points, once per blast,
-- and only for a blast the projector really wrote down.
create or replace function public.st_boom(p_key uuid, p_event text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key);
begin
  update student_keys k set blasts = blasts || p_event
    from game_sessions s
   where k.student_id = v_id and s.id = k.session_id and p_event <> all (k.blasts)
     and s.settings->'hpFeed' @> jsonb_build_array(jsonb_build_object('id', p_event, 'kind', 'boom', 'to', v_id));
  if found then update game_students set crypto = floor(crypto * 0.5)::bigint where id = v_id; end if;
  return st__me(v_id);
end $$;

-- ── Lava Floor ──────────────────────────────────────────────────────────────

create or replace function public.st_towers(p_key uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.idx), '[]'::jsonb)
    from lava_towers t where t.session_id = (select session_id from game_students where id = st__id(p_key))
$$;

create or replace function public.st_tower_assign(p_key uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_session uuid;
begin
  select s.id into v_session from game_students g join game_sessions s on s.id = g.session_id
   where g.id = st__id(p_key) and s.status = 'running' and s.settings->>'mode' = 'lavafloor';
  if v_session is not null then perform lava_floor_assign(v_session); end if;
end $$;

-- ── Humans vs Zombies ───────────────────────────────────────────────────────

-- Each phone still decides its own fate (that is how the mode stays fast), but
-- it can only report known events, and the points for them are fixed here.
-- Mirrors POINTS in src/lib/humansVsZombies.ts.
create or replace function public.st_hvz(p_key uuid, p_event text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key);
begin
  update game_students g set
    team = case p_event when 'turned' then 'zombie' when 'cured' then 'human' else g.team end,
    crypto = g.crypto + case p_event when 'stun' then 25 when 'cure' then 75 when 'infect' then 100 when 'bite' then 30 else 0 end
   from game_sessions s
   where g.id = v_id and s.id = g.session_id and s.status = 'running' and s.settings->>'mode' = 'humansvszombies'
     and p_event in ('turned', 'cured', 'stun', 'cure', 'infect', 'bite');
  return st__me(v_id);
end $$;

-- ── Paint Fight ─────────────────────────────────────────────────────────────

create or replace function public.st_kill(p_key uuid) returns void
language sql volatile security definer set search_path = public as $$
  update game_students g set fight_kills = least(999, g.fight_kills + 1) from game_sessions s
   where g.id = st__id(p_key) and s.id = g.session_id and s.status = 'running' and s.settings->>'mode' = 'paintfight'
$$;

create or replace function public.st_stroke(p_key uuid, p_cells int[], p_op text default 'claim') returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key);
begin
  if v_id is null then raise exception 'no such player'; end if;
  insert into paint_fight_strokes (session_id, student_id, hue, cell_indices, op)
  select s.id, g.id, coalesce(g.fight_hue, 0), coalesce(p_cells, '{}'), p_op
    from game_students g join game_sessions s on s.id = g.session_id
   where g.id = v_id and s.settings->>'mode' = 'paintfight'
     -- the last capture lands a moment after the end
     and (s.status = 'running' or (s.status = 'finished' and s.ended_at > now() - interval '10 seconds'))
     and coalesce(array_length(p_cells, 1), 0) <= 60000;
end $$;

-- ── Don't Look Down ─────────────────────────────────────────────────────────

create or replace function public.st_height(p_key uuid, p_height int) returns void
language sql volatile security definer set search_path = public as $$
  update game_students g set height_reached = greatest(g.height_reached, least(p_height,
      round(greatest(3, least(40, coalesce((s.settings->>'minutes')::numeric, 5))) * 700 * 1.1)::int + 500))
    from game_sessions s
   where g.id = st__id(p_key) and s.id = g.session_id and s.settings->>'mode' = 'dontlookdown' and st__open(s, g)
$$;

-- Prices mirror the tier tables in src/lib/dontLookDown.ts.
create or replace function public.st_buy(p_key uuid, p_item text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := st__id(p_key); g game_students; v_cost int;
begin
  select * into g from game_students where id = v_id for update;
  v_cost := case p_item
    when 'income'    then (array[10, 100, 1000, 10000])[g.income_tier]
    when 'streak'    then (array[25, 250, 2500])[g.streak_drain_tier]
    when 'insurance' then (array[50, 500, 5000])[g.cash_insurance_tier]
    when 'energy'    then (array[150, 1000, 5000])[g.energy_tier]
    when 'battery'   then (array[300, 2000])[g.battery_tier]
    when 'jump'      then case when g.double_jump then null else 500 end
    when 'feather'   then 400 end;
  if v_cost is null or g.crypto < v_cost then return jsonb_build_object('ok', false, 'me', st__me(v_id)); end if;
  update game_students set crypto = crypto - v_cost,
    income_tier         = income_tier         + (p_item = 'income')::int,
    streak_drain_tier   = streak_drain_tier   + (p_item = 'streak')::int,
    cash_insurance_tier = cash_insurance_tier + (p_item = 'insurance')::int,
    energy_tier         = energy_tier         + (p_item = 'energy')::int,
    battery_tier        = battery_tier        + (p_item = 'battery')::int,
    double_jump         = double_jump or p_item = 'jump'
   where id = v_id;
  return jsonb_build_object('ok', true, 'me', st__me(v_id));
end $$;

-- ── Physical Games ──────────────────────────────────────────────────────────

create or replace function public.st_kit(p_kit text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not exists (select 1 from kits where id = p_kit and status = 'active') then return jsonb_build_object('error', 'kit-inactive'); end if;
  select jsonb_build_object('session', jsonb_build_object('id', id, 'lang', settings->>'lang')) into v
    from game_sessions where kit_id = p_kit and status = 'running' order by created_at desc limit 1;
  return coalesce(v, jsonb_build_object('error', 'no-session'));
end $$;

-- The next question for a scanned square. p_type is the printed square code
-- (SQUARE_TYPES in src/lib/physicalGames.ts). The same square scanned again
-- within 30 seconds gives the same question.
create or replace function public.st_draw(p_session uuid, p_type int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s game_sessions; v_q uuid; v_diff text; v_out jsonb;
begin
  select * into s from game_sessions where id = p_session and status = 'running' and settings->>'mode' = 'physical';
  if s.id is null or p_type not in (1, 2, 3, 5, 6) then return null; end if;
  perform pg_advisory_xact_lock(hashtext('draw' || p_session::text));

  select question_id into v_q from physical_last_scan
   where session_id = p_session and type_code = p_type and dispensed_at > now() - interval '30 seconds';
  if v_q is null then
    v_diff := case p_type when 1 then 'easy' when 3 then 'hard' when 6 then (array['easy', 'medium', 'hard'])[1 + floor(random() * 3)::int] else 'medium' end;
    -- a difficulty that has run out starts over; one the quiz doesn't have falls back to any question
    if not exists (select 1 from questions where quiz_id = s.quiz_id and difficulty = v_diff) then v_diff := null; end if;
    for i in 1..2 loop
      select id into v_q from questions q where quiz_id = s.quiz_id and (v_diff is null or difficulty = v_diff)
         and not exists (select 1 from physical_used_questions u where u.session_id = p_session and u.question_id = q.id)
       order by random() limit 1;
      exit when v_q is not null;
      delete from physical_used_questions u using questions q
       where u.session_id = p_session and q.id = u.question_id and (v_diff is null or q.difficulty = v_diff);
    end loop;
    if v_q is null then return null; end if;
    insert into physical_used_questions (session_id, question_id) values (p_session, v_q) on conflict do nothing;
    insert into physical_last_scan (session_id, type_code, question_id, dispensed_at) values (p_session, p_type, v_q, now())
      on conflict (session_id, type_code) do update set question_id = excluded.question_id, dispensed_at = now();
  end if;
  select jsonb_build_object('id', id, 'text', text, 'options', options, 'correct_index', correct_index) into v_out from questions where id = v_q;
  return v_out;
end $$;

-- ── pings ───────────────────────────────────────────────────────────────────

-- Empty on purpose: a listener learns that something changed, never what.
create or replace function public.st__ping() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_session uuid; v_payload jsonb := '{}';
begin
  if tg_table_name = 'game_sessions' then v_session := coalesce(new.id, old.id);
  else v_session := coalesce(new.session_id, old.session_id);
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'game_students' then
    -- a climb in progress is written every few seconds; no other phone needs it
    if to_jsonb(new) - 'height_reached' = to_jsonb(old) - 'height_reached' then return null; end if;
  end if;
  if tg_table_name = 'hack_events' then
    if not new.success then return null; end if;
    v_payload := jsonb_build_object('target_id', new.target_id);
  end if;
  begin
    perform realtime.send(v_payload, tg_argv[0], 'room-' || v_session::text, false);
  exception when others then null; -- a missed ping must never undo a score
  end;
  return null;
end $$;

drop trigger if exists st_ping on public.game_sessions;
create trigger st_ping after update or delete on public.game_sessions for each row execute function public.st__ping('session');
drop trigger if exists st_ping on public.game_students;
create trigger st_ping after insert or update or delete on public.game_students for each row execute function public.st__ping('students');
drop trigger if exists st_ping on public.lava_towers;
create trigger st_ping after insert or update on public.lava_towers for each row execute function public.st__ping('towers');
drop trigger if exists st_ping on public.hack_events;
create trigger st_ping after insert on public.hack_events for each row execute function public.st__ping('hack');

-- ── the teacher's side ──────────────────────────────────────────────────────

create or replace function public.owns_session(p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from game_sessions where id = p_session and teacher_id = auth.uid())
$$;
revoke all on function public.owns_session(uuid) from public, anon;
grant execute on function public.owns_session(uuid) to authenticated;

-- The host and the projector still place towers and referee the lava, through
-- wrappers that check whose game it is.
create or replace function public.lava_host_assign(p_session_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if owns_session(p_session_id) then perform lava_floor_assign(p_session_id); end if;
end $$;
create or replace function public.lava_host_referee(p_tower uuid, p_lava double precision, p_need int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if owns_session((select session_id from lava_towers where id = p_tower)) then perform lava_floor_referee(p_tower, p_lava, p_need); end if;
end $$;
revoke all on function public.lava_host_assign(uuid), public.lava_host_referee(uuid, double precision, int) from public, anon;
grant execute on function public.lava_host_assign(uuid), public.lava_host_referee(uuid, double precision, int) to authenticated;

-- ── who may call what ───────────────────────────────────────────────────────

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'st\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname not like 'st\_\_%' then execute format('grant execute on function %s to anon, authenticated', f.sig); end if;
  end loop;
end $$;
