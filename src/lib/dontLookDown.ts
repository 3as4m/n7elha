
// ── Don't Look Down (لا تشوف تحت) — 2D parkour platformer ─────────────────────────────────
// World space: +X right, +Y UP (a platform at y=400 is higher than one at y=0).
// The renderer flips Y when drawing so world-up reads as screen-up.

export const WORLD = {
  gravity: -2200,        // px/s²
  moveAccel: 4200,       // px/s² while a direction key is held
  moveDecel: 5200,       // px/s² when no direction key is held
  maxRunSpeed: 430,      // px/s horizontal cap
  jumpVelocity: 900,     // px/s applied on jump
  doubleJumpVelocity: 620, // the second jump, in the air: about half as high as the first
  maxFallSpeed: -1600,   // terminal velocity (negative = falling)
  playerW: 34,
  playerH: 46,
  wallJump: 860,         // off a solid wall, up...
  wallKick: 430,         // ...and away from it
  wallSlide: -190,       // fastest slide while leaning on a wall
  windRise: 440,         // how fast a wind column lifts you
};

// ── Energy ────────────────────────────────────────────────────────────────
// The whole economy: right answers bring it, moving spends it. There is no limit on
// how much you can save up, and nothing to buy with it.
export const ENERGY = {
  start: 100,
  moveDrainPerSec: 2,
  jumpCost: 15,
  doubleCost: 8,
  rewardPerCorrect: 50,
  /** What a wrong answer takes: one jump's worth, so blind guessing gets you nowhere. */
  wrongCost: 15,
  /** At or below this, warn before the player commits to a jump they can't afford. */
  low: 30,
};

/**
 * World units are the physics grid; metres are what a player reads. The tower
 * is generated at roughly 700 units per minute, and showing that 1:1 put a
 * five minute climb several thousand metres up, which reads as nonsense.
 *
 * This is display only. Every stored `height_reached`, platform position and
 * jump reach stays in world units, so physics, level generation, ranking and
 * dldLevel.test.ts are all untouched by it. Anything that prints an "m" to a
 * person must go through `toMetres`, or two screens will disagree.
 */
export const METRES_PER_UNIT = 0.1;
export const toMetres = (units: number) => Math.max(0, Math.round(units * METRES_PER_UNIT));

// ── Reach ───────────────────────────────────────────────────────────────────
// Every gap is asked for as a share of these, so a change to gravity or jump
// height re-tunes the whole course instead of quietly stranding a player.

const G = -WORLD.gravity;

/** Peak of a standing jump, and of one spent with the second jump at its apex. */
export const JUMP_APEX = (WORLD.jumpVelocity ** 2) / (2 * G);
export const DOUBLE_APEX = JUMP_APEX + (WORLD.doubleJumpVelocity ** 2) / (2 * G);

/** How far one jump carries horizontally while ending `dy` higher. */
export const singleReach = (dy: number) => {
  const disc = WORLD.jumpVelocity ** 2 - 2 * G * dy;
  return disc < 0 ? -1 : (WORLD.maxRunSpeed * (WORLD.jumpVelocity + Math.sqrt(disc))) / G;
};

/** The same, spending the second jump at the apex of the first. */
export const doubleReach = (dy: number) =>
  dy >= DOUBLE_APEX ? -1 : WORLD.maxRunSpeed * ((WORLD.jumpVelocity + WORLD.doubleJumpVelocity) / G + Math.sqrt((2 * (DOUBLE_APEX - dy)) / G));

// ── The course ──────────────────────────────────────────────────────────────
// It's generated, a different one for every session: the seed is the session id,
// so each phone and the projector build the same course with nothing sent over the
// wire. It winds left and right across a wide map, and it is made of set pieces
// (KINDS) that are climbed in different ways, not one ledge repeated.

/** The three worlds the climb goes through, bottom to top. */
export type Zone = "roofs" | "towers" | "space";
export type Art =
  | "roof" | "deck" | "station"                                  // wide rests
  | "plank" | "balcony" | "steel" | "lattice" | "scaffold" | "cloud" | "panel" // ledges
  | "tank" | "palm" | "lamp" | "barrel" | "pipe" | "star" | "balloon" | "rock" // small ones
  | "line" | "awning" | "puff" | "fan" | "wall" | "crate" | "moon" | "street";

