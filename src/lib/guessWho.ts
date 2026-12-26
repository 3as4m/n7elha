// ── Who Is It? (مين هو؟) ─────────────────────────────────────────────────────
// A homework game in the spirit of the classic face-guessing board game. You
// and a rival each hold a secret card. A right answer in the quiz lets you draw one
// of three face-down cards; most let you ask something about theirs, and everybody
// it rules out falls over. Whoever is down
// to one name first has found the other.
//
// This file is the rules, pure and tested (guessWho.test.ts). The drawing is
// components/game/WhoBuddy.tsx, the table and the turns pages/play/GuessWhoGame.tsx.
//
// - The board is CAST people: classmates who already joined this homework (their
//   own name, shape and color), filled up with invented ones. Nobody has to be
//   online: the rival is a bot sitting in for a classmate, answering about as
//   well as they did.
// - What people wear is dealt per round. A mustache, shemagh or flower only ever
//   goes to invented people whose name fits it, never to a classmate.
// - No two people look the same to the questions, so a round can always be solved.
// - A missed quiz question comes back a few turns later, up to MAX_TRIES. Only the
//   first try counts for the teacher (the server sees to that, in st_answer).
// - Points live on the server: st_answer (100 for a first-try right answer) and
//   st_who_win, which mirrors winPoints() and caps how many wins it believes.

import { CIRCLE_COLORS, resolveColor, shapeIndexForName } from "@/lib/avatarIdentity";
import { BUDDY_SHAPES, type BuddyShape } from "@/components/site/buddyShapes";

export const CAST = 20;
export const MAX_MATES = 10;
export const MAX_TRIES = 3;
/** A missed question comes back after this many others. */
export const COMES_BACK = 3;

export type Hat = "shemagh" | "cap" | "beanie" | "flower";
export type Glasses = "round" | "sun";
export type Look = { color: number; hat: Hat | null; glasses: Glasses | null; mustache: boolean; bow: boolean };
export type Person = { name: string; shape: BuddyShape; mood: number; mate: boolean; look: Look };
export type Rival = { name: string; shape: BuddyShape; color: number; look: Look; mate: boolean; skill: number };

export type Ask =
  | { k: "hat"; v: Hat } | { k: "glasses" } | { k: "sun" } | { k: "mustache" } | { k: "bow" } | { k: "color"; v: number };

export type Round = {
  no: number; cast: Person[]; rival: Rival;
  /** Index in the cast: who I am, who they are. */
  mine: number; his: number;
  /** Who's still standing on my board, and on theirs. Nobody holds the other's card, so your own starts down. */
  up: boolean[]; hisUp: boolean[];
  over: null | "won" | "lost";
};

/** What a round needs to know about a classmate (a game_students row). */
export type Mate = { id: string; name: string; avatar_color?: number | null; correct_answers?: number | null; total_answers?: number | null };

// ── asking ──────────────────────────────────────────────────────────────────

export const PROPS: Ask[] = [
  { k: "hat", v: "shemagh" }, { k: "hat", v: "cap" }, { k: "hat", v: "beanie" }, { k: "hat", v: "flower" },
  { k: "glasses" }, { k: "sun" }, { k: "mustache" }, { k: "bow" },
];
export const COLORS: Ask[] = CIRCLE_COLORS.map((_, v) => ({ k: "color", v }));
export const ASKS: Ask[] = [...PROPS, ...COLORS];

export const askId = (a: Ask) => ("v" in a ? `${a.k}-${a.v}` : a.k);

export const fits = (p: Person, a: Ask): boolean => {
  const l = p.look;
  switch (a.k) {
    case "hat": return l.hat === a.v;
    case "glasses": return l.glasses !== null;
    case "sun": return l.glasses === "sun";
    case "mustache": return l.mustache;
    case "bow": return l.bow;
    case "color": return l.color === a.v;
  }
};

export const standing = (up: boolean[]) => up.reduce((n, u) => n + (u ? 1 : 0), 0);

/** The people an answer rules out: the ones still standing that don't match it. */
export const ruledOut = (cast: Person[], up: boolean[], a: Ask, yes: boolean) =>
  cast.map((p, i) => i).filter(i => up[i] && fits(cast[i], a) !== yes);

/** Would asking this change anything? */
export const useful = (cast: Person[], up: boolean[], a: Ask) => {
  const n = cast.filter((p, i) => up[i] && fits(p, a)).length;
  return n > 0 && n < standing(up);
};

