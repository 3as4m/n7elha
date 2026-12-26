# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev -- --port 8082   # Start dev server
npm run build                # Production build
npm run lint                 # ESLint
npm run test                 # Run tests once (vitest)
npm run test:watch           # Watch mode
```

> GitHub repo: `https://github.com/3as4m/n7elha`. The project lives at `~/n7elha-work`; `.env.local` is not in git, so keep a copy of it somewhere safe.

Single test file: `npx vitest run src/test/example.test.ts`

Supabase — the CLI is **not** installed globally (no Homebrew binary, nothing on
`PATH`). Run it through npx, which works against the linked project without a
`SUPABASE_ACCESS_TOKEN`:
```bash
npx supabase@latest migration list                      # Compare local vs remote history
npx supabase@latest db push                             # Apply new migrations
npx supabase@latest functions deploy generate-quiz      # Deploy quiz AI function
npx supabase@latest functions deploy generate-question-image
npx supabase@latest secrets set KEY=value               # Set edge function secrets
```

> **DB migrations**: always run `migration list` before `db push`. Push applies
> *every* migration missing from the remote history, so if any past migration was
> ever applied by hand instead of pushed, a push will try to replay it. When the
> two columns line up, push is safe. Commands needing Docker (`db dump`, `db diff`,
> local stack) do not work here — Docker isn't installed.

## What this app is

**nehelha** is an Arabic-first classroom quiz game platform. Teachers create quizzes, host live sessions with a 4-char room code, and students join on their phones. Game modes (`session.settings.mode`, picked in `HostGame.tsx`):