export type Piece = {
  /** Bounds. `y` is the highest point of the surface, `h` how thick it is drawn (or how tall, for a solid wall). */
  x: number; y: number; w: number; h: number;
  /** The surface you land on, left to right. Two points for a flat or tilted one, more for a sagging line. */
  pts: [number, number][];
  art: Art; zone: Zone; stage: number;
  /** Blocks from every side. Everything else is only solid from above. */
  solid?: boolean;
  /** Slides back and forth: this far either side of where it is written down, over `ms`. */
  move?: { dx: number; dy: number; ms: number; phase: number };
  /** Throws you up at this speed. */
  spring?: number;
  /** Falls away shortly after you step on it, and comes back. */
  crumble?: boolean;
  checkpoint?: boolean;
  /** One jump doesn't get here: it takes the second one too. */
  needsDouble?: boolean;
  /** A practice obstacle on the street, not part of the climb. */
  tutorial?: boolean;
  summit?: boolean;
};
/** A column of rising air. */
export type Wind = { x: number; y: number; w: number; h: number };
export type Hint = { x: number; y: number; en: string; ar: string };
/** How each piece of the route is reached from the one before it. */
export type Link = { from: number; to: number; how: "jump" | "spring" | "wind" | "wall" | "ride"; wind?: number };

export type Climb = {
  minutes: number; seed: string;
  pieces: Piece[]; winds: Wind[]; hints: Hint[]; route: Link[];
  groundY: number; summitY: number;
  /** Where the climb starts on the street, for the arrow that points back to it. */
  startX: number;
  /** Heights where the towers and the open sky begin. */
  towersY: number; spaceY: number;
  /** How far the map reaches sideways. */
  minX: number; maxX: number;
};

export const CRUMBLE_MS = 700;
export const CRUMBLE_BACK_MS = 2600;
/** The climb wanders this far either side of its start. */
const REACH_X = 2500;

/** How tall a climb is for a session's length. The server caps heights by the same number (st_height). */
export const climbHeightFor = (minutes: number) =>
  Math.round(Math.max(3, Math.min(40, minutes || 5)) * 700);

const rngFrom = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const KINDS = ["hop", "posts", "tilt", "lines", "crumble", "beams", "dip", "leap", "shaft", "spring", "wind", "lift", "zigzag"] as const;
export type Kind = typeof KINDS[number];
/** Pieces that mostly go up. They're what the climb turns around on. */
const UPWARD: Kind[] = ["shaft", "spring", "wind", "lift", "zigzag"];
/** How far up (0..1) each kind first shows up. */
const FROM: Partial<Record<Kind, number>> = { posts: 0.12, crumble: 0.2, beams: 0.12, dip: 0.15, leap: 0.1, shaft: 0.06, tilt: 0.04 };

const LEDGES: Record<Zone, Art[]> = {
  roofs: ["plank", "balcony", "plank", "tank"], towers: ["steel", "lattice", "scaffold", "barrel"], space: ["cloud", "panel", "cloud", "rock"],
};
const SMALL: Record<Zone, Art[]> = {
  roofs: ["tank", "palm", "lamp"], towers: ["barrel", "pipe", "lamp"], space: ["star", "balloon", "rock"],
};
const RESTS: Record<Zone, Art> = { roofs: "roof", towers: "deck", space: "station" };
const NATURAL: Partial<Record<Art, number>> = { tank: 76, palm: 84, lamp: 52, barrel: 54, pipe: 58, star: 58, balloon: 92, rock: 84 };
const THICK: Partial<Record<Art, number>> = { plank: 20, balcony: 22, steel: 24, lattice: 26, scaffold: 18, cloud: 34, panel: 16, roof: 26, deck: 28, station: 30, awning: 26, puff: 34, fan: 34, line: 8, crate: 58 };