/** What the rival asks: a decent question, not always the best one. */
export const rivalAsk = (cast: Person[], up: boolean[], rnd: () => number = Math.random, colorOnly = false): Ask | null => {
  const half = standing(up) / 2;
  const good = (colorOnly ? COLORS : ASKS).filter(a => useful(cast, up, a))
    .map(a => ({ a, off: Math.abs(half - cast.filter((p, i) => up[i] && fits(p, a)).length) }))
    .sort((x, y) => x.off - y.off).slice(0, 5);
  return good.length ? good[Math.floor(rnd() * good.length)].a : null;
};

/** The student picks who to be: whoever looks like the most others is hardest to find. */
export const takeCard = (r: Round, mine: number): Round => {
  const his = r.his === mine ? r.mine : r.his;
  return { ...r, mine, his, up: r.cast.map((_, i) => i !== mine), hisUp: r.cast.map((_, i) => i !== his) };
};

/**
 * With only a few questions left there aren't enough turns for a full table, so
 * the round opens with some people already down on both boards. The rival gets
 * fewer down: a student who answers all four right shouldn't lose to luck.
 */
export const shortenRound = (r: Round, questions: number): Round => {
  if (questions * 2 >= CAST) return r;
  const rnd = seeded(`${r.no}|${r.mine}|${r.his}|${questions}`);
  const some = (must: number, up: boolean[], keep: number) => {
    const stay = new Set([must, ...shuffle(r.cast.map((_, i) => i).filter(i => i !== must && up[i]), rnd).slice(0, keep - 1)]);
    return r.cast.map((_, i) => stay.has(i));
  };
  return { ...r, up: some(r.his, r.up, Math.max(3, questions * 2)), hisUp: some(r.mine, r.hisUp, Math.max(8, questions * 3)) };
};

/** Mirrored in st_who_win. `left`: how many were still standing on the rival's board. */
export const winPoints = (left: number) => 200 + 10 * Math.max(1, Math.min(CAST, Math.round(left)));

// ── the cards ───────────────────────────────────────────────────────────────
// Asking on every right answer finds anyone in about five questions, too short
// for a homework. The cards slow the hunt and turn it around now and then.

export type Card = "ask" | "color" | "drop" | "hush" | "rise" | "disguise";
/** Draw weights. The rival never hushes you: losing a turn you earned isn't fun. */
const WEIGHTS: Record<"me" | "him", Record<Card, number>> = {
  me: { ask: 25, color: 21, drop: 16, hush: 12, rise: 15, disguise: 11 },
  him: { ask: 28, color: 25, drop: 19, hush: 0, rise: 28, disguise: 0 },
};
export const DROP = 2, RISE = 4;
/** Questions on the house once the quiz has run out mid-round, before the last guess. */
export const FREE = 2;
/** After this many draws without a free question, the next one is a free question. */
export const DRY = 3;

/** What this card would do now; a card that would do nothing is never drawn. */
const playable = (r: Round, who: "me" | "him", c: Card) => {
  const mine = who === "me" ? r.up : r.hisUp, theirs = who === "me" ? r.hisUp : r.up;
  if (c === "color") return COLORS.some(a => useful(r.cast, mine, a));
  if (c === "drop") return standing(mine) > DROP + 1; // the last step is always a question or a guess
  if (c === "rise") return CAST - 1 - standing(theirs) >= RISE;
  if (c === "disguise") return CAST - 1 - standing(theirs) >= RISE + 1;
  return true;
};

export const drawCard = (r: Round, who: "me" | "him", dry: number, rnd: () => number = Math.random): Card => {
  if (dry >= DRY) return "ask";
  const can = (Object.keys(WEIGHTS[who]) as Card[]).filter(c => WEIGHTS[who][c] && playable(r, who, c));
  let n = rnd() * can.reduce((t, c) => t + WEIGHTS[who][c], 0);
  return can.find(c => (n -= WEIGHTS[who][c]) < 0) ?? "ask";
};

/** The two cards you didn't pick: only there to be missed, so never the one you got. */
export const missedCards = (got: Card, rnd: () => number = Math.random): Card[] =>
  shuffle((Object.keys(WEIGHTS.me) as Card[]).filter(c => c !== got), rnd).slice(0, 2);

/** Two wrong people for a glimpse to knock over. */
export const glimpse = (up: boolean[], right: number, rnd: () => number = Math.random) =>
  shuffle(up.map((u, i) => (u && i !== right ? i : -1)).filter(i => i >= 0), rnd).slice(0, DROP);