- **Classic** (`classic`) — the original quiz race. Answer fast, earn more.
- **Crypto Rush** (`crypto_rush`) — hacking/crypto theme. Correct answers earn crypto. Power-up lets players hack rivals to steal crypto.
- **Pass It** (`hotpotato`) — live bombs (about one per five players) move between players; a right answer passes yours on, a wrong one keeps it. Fuses are hidden and random; a blast halves the holder's points and the bomb jumps to someone else. Rules in `passIt.ts`.
- **Lava Floor** (`lavafloor`) — every correct answer lays a brick on your tower (a whole course at once in team mode) while the lava rises underneath and erupts every 45s. The teacher picks who shares a tower (`settings.lfMode`): the whole class (one wall), teams (2-4), or solo. A tower the lava reaches is dunked until its members answer their way out; each fall costs one of `LIVES`, and a tower out of lives stays in the lava for good, its members' answers heating the lava for the others. The game ends early once one tower is left. Rules in `lavaFloor.ts`, drawing in `lavaFloorRender.ts`.
- **Humans vs Zombies** (`humansvszombies`) — real-time top-down infection game, Among Us style (players are drawn standing, facing left/right, on a top-down map): every phone renders a building of rooms and hallways around its own player with line-of-sight darkness; the projector shows no map, only the outbreak score. See the Game loop section.
- **Don't Look Down** (`dontlookdown`) — 2D parkour platformer (`dontLookDown.ts`). Right answers add energy (no limit), a wrong one takes a little, moving and jumping spend it; no shop, coins, streaks or weaker gravity (the founder had them removed); climb as high as you can before time runs out. A fall drops you back to the ground, and losing the height IS the cost.
- **Paint Fight** (`paintfight`) — free-for-all territory capture (paper.io / splix style), `paintFight.ts` / `paintFightRender.ts`. The arena is a round sheet of paper (a circle inscribed in a square cell grid; cells outside it are wall, `arenaMask`), sized at Start to three times the launch width. Its rim is solid but never lethal — you slide along it. Every player owns a round patch of ground. You drive out of it with a virtual joystick leaving a trail, and closing a loop back onto your own ground claims everything it encloses, taking it off whoever held it. You are only vulnerable outside your own territory: anyone touching your trail (or you touching it yourself) wipes everything you hold and respawns you on a fresh block. A color tank drains as you move and only a correct answer refills it; no per-question timer. Golden paint drops appear around the map (`goldenDropsAt`: positions are a pure function of session id + a 12s time slot, so every device agrees without a server; grabs are broadcast) and give a few seconds of speed boost (`SPEED_BOOST`; turning speeds up too so the turn radius is unchanged) — they never add paint, the questions stay the only source of color. The player stands still while the quiz is open. Players are drawn as their avatar (shape and face) filled with their paint color, the trail coming straight out of them. When the match ends the projector and every phone show the finished sheet framed (`PaintFightGallery`) before the results page. Synced by an append-only log over Supabase (`paint_fight_strokes`) with two ops, `claim` and `wipe`, replayed by every client with last-write-wins per cell; see that file's header for why cell-index batches are logged instead of raw pixels, and for the rule that each client is authoritative over its own capture and its own death and nothing else. Cell ownership is the *single* source of truth: territories are drawn from each player's cell set (collapsed to horizontal runs, filled and round-join-stroked as a cached world-space `Path2D` — flat vector shapes, no pixelation), so what's rendered is literally the score.
- **Who Is It?** (`guesswho`, مين هو؟) — homework only (`HOME_ONLY_MODES`, never under Host). A face-guessing board game against a rival across the table: pick your secret character, a right answer draws one of three cards (most let you ask about the rival's character), everybody ruled out falls over. Rules in `guessWho.ts`. See the Game loop section.
- **Ghost Race** (`ghostrace`, سباق الأشباح) — homework only. A desert pickup race against the recorded races of classmates who already played (bots fill in until enough have). Four gates per question; a wrong one leaves the truck in the sand and the question comes back. Rules in `ghostRace.ts`. See the Game loop section.
- **Physical Games** (`physical`) — printed board + QR scans, no student devices needed. One shared device (teacher's phone/tablet) scans the board's kit QR once to connect (`kits` table, manually seeded — no admin UI), then scans whichever of the 6 repeated square-type QRs a team lands on (`src/lib/physicalGames.ts`: green/white/red = easy/medium/hard, teal = rest, yellow = double, `?` = wildcard random difficulty) to pull the next unused question of that difficulty from the quiz's own `questions` table, tracked per-session in `physical_used_questions` and reshuffled once exhausted. Question-dispenser only — no live scoring/leaderboard, scoring happens on the physical board. Camera scanning via `qr-scanner`, with a manual text-entry fallback for when camera access fails. `HostGame.tsx` skips the normal lobby/room-code flow for this mode entirely (`startPhysical` creates the session directly as `running`).

**Host or Assign** comes before the game: `HostGame.tsx` first asks where the class plays. Host is everything above, live. Assign (`src/lib/assign.ts`) sends a link (`/hw/:sessionId`, which forwards to the normal `/join/:sessionId` game route) to a game played at home before an optional due date: a normal session of an assignable mode (`ASSIGNABLE_MODES`: Ghost Race, Who Is It?, Don't Look Down and Classic, the ones a student can play alone) with `settings.assign = true`, created already `running`. Classic homework has no clock: each student answers every quiz question once (picking up after a reload from their `question_responses`) and is done; Don't Look Down keeps a play time (`assignTimed`), each student getting their own `settings.minutes` from their `joined_at`. `AssignClock` frames the game in `Game.tsx` and ends it with their place on the class board. Homework has no per-question timer. The teacher watches `/app/games/:sessionId/assignment` (`AssignmentMonitor.tsx`). The stale-session reaper skips assignments (migration 20261203120000). The old question-list Homework mode is gone from the picker; `Homework.tsx` and `HomeworkMonitor` only serve old homework sessions.

Two languages (Arabic default, English toggle), always LTR layout regardless of language.

## Architecture

### Data flow

All state lives in Supabase — no separate backend. The teacher side reads and writes its own tables directly (row security: owner only) and listens with `postgres_changes`. AI goes through Edge Functions.

**Phones never touch tables.** Students have no account, so joining (`st_join`) gives the phone a secret key, kept in `localStorage` as `hash_key_<sessionId>` and in `student_keys` (no policies, unreadable). Everything a phone does goes through `src/lib/studentApi.ts` into a `st_*` SECURITY DEFINER function that takes that key (migration `20261226120000_student_keys.sql`); the policies that close the tables to everyone else are in `20261226130000_close_student_tables.sql`. Rules to keep:
- Questions reach the phone without `correct_index`. `st_answer` checks the pick, does the mode's scoring and returns `{correct, correct_index, points, me, deck}`. It is idempotent on the attempt id (`newAttempt()`), so retries never count twice. Never score on the phone.
- A new mode's student writes need a new `st_*` function with its amounts fixed in SQL, plus its scoring in `st_answer`. Numbers mirrored from `src/lib/<mode>.ts` must change in both places.
- Live updates for phones: triggers send an empty ping on the `room-<sessionId>` broadcast channel and the phone re-reads through its key (`watchRoom`, with a 12s poll as fallback). `postgres_changes` gives a phone nothing, except the `paint_fight_strokes` log (cell numbers and random ids), which stays publicly readable.
- The same name can rejoin from another phone only once the first has been quiet for 30s; the key then moves to the new phone.
- Still trusted from the phone: how fast a Classic answer was (clamped), Humans vs Zombies events, Paint Fight captures, Don't Look Down height (capped).

### Route structure

A new top-level route in `App.tsx` must also be added to `rewrites` in `vercel.json` (destination `/`, not `/index.html`, which `cleanUrls` removes). Without it the page still opens, through `404.html`, but with a 404 status, so Google won't index it.

**Teacher (`/app/*`)** — requires auth, wrapped in `TeacherLayout` (fixed sidebar, `collapsible="none"`, 5.5rem wide, icon-above-label style):
- `/app` → Dashboard
- `/app/quizzes` → list; `/app/quizzes/new?ai=1` → AI builder; `/app/quizzes/:id/edit` → manual editor
- `/app/host/:quizId` → mode picker then lobby config
- `/app/games/:sessionId/monitor` → single route, `GameMonitor.tsx` — reads `session.settings.mode` and renders the matching `*Monitor` component (`ClassicMonitor`, `HotPotatoMonitor`, `LavaFloorMonitor`, `HumansVsZombiesMonitor`, `DontLookDownMonitor`, `PaintFightMonitor`; unmatched mode falls through to `GameMonitor`'s own Crypto Rush view)
- `/app/games/:sessionId/results` → cinematic results screen
- `/app/analytics` → `Analytics.tsx`, a view of `src/lib/analytics.ts` (pure, tested): per-session accuracy over time, hardest questions with the wrong option most students picked, quizzes by times hosted, and students to check on — folded by the *name they typed*, since students never log in. Fetches page through PostgREST's 1000-row cap with `.range()`.
- `/app/settings` → account (display name, password) + language switcher

**Student (`/play/*`)** — no auth, identity in `localStorage`:
- `/play` → join with room code
- `/play/:sessionId` → single route, `Game.tsx` — reads `session.settings.mode` and renders the matching `*Game` component (`ClassicGame`, `HotPotatoGame`, `LavaFloorGame`, `HumansVsZombiesGame`, `DontLookDownGame`, `PaintFightGame`; unmatched mode falls through to `Game.tsx`'s own Crypto Rush view)

Adding a new mode means: a `settings.mode` string, a `*Game.tsx` + `*Monitor.tsx` pair, an entry in `HostGame.tsx`'s `MODES` array, the `if (mode === "...")` branch in both `Game.tsx` and `GameMonitor.tsx`, and usually a per-mode `src/lib/<mode>.ts` (+ a `<mode>Render.ts` for canvas-based modes) plus a migration adding its `game_students`/`game_sessions` columns.

### Database schema (key tables)

- `quizzes` — `title`, `subject`, `grade_level`, `source` (manual|ai), owned by `created_by`
- `questions` — `options` (jsonb array), `correct_index`, `image_url`, `position`-ordered
- `game_sessions` — `code`, `status` (lobby→running→finished), `settings` jsonb:
  - shared: `mode`, `minutes`, `maxStudents`, `timePerQ`
  - Crypto Rush: `cryptoCap`
- `game_students` — per-player per-session; shared: `correct_answers`, `total_answers`; Crypto Rush: `crypto`, `hacks_made`, `hacks_received`, `is_breached`, `password`; every other mode adds its own columns in its own migration (e.g. `fight_hue` for Paint Fight, energy/checkpoint columns for Don't Look Down) — check `supabase/migrations/` for the mode's migration file rather than assuming this list is exhaustive
- `hack_events` — Crypto Rush hack log
- `question_responses` — per-student per-question answer records
- `paint_fight_strokes` — Paint Fight's append-only log: one row per client flush carrying a batch of cell indices and an `op` (`claim` | `wipe`), see `paintFight.ts`'s header comment. (`paint_fight_powerups` is gone — the mode has had no power-ups for a while and the table was dropped with the territory rewrite.)
- `kits` — Physical Games boards, `id` is the printed short code (e.g. `K4471`), `status` (active|disabled); manually seeded, no admin UI yet. `game_sessions.kit_id` links a session to its kit.
- `physical_used_questions` — `(session_id, question_id)`, tracks which of a Physical Games session's own quiz questions have already been dispensed, cleared per-difficulty on exhaustion (see `physicalGames.ts`)

### Game loop: Crypto Rush

`Game.tsx` phase machine: `waiting → question → answered → output → hacking → breach → question → ...`

- Questions picked randomly client-side each round (not server-driven)
- Correct → `output` phase: `OutputCards` shows 3 face-down cards (flat crypto, multiplier, hack power-up, or a rare 5% "new password" card that opens the `repass` phase). Card pool and password pools live in `src/lib/cryptoRush.ts`.
- Wrong or timed out → `wrong` phase: full-screen red `WrongScreen` (`CryptoScreens.tsx`) showing the right answer, tap to continue
- Hack power-up → `hacking` phase: `HackingFlow` picks weighted random target, shows 5 password choices (1 real + 4 decoys), frozen once built
- If targeted → `breach` phase: `BreachModal` gives a task that costs progress on a mistake (type a code, repeat a sequence, tap 1-16, match pairs, sort numbers)
- The server deals the three cards (`st__deck`, mirrors `POOL`), picks the hack target and checks the password: `st_answer` → `st_card` → `st_hack_start` / `st_hack` / `st_password`. The phone never learns which password is real
- `GameMonitor.tsx` auto-ends game: polls every 500ms, sets `status = "finished"` when time or crypto cap hit

### Game loop: other modes

Briefer than the two above since they're less central, but real and shipped:

- **Classic** — simplest phase machine: `waiting → question → answered → done`. `ClassicGame.tsx` has a dev preview at `/join/preview?preview=1&mode=classic&phase=waiting|question|answered|finished|done` (`&lang=ar`, `&pick=N` to hold an answer) for iterating on a phase's UI without hosting a real session; the projector board has `/join/classic-board-preview`. Both are in the site's look (cream paper, buddy shapes on the answers, `ClassicPodium` for the top three). Other DEV-only preview routes (registered only under `import.meta.env.DEV`): `/join/dld-preview` (Don't Look Down, playable), `/join/pf-preview` (Paint Fight rules + look, with bots and a stand-in quiz), `/join/hvz-preview` (Humans vs Zombies, playable with bots; `?board=1` for the projector), `/join/analytics-preview` (the analytics page over a synthetic term; `?empty=1`, `?lang=en`), `/join/lava-preview` (Lava Floor board with bots).
- **Pass It** (Hot Potato in the code) — `waiting → question → answered → passing → exploded → done`. `passIt.ts` (pure, tested in `passIt.test.ts`) holds the rules. The projector (`HotPotatoMonitor`) is the only writer of the bombs: it keeps them in `settings.bombs` with a feed in `settings.hpFeed`, applies pass requests phones broadcast on `passit-<sessionId>`, blows up expired fuses, and holds fuses while the game is paused. When a phone sees a blast on itself it calls `st_boom`, which halves its points once per blast id and only for a blast the projector really logged.
- **Lava Floor** — towers against rising lava, `lavaFloor.ts` (rules, tested in `lavaFloor.test.ts`) / `lavaFloorRender.ts` (the projector's canvas; phones show only the questions, since the game is played in the room). Every correct answer lays a brick; a tower is `width` bricks wide (its member count at Start) and only finished courses count as height, so a 30-wide class wall rises at the same pace as one student's pillar. In team mode an answer lays `width` bricks (`bricksPerAnswer`, mirrored in the `lava_floor_answer` RPC, which `st_answer` calls, by the 20261025120000 migration), so a team steps up a course per answer; the lava runs closer behind teams (`PACE_TEAMS`, `eruptRise`), and `catchUpRate` pulls it up whenever it trails the lowest standing tower by more than `LAG_MAX`. Lives: `LIVES` per tower, `isOut` once a tower falls with none left (the projector never rescues it; `decidedEarly` ends the game when one tower is left or all are out; `rankTowers` orders the finish). Out towers keep answering and each right answer adds `HEAT_PER_ANSWER` to the lava. The board camera never shows more than `MAX_SPAN` meters, so bricks keep their size; it drops the ground, then the lava, then a runaway leader's top (its label pins to the top edge). Setups (`settings.lfMode`): `class` (one tower), `teams` (`lfTeams`, 2-4), `solo`. Towers live in `lava_towers`, assigned by `lava_host_assign` (the host at Start) or `st_tower_assign` (a phone that joins late). The projector owns the lava: it moves it, paces it to the typical tower's growth (`paceRate`), fires eruptions, writes snapshots to `lava_state` (kept out of `settings` so it can't race the pause control), and calls `lava_host_referee` to dunk or rescue a tower. Phones only call `st_answer`; the phone pieces (lava backdrop, answers as stone bricks, the lava-flood wrong screen that drains on its own) are in `components/game/LavaPhone.tsx`. Who wins is decided by `builtHeight` (bricks the members laid), never by `towerHeight`, since a rescue lifts a tower above the lava. A dunked tower needs `climbNeed(width)` correct answers to come back just above the lava. Dev preview with bots: `/join/lava-preview` (`?mode=class|teams|solo`, `?n=`, `?teams=`, `?erupt=5`, `?lang=en`; `?phone=1` for the phone, `&wrong=1` to hold the wrong screen). `lava_floor_builds`, the income/streak tier columns and the `lavaLevel` settings keys are leftovers from the shop version.
- **Humans vs Zombies** — `humansVsZombies.ts` (rules, pure map generator, collision, line of sight; tested in `hvzMap.test.ts`) / `hvzRender.ts`. The building is `buildMap(sessionId, ...settings.hvzRooms)`, so every phone builds the same map with nothing sent over the wire; `HostGame.startGame` sizes it from the roster (`roomsFor`) and draws the first zombies (`zeroCount`) before the session goes `running` (everyone joins as human). Zombies spawn in the lab and are held for `HEAD_START_MS`. A zombie touching a human turns them; humans have an auto-aiming stun gun. A zombie has `ZOMBIE_LIVES`: each hit stuns and costs one, and the last one cures it: it turns human where it fell (dazed for `CURE_MS`, broadcast as `cure`). `KO_ANSWERS` and the `ko` flag are leftovers from when a knockout sent it back to the lab. Walking drains `ENERGY` for both teams and only correct answers refill it (an empty tank or a knockout opens the quiz and it can't be closed), so answering isn't optional; correct answers also bring ammo (humans) or sprint charges (zombies), and every `PERK_STREAK` in a row a shield (human) or sense (zombie, shows every human). You stand still while the quiz is open. One room is the safe room (`m.safe`): its entrances are `SECRET` hatch tiles, floor to humans and wall to zombies (hidden from zombies' view and minimap too); a human gets `SAFE_ROOM.stayMs` inside, then is put outside a hatch and locked out for `SAFE_ROOM.lockMs`. The safe room is left out of the hallway spanning tree so zombies still reach every other room. Humans have `HUMAN_LIVES`: a zombie touch costs one (with `BITE_GRACE_MS` of immunity and a shove), the last turns them; a shield blocks a touch outright. Power-up boxes (`powerBoxesAt`, a pure function of session id + a 20s slot like Paint Fight's drops; grabs broadcast) give the grabber's team power: humans a Freeze (zombies in `POWER.radius` frozen, no life lost), zombies a Scream (humans in range slowed). Furniture is per room kind (`ROOM_KINDS[].props`, classrooms lay desks in rows) and stored as whole pieces in `m.props`. Sync is Paint Fight's model: positions/shots on a broadcast channel (`hvz-<sessionId>`), each client authoritative only over its own fate (a human decides it was tagged, a zombie that it was stunned) and reports only its own events through `st_hvz`, which fixes the points (mirrors `POINTS`). `HumansVsZombiesMonitor` referees: the game ends the moment one team has everybody (all zombies: zombies win; all cured: humans win), otherwise humans win if any survive the clock (survivors get `POINTS.survive`); `settings.winBy` records which (`infect`, `cure`, `clock`). The preview applies the same rules itself since it has no projector. Dev preview with bots: `/join/hvz-preview` (WASD/Space/E, `?team=zombie`, `?lang=ar`, `?board=1` for the projector). `hvz_actions` and the old tier columns are leftovers from the previous economy version.
- **Don't Look Down** — `dontLookDown.ts` (course generator, physics and energy amounts, all pure; tested in `dldLevel.test.ts`) / `dontLookDownRender.ts` (flat vector canvas, no image files) / `DontLookDownGame.tsx` / `DontLookDownMonitor.tsx` / `dontLookDown.css`. World space is +Y up and `y` is the top of a surface; the renderer flips it. The course is **generated per session**: `buildClimb(minutes, seed)` with the session id as the seed, so every phone gets the same one and every game a new one, sized to the session's length (~700m of world units per minute, `toMetres` is ×0.1). It winds left and right through three worlds (roofs, towers, space up to the moon) as a shuffled run of 13 kinds of obstacle (`KINDS`: posts, tilted planks, laundry lines, crumbling ledges, moving lifts, springs, wind, wall-jump shafts, zigzags...), each opening on a wide rest. Everyone has a double jump, its second jump about half as high, and some gaps need it (`needsDouble`). Gaps are asked for as a share of what `singleReach`/`doubleReach` allow, and the test sends a bot with the real physics over every link of many courses (`SEEDS=60` for a long run, `SHOW=1` for stats), so rerun it after touching physics or a kind.
  - `move()` is the whole physics step and knows nothing about energy: the caller charges for `jumped` and for walking. Look is flat cut paper with an ink outline and one soft shade; behind the course there is only sky and clouds (background buildings were turned down); the founder turned down both the pixel look and a 3D-ish one. On phones answer and jump stack down the right edge, arrows bottom left. The camera leans toward the next ledge on the route.
  - `st_answer` still pays coins and a streak and `st_buy` still exists; the phone ignores them, and the results page shows height.
  - The projector doesn't draw the course: each student stands on a named block at their best height, and the camera frames the class (a few stragglers are pinned to the bottom) while the bar on the left shows which part of the climb that is.
  - Dev preview, playable without a server: `/join/dld-preview` (`?fly=1` to fly over the whole map, `?min=`, `?seed=`, `?y=2000` to start that high, `?img=1`, `?lang=en`, `?assign=1`, `?phase=lobby|finished`; `?board=1&n=30&up=0.9` for the projector).
- **Paint Fight** — see the mode list above; `paintFight.ts` / `paintFightRender.ts` carry the fullest architecture comment of any mode file since it's the only one with continuous real-time position sync (virtual joystick + broadcast channel) rather than discrete per-question state.

- **Who Is It?** — `guessWho.ts` (pure rules, tested in `guessWho.test.ts`, which also simulates round length and win rates: rerun with `SHOW=1` after changing the deck) / `GuessWhoGame.tsx` (the table, one svg) / `WhoBuddy.tsx` (buddies with drawn faces and things to wear) / `WhoCards.tsx` / `guessWho.css`. The board is 20 people: up to 10 classmates who already joined, the rest invented; classmates never get a mustache, shemagh or flower. The rival is a bot sitting in for a classmate, right about as often as they were. Cards (`Card`): ask, color, drop, hush, rise, disguise. A missed question comes back (`COMES_BACK`, up to `MAX_TRIES`) but only the first try is recorded, in `st_answer`. When the quiz runs out mid-round: `FREE` questions, then a last guess. It ends itself (`endsItself` in `assign.ts`, AssignClock passes the `finish` function). Progress is in `localStorage` (`who_<session>_<student>`). Wins go through `st_who_win`, which mirrors `winPoints`. The hidden person is always "شخصيتك/عليها/لونها" in Arabic, so no gender is ever guessed. The rival sits still and reacts only with their face (the founder disliked them jumping). Dev preview: `/join/who-preview` (`?mates=8`, `?q=10`, `?lang=en`, `?keep=1`, `?cards=rise,hush` to fix the first draws, `?img=1` for questions with pictures).

- **Ghost Race** — `ghostRace.ts` (pure rules, tested in `ghostRace.test.ts`) / `ghostRaceRender.ts` (canvas) / `GhostRaceGame.tsx` / `ghostRace.css`. A *run* is the race time in ms at each mark, one mark per question; a ghost is just a run, so the gap between two trucks is `gap(mine, ghost, t)` and nothing is synced live. The first finished run goes to the server once (`st_race_finish` → `game_students.race_ms`, `race_run`), sent the moment the last question is answered, and is what the class is ranked on: lower is better, so show it with `assignScoreText`, never `assignScore`. Rematches are for fun, against your own first run. Reading is never punished: the race clock stops after `THINK_MAX` on a question, and sand deepens per miss (`sandFor`), so guessing is always slower than reading (a test holds this). Answers of up to 9 letters go on the gates themselves, anything longer or with a picture on buttons below. Progress is in `localStorage` (`race_<session>_<student>`), saved as if the sand were already served. Dev preview: `/join/race-preview` (`?mates=6`, `?q=4`, `?lang=en`, `?img=1`, `?long=1`, `?keep=1`). The browser draws a background tab once a second, so keep the tab in front when testing.

**Question pictures**: use `components/game/QuestionImage.tsx` (tap opens it full screen; a graph is unreadable at phone question size). Classic, Don't Look Down, Who Is It? and Ghost Race use it; the other modes still have a plain `<img>`.

### Results page

`GameResults.tsx`: `loading → cinematic → results`. Cinematic is pure CSS `@keyframes` (no framer-motion) with staggered `animation-delay`. Keyframes defined in `src/index.css`: `result-crash-in`, `result-scan`, `result-grow-x`, `result-fade-in`. Mode-aware sorting: Crypto Rush by `crypto` desc.

### AI edge functions

- `generate-quiz` → OpenRouter (`gemini-2.0-flash-001`) — document text + images → structured quiz via function calling
- `generate-question-image` → Google AI (`gemini-2.0-flash-exp-image-generation`) → base64 image, uploaded to `question-images` storage bucket

### Library

`/app/library` (`Library.tsx`, data in `src/lib/library.ts`): ready quizzes laid out grade -> subject -> unit -> lesson, 10 questions per lesson. One JSON file per grade and subject, `src/data/library/g<grade>-<subject>.json`, picked up by `import.meta.glob` and loaded lazily per grade (`loadGrade`), so the questions never ship in the main bundle; `GRADES` is whatever grades have files. Units and lessons follow the Saudi MOE curriculum (1448 edition); questions were drafted by Haiku and checked by a Sonnet pass, still worth a teacher's review. `g<3|6|9>-nafs.json` are Nafs (national test) practice tracks, one lesson per official performance level (very_low/low/mid/high) with that level's skills from the ETEC document; grade 3 has reading and math only, since Nafs tests no science in grade 3. Each Nafs subject also has "play all levels" (`copyNafsUnit`): all four levels in one quiz, every question tagged with `questions.nafs_level`. A quiz with tagged questions is a placement run in Classic: each question once, easiest level first, no repeats; the teacher sees the class on the levels (`NafsPanel`: class average, class level, students per level, accuracy per level) on the results page and the homework monitor. Placement rules in `src/lib/nafs.ts` (a level is reached at 70% right on it and every level below; our estimate, not official ETEC cut scores). Playing a lesson copies it into the teacher's quizzes (like the sample quiz, `grade_level` set) and opens the host screen. Dev previews: `/join/library-preview`, `/join/editor-preview` (the quiz editor).

### First game

A new teacher's empty states (dashboard, quiz list) offer `TryGameButton`: one tap inserts the bundled sample quiz (`src/lib/sampleQuiz.ts`, Arabic or English by current language, a real quiz in their account) and opens the host screen, so the first minute ends with a room code on the board.

### Auth

`AuthProvider` in `src/lib/auth.tsx`. `useAuth()` → `{ user, session, loading, signOut }`. Students bypass auth — identity in `localStorage` as `hash_student_${sessionId}` plus the secret `hash_key_${sessionId}` (see Data flow).

### i18n

`useTranslation()` / `t("key")`. Keys defined inline in `src/lib/i18n.ts` (no JSON files). Default: Arabic (`fallbackLng: "ar"`). Language stored in `localStorage` as `hash_lang`. Layout always LTR.

**Always call `triggerLangTransition()` from `src/lib/langTransitionBus.ts` before `i18n.changeLanguage()`** — the animated overlay won't play otherwise.

### Styling conventions

CSS variables and custom classes in `src/index.css`:
- `theme-game` — dark teal/coral for Crypto Rush game views
- `terminal-screen`, `terminal-scanlines`, `bg-grid` — projector/monitor screens

**No emojis anywhere.** Use Lucide icons or the letter avatar system instead. Letter avatars use a deterministic color hash:
```ts
const AV_COLORS = ["#2563eb","#16a34a","#b45309","#dc2626","#7c3aed","#0891b2","#c2410c","#0f766e"];
const av = (name: string) => {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffffffff;
  return { bg: AV_COLORS[Math.abs(h) % AV_COLORS.length], letter: (name.charAt(0) || "?").toUpperCase() };
};
```

Public site look (landing and inner pages): sections are sheets of cut paper (`components/site/PaperSheet.tsx`: uneven scissor edges, slight tilt, the buttons' hard offset shadow) instead of full-width bands or boxes, with "buddies" around them (`Buddy.tsx`: the 16 traced organic shapes in `buddyShapes.ts` with simple faces). Students are buddies too: `<Avatar>` and, for the canvas games, `drawAvatar` in `src/lib/avatarCanvas.ts` draw a student as their shape (from the name hash, `shapeIndexForName`), their picked color and face; that is the only avatar in the app. `ShapeField` scatters the same shapes faceless down both page edges as the site pattern (`PageShapes` puts it on every inner page). The footer shows the full logo mark large and white, never mirrored, tilted or drawn on. Site media (the games explainer video) is served from the site itself, `public/video/`; it used to be on the `nefelha-media` R2 bucket's r2.dev URL, but `*.r2.dev` is blocked on some networks in the region.

`font-handwritten` uses Caveat (Latin only). `HandWrittenTitle` (`src/components/ui/hand-writing-text.tsx`) detects Arabic text via `/[؀-ۿ]/` and animates the whole word as one unit — Arabic cannot be split per-character because the shaping engine needs adjacent characters to determine letter forms.

## Environment

```
VITE_SUPABASE_URL              # Supabase project URL
VITE_SUPABASE_PUBLISHABLE_KEY  # Supabase anon key — never use the service role key in frontend code
```

Edge function secrets:
```
OPENROUTER_API_KEY   # generate-quiz
GOOGLE_API_KEY       # generate-question-image
```

## Removed modes

Speed Challenge (`dodgeball`, a.k.a. Time Wizard) was removed. Its DB leftovers (`dodgeball_timer_taps`, `game_students.lives/eliminated/eliminated_at`, the `dodgeball_*` RPCs) are still in the database so old sessions' rows survive; `results.ts` and the analytics mode labels still know the mode so past games display correctly.