const HINTS: Partial<Record<Kind, [string, string]>> = {
  shaft: ["TAP JUMP FROM WALL TO WALL", "نط من جدار لجدار"],
  spring: ["LAND ON IT, IT THROWS YOU UP", "انزل عليها وترفعك"],
  wind: ["LET THE WIND LIFT YOU", "خل الهوا يرفعك"],
  crumble: ["DON'T STOP, THEY FALL", "لا توقف، تطيح"],
  leap: ["JUMP TWICE HERE", "هنا نط مرتين"],
};

export const buildClimb = (minutes: number, seed = ""): Climb => {
  const target = climbHeightFor(minutes);
  const rnd = rngFrom(`${seed}|${target}`);
  const between = (a: number, b: number) => a + (b - a) * rnd();
  const count = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rnd() * list.length)];

  const pieces: Piece[] = [], winds: Wind[] = [], hints: Hint[] = [], route: Link[] = [];
  const towersY = target * 0.34;
  let spaceY = Infinity;
  let stage = 0, dir: 1 | -1 = 1, zone: Zone = "roofs";
  /** Where the route leaves from: a piece, and the two ends of it. */
  let last = 0;

  const flat = (x: number, y: number, w: number, art: Art, more: Partial<Piece> = {}): Piece =>
    ({ x, y, w, h: THICK[art] ?? 40, pts: [[x, y], [x + w, y]], art, zone, stage, ...more });
  const add = (p: Piece, how: Link["how"] | null = "jump", wind?: number) => {
    pieces.push(p);
    if (how) { route.push({ from: last, to: pieces.length - 1, how, wind }); last = pieces.length - 1; }
    return p;
  };
  /** The end of a piece on the side we're heading, where it gets closest to what comes next. */
  const exit = (p: Piece) => {
    const [x, y] = p.pts[dir > 0 ? p.pts.length - 1 : 0];
    return { x: x + dir * (p.move?.dx ?? 0), y: y + (p.move?.dy ?? 0) };
  };
  const widthOf = (art: Art, w: number) => NATURAL[art] ?? Math.round(w);

  /** The next piece, `dy` up, its near edge `share` of a jump away. */
  const hop = (art: Art, w: number, dy: number, share: number, more: Partial<Piece> = {}) => {
    const from = exit(pieces[last]), wide = widthOf(art, w);
    const gap = (more.needsDouble ? doubleReach(dy) : singleReach(dy)) * share + (more.move?.dx ?? 0);
    const x = dir > 0 ? from.x + gap : from.x - gap - wide;
    return add(flat(x, from.y + dy + (more.move?.dy ?? 0), wide, art, more));
  };

  // ── The street ────────────────────────────────────────────────────────────
  // Flat ground to find the controls on. It carries on under the whole map: a fall
  // costs the height, and the arrow on screen points back to the first step.
  const TRAIL = 1500;
  add(flat(-TRAIL, 0, TRAIL, "street", { checkpoint: true }), null);
  pieces.push(flat(-820, 58, 58, "crate", { tutorial: true }), flat(-762, 58, 58, "crate", { tutorial: true }), flat(-762, 116, 58, "crate", { tutorial: true, h: 58 }));
  hints.push(
    { x: -1230, y: 150, en: "HOLD AN ARROW TO WALK", ar: "امسك السهم عشان تمشي" },
    { x: -905, y: 190, en: "TAP JUMP, THEN AGAIN IN THE AIR", ar: "اضغط نط، ومرة ثانية بالهوا" },
    { x: -480, y: 150, en: "ANSWER TO FILL YOUR ENERGY", ar: "جاوب عشان تشحن طاقتك" },
    { x: -120, y: 190, en: "NOW GO UP", ar: "والحين لفوق" },
  );
  const streetPieces = pieces.length;

  // ── Set pieces ────────────────────────────────────────────────────────────
  const build: Record<Kind, (t: number) => void> = {
    /** Mixed ledges, never the same size or step twice. */
    hop: t => { for (let i = count(3, 5); i--;) hop(pick(rnd() < 0.3 ? SMALL[zone] : LEDGES[zone]), between(150 - 50 * t, 210 - 70 * t), between(45, 112), between(0.42, 0.6 + 0.16 * t)); },
    /** Tops of things barely wider than you. */
    posts: t => { for (let i = count(4, 6); i--;) hop(pick(SMALL[zone]), 0, between(20, 96), between(0.36, 0.5 + 0.14 * t)); },
    /** Tilted planks curving up: walk up one, hop to the next, each steeper. */
    tilt: () => {
      const n = count(3, 5), len = between(120, 170), art: Art = zone === "roofs" ? "plank" : zone === "towers" ? "steel" : "panel";
      for (let i = 0; i < n; i++) {
        const a = (8 + (i * 30) / (n - 1)) * Math.PI / 180, w = Math.cos(a) * len, up = Math.sin(a) * len, from = exit(pieces[last]);
        const x = dir > 0 ? from.x + between(60, 105) : from.x - between(60, 105) - w, y = from.y + between(20, 52);
        const pts: [number, number][] = dir > 0 ? [[x, y], [x + w, y + up]] : [[x, y + up], [x + w, y]];
        add({ x, y: y + up, w, h: THICK[art]!, pts, art, zone, stage });
      }
    },
    /** Washing lines (cables higher up) that sag under you. */
    lines: () => {
      for (let i = count(1, 2); i--;) {
        const from = exit(pieces[last]), w = between(300, 430), sag = between(34, 60), y = from.y + between(40, 84);
        const x = dir > 0 ? from.x + between(70, 130) : from.x - between(70, 130) - w;
        const pts = Array.from({ length: 11 }, (_, k): [number, number] => [x + (w * k) / 10, y - sag * (1 - (k / 5 - 1) ** 2)]);
        add({ x, y, w, h: THICK.line!, pts, art: "line", zone, stage });
      }
    },
    /** They drop out from under you, so keep running. */
    crumble: t => { for (let i = count(4, 6); i--;) hop(zone === "space" ? "panel" : "plank", between(84, 112), between(8, 58), between(0.28, 0.42 + 0.1 * t), { crumble: true }); },
    /** Hanging beams swinging sideways: wait for it, then go. */
    beams: () => { for (let i = count(2, 3); i--;) hop(zone === "space" ? "station" : "steel", between(110, 140), between(40, 84), between(0.22, 0.38), { move: { dx: between(60, 100), dy: 0, ms: between(3000, 4200), phase: rnd() } }); },
    /** Down before up. */
    dip: t => {
      for (let i = count(2, 3); i--;) hop(pick(LEDGES[zone]), between(100, 150), -between(50, 95), between(0.4, 0.6));
      for (let i = count(2, 3); i--;) hop(pick(LEDGES[zone]), between(100, 150), between(80, 116), between(0.4, 0.56 + 0.14 * t));
    },
    /** Too far or too high for one jump. */
    leap: () => {
      for (let i = count(2, 3); i--;) {
        if (rnd() < 0.5) hop(pick(LEDGES[zone]), 150, between(200, 232), between(0.2, 0.34), { needsDouble: true });
        else hop(pick(LEDGES[zone]), 150, between(30, 80), between(0.78, 0.84), { needsDouble: true });
      }
    },
    /** Two walls and nothing to stand on. */
    shaft: () => {
      const inside = 150, thick = 66, tall = between(330, 480), base = hop(RESTS[zone], inside + thick * 2 + 60, between(50, 90), 0.45);
      const near = dir > 0 ? base.x + 30 : base.x + base.w - 30 - thick, far = near + dir * (inside + thick), top = base.y + 104 + tall;
      add(flat(near, top + 250, thick, "wall", { solid: true, h: tall + 250 }), null);
      add(flat(far, top, thick, "wall", { solid: true, h: tall }), "wall");
    },
    /** Awnings that throw you at the ledge above. */
    spring: () => {
      for (let i = count(1, 2); i--;) {
        const up = between(300, 420), art: Art = zone === "space" ? "puff" : "awning";
        const pad = hop(art, 112, between(10, 60), between(0.3, 0.45), { spring: Math.round(Math.sqrt(2 * G * (up + 70))) });
        const w = between(120, 170), x = dir > 0 ? pad.x + pad.w + between(30, 90) : pad.x - between(30, 90) - w;
        add(flat(x, pad.y + up, w, pick(LEDGES[zone].slice(0, 2)), {}), "spring");
      }
    },
    /** A fan blowing straight up. */
    wind: () => {
      const fan = hop("fan", 130, between(20, 70), 0.4), tall = between(400, 560);
      winds.push({ x: fan.x, y: fan.y, w: fan.w, h: tall });
      const w = between(130, 180), x = dir > 0 ? fan.x + fan.w + 26 : fan.x - 26 - w;
      add(flat(x, fan.y + tall - 90, w, pick(LEDGES[zone].slice(0, 2))), "wind", winds.length - 1);
    },
    /** Lifts: ride up, step off at the top. */
    lift: () => {
      for (let i = count(1, 2); i--;) {
        hop(zone === "space" ? "balloon" : "scaffold", 118, between(20, 50), 0.34, { move: { dx: 0, dy: between(110, 160), ms: between(3600, 4800), phase: rnd() } });
        hop(pick(LEDGES[zone].slice(0, 2)), 140, between(20, 70), 0.34);
        route[route.length - 1].how = "ride";
      }
    },
    /** Straight up the front of a building, side to side. */
    zigzag: () => {
      const n = count(4, 6), art = LEDGES[zone][1], keep = dir;
      for (let i = 0; i < n; i++) { hop(art, 112, between(84, 112), 0.2); dir = -dir as 1 | -1; }
      dir = keep;
    },
  };

  /** Does what was just built get in the way of what was already there? */
  const crowded = (from: number, windFrom: number) => {
    let bad = 0;
    const span = (p: Piece) => ({ l: p.x - (p.move?.dx ?? 0), r: p.x + p.w + (p.move?.dx ?? 0), top: p.y + (p.move?.dy ?? 0), low: Math.min(...p.pts.map(q => q[1])) - (p.move?.dy ?? 0) - (p.solid ? p.h : 0) });
    for (let i = from; i < pieces.length; i++) {
      const a = span(pieces[i]);
      if (a.low < 60 && i > streetPieces + 1) bad++;
      for (let j = 1; j < i; j++) {
        if (j >= from - 1 && !(pieces[i].solid || pieces[j].solid) && Math.abs(i - j) < 2) continue;
        if (j >= from && pieces[i].solid && i - j < 3) continue;
        const b = span(pieces[j]), room = pieces[i].solid || pieces[j].solid ? 90 : 34;
        // nothing that throws or moves right over a jump: you'd land on it by accident
        const lively = pieces[i].art === "fan" || pieces[j].art === "fan" || pieces[i].spring || pieces[i].move || pieces[j].spring || pieces[j].move, over = !lively ? 112 : 210;
        if (a.l < b.r + room && b.l < a.r + room && a.low < b.top + (j < from ? over : 112) && b.low < a.top + (j < from ? over : 112)) bad++;
      }
      for (let k = 0; k < winds.length; k++) {
        const w = winds[k]; if (k >= windFrom && i >= from) { if (pieces[i].art === "fan") continue; }
        if (a.l < w.x + w.w + 20 && w.x < a.r + 20 && a.low < w.y + w.h + 60 && a.top > w.y + (pieces[i].solid ? -340 : 20)) bad++; // (a jump off the top of a wall mustn't end up in the wind)
      }
    }
    for (let k = windFrom; k < winds.length; k++) for (let j = 1; j < from; j++) {
      const w = winds[k], b = span(pieces[j]);
      if (b.l < w.x + w.w + 40 && w.x < b.r + 40 && b.low < w.y + w.h + 60 && b.top > w.y - (pieces[j].solid ? 340 : 40)) bad++;
    }
    return bad;
  };

  /** Shuffled, and every kind comes up before any comes back. */
  let bag: Kind[] = [];
  const seen = new Set<Kind>();
  const height = () => exit(pieces[last]).y;

  while (height() < target - 140) {
    stage++;
    const t = Math.min(1, height() / target);
    if (zone === "towers" && t >= 0.67) { zone = "space"; }
    else if (zone === "roofs" && height() >= towersY) zone = "towers";
    const x = exit(pieces[last]).x;
    // Near the edge of the map the climb turns around, on something that goes up.
    const turn = x > REACH_X ? -1 : x < -REACH_X ? 1 : rnd() < 0.16 && stage > 3 ? -dir : dir;

    if (bag.filter(k => (FROM[k] ?? 0) <= t).length < 3) {
      const more = KINDS.filter(k => !bag.includes(k));
      for (let i = more.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [more[i], more[j]] = [more[j], more[i]]; }
      bag = [...bag, ...more];
    }
    const open = bag.filter(k => (FROM[k] ?? 0) <= t);
    const up = open.filter(k => UPWARD.includes(k));
    const order = turn !== dir && up.length ? [...up, ...open.filter(k => !up.includes(k))] : open;

    const mark = { p: pieces.length, w: winds.length, r: route.length, h: hints.length, last, dir };
    const reset = () => { pieces.length = mark.p; winds.length = mark.w; route.length = mark.r; hints.length = mark.h; last = mark.last; dir = mark.dir; };
    let best: { bad: number; pieces: Piece[]; winds: Wind[]; route: Link[]; last: number; dir: 1 | -1; kind: Kind } | null = null;
    for (let go = 0; go < 60 && best?.bad !== 0; go++) {
      reset();
      const kind = stage === 1 ? "hop" : order[Math.floor(go / 4) % order.length];
      // A wide rest first: room to stand and read what's coming.
      if (go % 8 === 7) dir = -dir as 1 | -1;
      hop(RESTS[zone], between(230, 330), between(56, 100), stage === 1 ? 0.3 : 0.42, { checkpoint: true });
      build[kind](t);
      // (a shaft is left over its far wall; the near one is too tall to go back over)
      if (turn !== mark.dir && go % 8 !== 7 && kind !== "shaft") dir = turn as 1 | -1;
      const bad = crowded(mark.p, mark.w) + (Math.abs(exit(pieces[last]).x) > REACH_X + 900 ? 3 : 0) + (exit(pieces[last]).y > target + 260 ? 5 : 0) + (Math.abs(exit(pieces[last]).x) > REACH_X && turn !== mark.dir && dir === mark.dir ? 1 : 0);
      if (!best || bad < best.bad) best = { bad, pieces: pieces.slice(mark.p), winds: winds.slice(mark.w), route: route.slice(mark.r), last, dir, kind };
    }
    reset();
    pieces.push(...best!.pieces); winds.push(...best!.winds); route.push(...best!.route); last = best!.last; dir = best!.dir;
    bag.splice(bag.indexOf(best!.kind), 1);
    const rest = best!.pieces[0], tip = HINTS[best!.kind];
    if (tip && (!seen.has(best!.kind) || best!.kind === "leap")) hints.push({ x: rest.x + rest.w / 2, y: rest.y + 150, en: tip[0], ar: tip[1] });
    seen.add(best!.kind);
    if (zone === "space" && spaceY === Infinity) spaceY = rest.y - 90;
  }

  // The moon, wide enough that the last jump isn't the one that throws you off it.
  {
    stage++;
    const from = exit(pieces[last]), w = 460, y = Math.max(target, from.y + 40) + 40, gap = 90;
    // a step up to it when the course stopped short
    if (y - from.y > 150) hop("cloud", 150, Math.min(120, y - from.y - 80), 0.3);
    const end = exit(pieces[last]), x = dir > 0 ? end.x + gap : end.x - gap - w;
    const pts = Array.from({ length: 13 }, (_, k): [number, number] => [x + (w * k) / 12, y - 46 * (k / 6 - 1) ** 2]);
    add({ x, y, w, h: 260, pts, art: "moon", zone: "space", stage, checkpoint: true, summit: true });
  }

  const summitY = pieces[last].y;
  return {
    minutes, seed, pieces, winds, hints, route, groundY: 0, summitY, startX: -60, towersY, spaceY,
    minX: Math.min(...pieces.map(p => p.x)), maxX: Math.max(...pieces.map(p => p.x + p.w)),
  };
};