/** Fallen people who get back up. `own`: the board owner's card, which never stands on it. */
export const getUp = (up: boolean[], own: number, n = RISE, rnd: () => number = Math.random) =>
  shuffle(up.map((u, i) => (!u && i !== own ? i : -1)).filter(i => i >= 0), rnd).slice(0, n);

/** I swap my card for somebody the rival has already ruled out, who stands back up among a few others. */
export const disguise = (r: Round, rnd: () => number = Math.random): { round: Round; rise: number[] } => {
  const rise = getUp(r.hisUp, r.his, RISE, rnd), mine = rise[0] ?? r.mine;
  return { rise, round: { ...r, mine, up: r.up.map((u, i) => u && i !== mine), hisUp: r.hisUp.map((u, i) => u || rise.includes(i)) } };
};

// ── the quiz ────────────────────────────────────────────────────────────────

export const afterMiss = (queue: string[], tries: number): string[] => {
  const [q, ...rest] = queue;
  if (tries >= MAX_TRIES) return rest;
  const at = Math.min(COMES_BACK, rest.length);
  return [...rest.slice(0, at), q, ...rest.slice(at)];
};

// ── dealing a round ─────────────────────────────────────────────────────────

export const seeded = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const shuffle = <T,>(xs: readonly T[], rnd: () => number): T[] => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

const HE = {
  ar: ["فهد", "بدر", "تركي", "سعود", "ماجد", "راكان", "خالد", "زياد", "نايف", "مشاري", "سلمان", "طلال", "وليد", "هزاع"],
  en: ["Fahad", "Badr", "Turki", "Saud", "Majed", "Rakan", "Khalid", "Ziyad", "Naif", "Mishari", "Salman", "Talal", "Waleed", "Hazza"],
};
const SHE = {
  ar: ["نورة", "لولو", "ريم", "جود", "هيا", "دانة", "شهد", "غلا", "لمى", "رغد", "أروى", "بسمة", "مها", "وجد"],
  en: ["Noura", "Lulu", "Reem", "Joud", "Haya", "Dana", "Shahad", "Ghala", "Lama", "Raghad", "Arwa", "Basma", "Maha", "Wajd"],
};
/** Regulars at the table when no classmate has played yet. */
const REGULARS: { ar: string; en: string; shape: BuddyShape; color: number; look: Partial<Look>; skill: number }[] = [
  { ar: "أبو العرّيف", en: "Mr. Know-It-All", shape: "heart", color: 5, look: { glasses: "round" }, skill: 0.6 },
  { ar: "العم صالح", en: "Uncle Saleh", shape: "pebble", color: 6, look: { hat: "shemagh", mustache: true }, skill: 0.66 },
  { ar: "الجدة حصة", en: "Grandma Hessa", shape: "blob", color: 2, look: { hat: "flower", glasses: "round" }, skill: 0.72 },
  { ar: "المحقق نبيه", en: "Detective Nabeeh", shape: "spool", color: 1, look: { glasses: "sun", mustache: true }, skill: 0.78 },
  { ar: "دحومي", en: "Dahoomi", shape: "stack", color: 3, look: { hat: "cap" }, skill: 0.6 },
];

const SHAPES = Object.keys(BUDDY_SHAPES) as BuddyShape[];
const shapeOf = (name: string) => SHAPES[shapeIndexForName(name, SHAPES.length)];
const colorOf = (m: Mate) => m.avatar_color ?? Math.max(0, CIRCLE_COLORS.indexOf(resolveColor(m.name)));

/** "محمد العتيبي" fits a small card as "محمد", or "محمد ا" when there are two. */
export const cardNames = (names: string[]): (string | null)[] => {
  const used = new Set<string>();
  return names.map(full => {
    const [first = "", second = ""] = full.trim().split(/\s+/);
    const short = [...first].slice(0, 9).join("");
    for (const n of [short, second ? `${short} ${[...second.replace(/^ال/, "")][0] ?? ""}`.trim() : short]) {
      if (n && !used.has(n)) { used.add(n); return n; }
    }
    return null;
  });
};

const lookKey = (l: Look) => [l.color, l.hat, l.glasses, l.mustache, l.bow].join();

