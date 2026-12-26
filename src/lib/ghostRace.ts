// ── Ghost Race (سباق الأشباح) ────────────────────────────────────────────────
// A homework race. You drive a pickup down a desert road; every quiz question is
// a set of gates across it. Drive through the right one and you take off, through
// the wrong one and you're stuck in the sand while the others pull away, and the
// question comes back later. The other trucks are ghosts: classmates who already
// played, replayed from the times they answered. Nobody has to be online, and
// once you finish you're a ghost for whoever plays next.
//
// This file is the rules, pure and tested (ghostRace.test.ts). The road is drawn
// by ghostRaceRender.ts, the game is pages/play/GhostRaceGame.tsx.
//
// - The track is as long as the quiz: one mark per question. A run is the race
//   time at which each mark was reached, so it is also the whole recording.
// - It's a race against thinking kids, not against guessing ones: a question can
//   cost at most THINK_MAX, after that the race clock waits (the ghosts too).
//   A wrong gate costs more than that, a little more each time, and the question
//   comes back, so tapping anything is always slower than reading (the test simulates it).
// - Only the first race counts. Racing again is for fun, against your own ghost
//   as well. The server records a question's first try only (st_answer) and
//   takes one run per student (st_race_finish).

import { seeded, shuffle } from "@/lib/guessWho";

/** The race clock stops waiting for an answer after this long. */
export const THINK_MAX = 7000;
/** From answering to the next question. */
export const PASS = 1600;
/** How long the sand holds you, by how many times you've been stuck already: one slip
 *  is cheap, guessing sinks deeper each time. Digging (tapping) takes off up to DIG_MAX. */
export const DIG_MAX = 2000;
export const sandFor = (misses: number) => Math.min(13_000, 7000 + 1500 * misses) + DIG_MAX;
/** What one tap digs off. */
export const DIG = 250;
/** Fewest ghosts on the road; invented drivers fill in until the class has played. */
export const MIN_GHOSTS = 5;

export type Driver = {
  id: string; name: string;
  /** The name the shape and face come from (a classmate's full name). */
  full: string; color: number | null; face: number | null;
  /** Race time (ms) at each mark. */
  run: number[]; kind: "mate" | "bot" | "self";
};

export type RaceMate = { id: string; name: string; avatar_color?: number | null; avatar_face?: number | null; race_run?: unknown };

export const validRun = (run: unknown, marks: number): run is number[] =>
  Array.isArray(run) && run.length === marks && marks > 0 && run.every((t, i) => typeof t === "number" && t >= (i ? run[i - 1] : 0));

/** How many marks a run has passed by `t`. */
export const marksAt = (run: number[], t: number) => { let k = 0; while (k < run.length && run[k] <= t) k++; return k; };

/**
 * How far ahead of me a ghost is, in marks. Level on marks, whoever got to the
 * last one first is a little ahead, by up to LEAD. `grid`: their place on the
 * starting line, where nobody has done anything yet.
 */
const LEAD = 0.45;
export const gap = (mine: number[], ghost: number[], t: number, grid = 0) => {
  const km = marksAt(mine, t), kg = marksAt(ghost, t), at = Math.min(km, kg);
  if (!at) return kg - km + (kg === km ? 0.3 + 0.2 * grid : 0);
  const lead = (mine[at - 1] - ghost[at - 1]) / 10_000;
  return kg - km + Math.max(-LEAD, Math.min(LEAD, lead));
};

export const placeAmong = (mine: number[], ghosts: Driver[], t: number) =>
  1 + ghosts.filter(g => gap(mine, g.run, t) > 0).length;

/** An invented driver's run: right `skill` of the time, reading `pace` ms a question. */
export const inventRun = (marks: number, skill: number, pace: number, rnd: () => number): number[] => {
  const run: number[] = [];
  let t = 0, owed = 0, misses = 0; // missed questions still to come back
  const leg = (ok: boolean) => {
    t += Math.min(THINK_MAX, pace * (0.6 + 0.8 * rnd()));
    if (ok) { run.push(Math.round(t)); t += PASS; } else t += PASS + sandFor(misses++) - DIG_MAX * rnd();
  };
  while (run.length < marks) {
    const back = owed > 0 && (run.length + owed >= marks || rnd() < 0.3);
    if (back) { owed--; leg(true); continue; }
    const ok = rnd() < skill;
    if (!ok) owed++;
    leg(ok);
  }
  return run;
};

const BOTS: { ar: string; en: string; color: number; skill: number; pace: number }[] = [
  { ar: "غيمة", en: "Cloud", color: 1, skill: 0.95, pace: 4200 },
  { ar: "برق", en: "Bolt", color: 3, skill: 0.86, pace: 3600 },
  { ar: "زعتر", en: "Thyme", color: 0, skill: 0.8, pace: 5200 },
  { ar: "فلفل", en: "Pepper", color: 2, skill: 0.72, pace: 4800 },
  { ar: "سلحفاة", en: "Turtle", color: 4, skill: 0.66, pace: 6800 },
];

/** Who's on the road: every classmate with a recorded run, invented drivers up to MIN_GHOSTS, and your own first run on a rematch. */
export const lineUp = (o: { seed: string; mates: RaceMate[]; marks: number; ar: boolean; self?: number[] | null }): Driver[] => {
  const rnd = seeded(o.seed);
  const mates: Driver[] = o.mates.filter(m => validRun(m.race_run, o.marks)).map(m => ({
    id: m.id, name: m.name.trim().split(/\s+/)[0], full: m.name, color: m.avatar_color ?? null, face: m.avatar_face ?? null,
    run: m.race_run as number[], kind: "mate",
  }));
  const bots: Driver[] = BOTS.map(b => ({
    id: `bot-${b.en}`, name: o.ar ? b.ar : b.en, full: b.ar, color: b.color, face: null, run: inventRun(o.marks, b.skill, b.pace, rnd), kind: "bot",
  }));
  const all = [...mates, ...shuffle(bots, rnd).slice(0, Math.max(0, MIN_GHOSTS - mates.length))];
  if (o.self && validRun(o.self, o.marks)) all.push({ id: "self", name: o.ar ? "أول مرة" : "1st run", full: "", color: null, face: null, run: o.self, kind: "self" });
  return all;
};

export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