export const groundSpawn = (c: Climb) => ({ x: c.pieces[0].x + 170, y: c.groundY + 4 });

// ── Moving through it ───────────────────────────────────────────────────────

/** Where a moving piece is, off its written-down spot, at a moment. */
export const offsetAt = (p: Piece, ms: number) => {
  if (!p.move) return { x: 0, y: 0 };
  const s = Math.sin((ms / p.move.ms + p.move.phase) * Math.PI * 2);
  return { x: p.move.dx * s, y: p.move.dy * s };
};
/** The height of a piece's surface under `x`. */
export const surfaceAt = (p: Piece, x: number, off = { x: 0, y: 0 }) => {
  const at = Math.max(p.pts[0][0], Math.min(p.pts[p.pts.length - 1][0], x - off.x));
  for (let i = 1; i < p.pts.length; i++) {
    const [x1, y1] = p.pts[i - 1], [x2, y2] = p.pts[i];
    if (at <= x2) return y1 + ((y2 - y1) * (at - x1)) / (x2 - x1 || 1) + off.y;
  }
  return p.pts[p.pts.length - 1][1] + off.y;
};

export type Mover = {
  x: number; y: number; vx: number; vy: number;
  grounded: boolean; usedDouble: boolean; face: 1 | -1;
  /** The piece underfoot, or null. */
  on: number | null;
  /** The wall being touched (1 = on the right), and when. */
  wall: 0 | 1 | -1; wallAt: number;
  /** Flying off a wall jump: steering waits until this. */
  kickUntil: number;
  groundAt: number; jumpHeld: boolean; jumpAsk: number;
  /** Pieces that are falling away: when they were stepped on. */
  broken: Map<number, number>;
};
export const newMover = (x: number, y: number): Mover => ({
  x, y, vx: 0, vy: 0, grounded: false, usedDouble: false, face: 1, on: null,
  wall: 0, wallAt: -1e9, kickUntil: -1e9, groundAt: -1e9, jumpHeld: false, jumpAsk: -1e9, broken: new Map(),
});
export type Input = { left: boolean; right: boolean; jump: boolean };
export type Moved = { jumped: "jump" | "double" | "wall" | null; landed: boolean; sprung: boolean };