const dress = (people: { sex: "he" | "she" | null; color: number }[], rnd: () => number): Look[] => {
  const all = people.map((_, i) => i);
  for (let attempt = 0; ; attempt++) {
    const looks: Look[] = people.map(p => ({ color: p.color, hat: null, glasses: null, mustache: false, bow: false }));
    const deal = (n: number, who: number[], put: (l: Look) => void) => shuffle(who, rnd).slice(0, n).forEach(i => put(looks[i]));
    const he = all.filter(i => people[i].sex === "he"), she = all.filter(i => people[i].sex === "she");
    deal(4, he, l => { l.hat = "shemagh"; });
    deal(3, she, l => { l.hat = "flower"; });
    deal(4, all.filter(i => !looks[i].hat), l => { l.hat = "cap"; });
    deal(3, all.filter(i => !looks[i].hat), l => { l.hat = "beanie"; });
    deal(5, he, l => { l.mustache = true; });
    deal(5, all, l => { l.glasses = "round"; });
    deal(3, all.filter(i => !looks[i].glasses), l => { l.glasses = "sun"; });
    deal(7, all, l => { l.bow = true; });
    if (new Set(looks.map(lookKey)).size === looks.length) return looks;
    // Very unlucky classes only (many classmates in one color): nudge an invented person's color.
    if (attempt > 60) { const i = all.filter(j => people[j].sex)[attempt % all.filter(j => people[j].sex).length]; people[i].color = (people[i].color + 1) % CIRCLE_COLORS.length; }
  }
};

export const dealRound = (o: { seed: string; no: number; mates: Mate[]; faced?: string[]; ar: boolean }): Round => {
  const rnd = seeded(`${o.seed}|${o.no}`);
  const lang = o.ar ? "ar" : "en";

  // A classmate who has already played, else one of the regulars; a new face each round.
  // Not on the board as well: that would be one buddy in two places.
  const faced = new Set(o.faced ?? []);
  const played = shuffle(o.mates.filter(m => (m.total_answers ?? 0) >= 3 && !faced.has(m.name)), rnd)[0];
  let rival: Rival;
  if (played) {
    const acc = (played.correct_answers ?? 0) / Math.max(1, played.total_answers ?? 1);
    const color = colorOf(played);
    rival = {
      name: played.name.trim().split(/\s+/)[0], shape: shapeOf(played.name), color, mate: true,
      skill: Math.max(0.45, Math.min(0.85, acc)),
      look: { color, hat: null, glasses: rnd() < 0.5 ? "round" : null, mustache: false, bow: rnd() < 0.5 },
    };
  } else {
    const r = REGULARS.find(x => !faced.has(x[lang])) ?? REGULARS[o.no % REGULARS.length];
    rival = { name: r[lang], shape: r.shape, color: r.color, mate: false, skill: r.skill,
      look: { color: r.color, hat: null, glasses: null, mustache: false, bow: false, ...r.look } };
  }
  const picked = shuffle(o.mates.filter(m => m !== played), rnd).slice(0, MAX_MATES);
  const short = cardNames(picked.map(m => m.name));
  const mates = picked.map((m, i) => ({ m, name: short[i] })).filter((x): x is { m: Mate; name: string } => !!x.name);
  const taken = new Set([...mates.map(x => x.name), rival.name]);

  const need = CAST - mates.length;
  const he = shuffle(HE[lang].filter(n => !taken.has(n)), rnd).slice(0, Math.ceil(need / 2));
  const she = shuffle(SHE[lang].filter(n => !taken.has(n)), rnd).slice(0, need - he.length);

  // invented people even the colors out
  const count = CIRCLE_COLORS.map((_, c) => mates.filter(x => colorOf(x.m) === c).length);
  const nextColor = () => {
    const min = Math.min(...count);
    const c = shuffle(count.map((n, i) => (n === min ? i : -1)).filter(i => i >= 0), rnd)[0];
    count[c]++;
    return c;
  };
  const people = shuffle([
    ...mates.map(x => ({ name: x.name, shape: shapeOf(x.m.name), color: colorOf(x.m), sex: null as "he" | "she" | null })),
    ...he.map(name => ({ name, shape: SHAPES[Math.floor(rnd() * SHAPES.length)], color: nextColor(), sex: "he" as const })),
    ...she.map(name => ({ name, shape: SHAPES[Math.floor(rnd() * SHAPES.length)], color: nextColor(), sex: "she" as const })),
  ], rnd);
  const looks = dress(people, rnd);
  const cast: Person[] = people.map((p, i) => ({ name: p.name, shape: p.shape, mood: Math.floor(rnd() * 5), mate: !p.sex, look: looks[i] }));

  const mine = Math.floor(rnd() * CAST);
  const his = (mine + 1 + Math.floor(rnd() * (CAST - 1))) % CAST;

  return { no: o.no, cast, rival, mine, his, up: cast.map((_, i) => i !== mine), hisUp: cast.map((_, i) => i !== his), over: null };
};