/** Gone right now? Pieces drop CRUMBLE_MS after the first step and come back later. */
export const isGone = (m: Mover, i: number, ms: number) => {
  const at = m.broken.get(i);
  if (at === undefined) return false;
  if (ms - at > CRUMBLE_MS + CRUMBLE_BACK_MS) { m.broken.delete(i); return false; }
  return ms - at > CRUMBLE_MS;
};

/** One physics step. Pure rules: energy is the caller's, who says whether a jump can be paid for. */
export const move = (
  m: Mover, input: Input, c: Climb, ms: number, dt: number,
  can: { jump: boolean; double: boolean },
): Moved => {
  const out: Moved = { jumped: null, landed: false, sprung: false };
  const W = WORLD.playerW, H = WORLD.playerH, was = m.grounded;

  if (ms >= m.kickUntil) {
    if (input.left !== input.right) { m.face = input.right ? 1 : -1; m.vx += m.face * WORLD.moveAccel * dt; }
    else { const d = WORLD.moveDecel * dt; m.vx = m.vx > 0 ? Math.max(0, m.vx - d) : Math.min(0, m.vx + d); }
  }
  m.vx = Math.max(-WORLD.maxRunSpeed, Math.min(WORLD.maxRunSpeed, m.vx));

  // A tap a moment before landing, or just after stepping off an edge, still counts.
  if (input.jump && !m.jumpHeld) m.jumpAsk = ms;
  m.jumpHeld = input.jump;
  if (ms - m.jumpAsk < 110) {
    if (can.jump && (m.grounded || ms - m.groundAt < 80)) { m.vy = WORLD.jumpVelocity; m.usedDouble = false; out.jumped = "jump"; }
    else if (can.jump && m.wall && ms - m.wallAt < 120) {
      m.vy = WORLD.wallJump; m.vx = -m.wall * WORLD.wallKick; m.face = -m.wall as 1 | -1; m.kickUntil = ms + 300; m.usedDouble = false; out.jumped = "wall";
    } else if (can.double && !m.grounded && !m.usedDouble && ms === m.jumpAsk) { m.vy = WORLD.doubleJumpVelocity; m.usedDouble = true; m.kickUntil = -1e9; out.jumped = "double"; }
    if (out.jumped) { m.jumpAsk = -1e9; m.groundAt = -1e9; m.wall = 0; m.grounded = false; m.on = null; }
  }

  m.vy = Math.max(WORLD.maxFallSpeed, m.vy + WORLD.gravity * dt);
  const mid = m.x + W / 2;
  for (const w of c.winds) if (mid > w.x && mid < w.x + w.w && m.y >= w.y - 4 && m.y < w.y + w.h) m.vy = Math.min(WORLD.windRise, m.vy + 6200 * dt);
  if (m.wall && ms - m.wallAt < 40 && m.vy < WORLD.wallSlide && (m.wall > 0 ? input.right : input.left || (!input.right && ms < m.kickUntil + 400))) m.vy = WORLD.wallSlide;

  const px = m.x, py = m.y;
  m.x += m.vx * dt; m.y += m.vy * dt;
  const before = m.on;
  m.grounded = false; m.on = null;

  // Standing on something: stay with it, down a slope or along with a lift.
  if (before !== null && !out.jumped && m.vy <= 0 && !isGone(m, before, ms)) {
    const p = c.pieces[before], a = offsetAt(p, ms - dt * 1000), b = offsetAt(p, ms);
    m.x += b.x - a.x;
    if (m.x + W > p.x + b.x && m.x < p.x + p.w + b.x) { m.y = surfaceAt(p, m.x + W / 2, b); m.vy = 0; m.grounded = true; m.on = before; }
  }

  for (let i = 0; i < c.pieces.length; i++) {
    const p = c.pieces[i], reach = p.move ? 170 : 0;
    if (m.x + W < p.x - reach || m.x > p.x + p.w + reach || i === before || isGone(m, i, ms)) continue;
    const b = offsetAt(p, ms);
    if (m.x + W <= p.x + b.x || m.x >= p.x + p.w + b.x) continue;
    const top = surfaceAt(p, m.x + W / 2, b);
    if (!m.grounded && m.vy <= 0 && m.y <= top && py >= surfaceAt(p, px + W / 2, offsetAt(p, ms - dt * 1000)) - 1) {
      m.y = top; m.vy = 0; m.grounded = true; m.on = i;
    } else if (p.solid && m.y < p.y - 2 && m.y + H > p.y - p.h) {
      if (py + H <= p.y - p.h + 1) { m.y = p.y - p.h - H; m.vy = Math.min(0, m.vy); continue; }
      const right = px + W / 2 < p.x + p.w / 2;
      m.x = right ? p.x - W : p.x + p.w; m.vx = 0; m.kickUntil = -1e9;
      if (!m.grounded) { m.wall = right ? 1 : -1; m.wallAt = ms; }
    }
  }
  // The street runs under everything.
  if (m.y <= c.groundY) { m.y = c.groundY; m.vy = Math.max(0, m.vy); m.grounded = true; }

  if (m.on !== null) {
    const p = c.pieces[m.on];
    if (p.crumble && !m.broken.has(m.on)) m.broken.set(m.on, ms);
    if (p.spring) { m.vy = p.spring; m.grounded = false; m.on = null; m.usedDouble = false; out.sprung = true; }
  }
  if (m.grounded) { m.groundAt = ms; m.usedDouble = false; m.wall = 0; m.kickUntil = -1e9; }
  out.landed = m.grounded && !was;
  return out;
};
