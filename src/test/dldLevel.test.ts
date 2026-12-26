import { describe, expect, it } from "vitest";
import {
  buildClimb, climbHeightFor, groundSpawn, KINDS, move, newMover, offsetAt, singleReach, surfaceAt, WORLD, type Climb, type Link,
} from "@/lib/dontLookDown";

// Every session gets its own course, so none can be looked over by hand. A bot
// with the real physics has to make every single move of many of them.

const DT = 1 / 120, STEP = 1000 / 120;
const W = WORLD.playerW;

/** Can a player standing on `from` get onto `to`? Tries a spread of starts, take-offs and moments. */
const makes = (c: Climb, link: Link, double: boolean, exact = false): boolean => {
  const A = c.pieces[link.from], B = c.pieces[link.to];
  const wind = link.wind !== undefined ? c.winds[link.wind] : null;
  const moving = !!(A.move || B.move);
  const side = Math.sign(B.x + B.w / 2 - (A.x + A.w / 2)) || 1;
  // `wait`: go straight up first and steer late, which is how you dodge something overhead.
  for (const wait of link.how === "jump" ? [0, 0.12, 0.3, 0.5] : [0]) for (const t0 of moving ? [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4400] : [0])
    for (const back of [0, 14, 60, 130]) for (const later of double ? [0.2, 0.3, 0.42, 0.55, 0.75] : [9]) {
      let ms = t0;
      const off = offsetAt(A, ms), edge = side > 0 ? A.x + A.w + off.x : A.x + off.x;
      const m = newMover(side > 0 ? edge - W * 0.7 - back : edge - W * 0.3 + back, 0);
      m.y = link.how === "spring" ? A.y + 30 : surfaceAt(A, m.x + W / 2, off);
      if (link.how === "wall") m.x = A.x + A.w / 2 - W / 2;
      m.grounded = true;
      let jumpedAt = -1, tap = false, touched = false;
      for (let i = 0; i < 620; i++, ms += STEP) {
        const o = offsetAt(B, ms), goal = B.x + B.w / 2 + o.x, over = m.y > B.y + o.y - 4;
        let aim: number | null = goal, jump = false;
        if (link.how === "wall") { jump = !tap && (m.grounded || (m.wall !== 0 && ms - m.wallAt < 20)); touched ||= m.wall !== 0; if (!over && touched) aim = null; }
        else if (link.how === "wind") { aim = over ? goal : wind!.x + wind!.w / 2; }
        else if (link.how !== "spring") {
          if (jumpedAt < 0) { jump = true; jumpedAt = i * DT; }
          else if (double && !m.usedDouble && i * DT - jumpedAt >= later) jump = !tap;
          else jump = tap && i * DT - jumpedAt < 0.1;
        }
        if (jumpedAt >= 0 && i * DT - jumpedAt < wait) aim = null;
        const d = aim === null ? 0 : aim - (m.x + W / 2) - (m.vx * Math.abs(m.vx)) / (2 * WORLD.moveDecel);
        move(m, { left: d < -9, right: d > 9, jump }, c, ms, DT, { jump: true, double });
        tap = jump;
        // Landing on a later piece is a shortcut, not a failure.
        if (m.on !== null && (m.on === link.to || (!exact && m.on > link.to)) && !c.pieces[m.on].tutorial) return true;
        if ((B.spring && m.vy === B.spring) || (B.art === "fan" && c.winds.some(w => w.x === B.x && m.x + W / 2 > w.x && m.x + W / 2 < w.x + w.w && m.y >= w.y))) return true;
        if (m.grounded && m.on !== link.from && jumpedAt >= 0) break;
      }
    }
  return false;
};

const LENGTHS = [3, 5, 8, 10, 15, 20, 40];
const SEEDS = Array.from({ length: Number(process.env.SEEDS ?? 6) }, (_, i) => `session-${i}`);
const all = LENGTHS.flatMap(m => SEEDS.map(s => buildClimb(m, s)));

describe("Don't Look Down course", () => {
  it("can be climbed, every move of it, and without the double jump where it doesn't ask for it", () => {
    const stuck: string[] = [];
    for (const c of all) for (const l of c.route) {
      const B = c.pieces[l.to];
      if (!makes(c, l, !!B.needsDouble)) stuck.push(`${c.minutes}min ${c.seed} #${l.to} ${l.how} ${c.pieces[l.from].art}->${B.art} dx${Math.round(B.x - c.pieces[l.from].x)} dy${Math.round(B.y - c.pieces[l.from].y)} ${B.zone}`);
    }
    if (process.env.SHOW) console.log(stuck.length, "of", all.reduce((n, c) => n + c.route.length, 0), "\n" + stuck.slice(0, 25).join("\n"));
    expect(stuck).toEqual([]);
  }, 240_000);

  it("really needs the double jump where it says so", () => {
    let asked = 0, dodged = 0; // a trampoline nearby can be a clever way around, now and then
    for (const c of all) for (const l of c.route) if (c.pieces[l.to].needsDouble) {
      asked++; if (makes(c, l, false, true)) dodged++;
      expect(c.pieces[l.to].y).toBeGreaterThan(c.summitY * 0.08);
    }
    expect(asked).toBeGreaterThan(20);
    expect(dodged / asked).toBeLessThan(0.05);
  }, 120_000);

  it("makes the second jump lower than the first", () => {
    const up = (double: boolean) => {
      const c = all[0], m = newMover(-300, 0); let top = 0; m.grounded = true;
      for (let i = 0, ms = 0; i < 240; i++, ms += STEP) { move(m, { left: false, right: false, jump: i === 0 || (double && i === 49) }, c, ms, DT, { jump: true, double: true }); top = Math.max(top, m.y); }
      return top;
    };
    const one = up(false), second = up(true) - one;
    expect(second).toBeGreaterThan(one * 0.35);
    expect(second).toBeLessThan(one * 0.6);
  });

  it("is as tall as the session is long, and never over what the server accepts", () => {
    for (const c of all) {
      expect(c.summitY).toBeGreaterThanOrEqual(climbHeightFor(c.minutes));
      expect(c.summitY + singleReach(0) * 0.6).toBeLessThan(c.minutes * 770 + 500);
    }
  });

  it("is wide, winds, and goes through all three worlds", () => {
    for (const c of all) {
      expect(new Set(c.pieces.map(p => p.zone)).size).toBe(3);
      if (c.minutes >= 5) expect(c.maxX - c.minX).toBeGreaterThan(2600);
      expect(c.maxX - c.minX).toBeLessThan(9000);
    }
  });

  it("mixes different ways up", () => {
    for (const c of all.filter(c => c.minutes >= 8)) {
      const has = [c.winds.length > 0, c.pieces.some(p => p.solid), c.pieces.some(p => p.spring), c.pieces.some(p => p.move), c.pieces.some(p => p.crumble), c.pieces.some(p => p.art === "line"), c.pieces.some(p => p.needsDouble)];
      expect(has.filter(Boolean).length, `${c.minutes} ${c.seed}`).toBeGreaterThanOrEqual(c.minutes >= 15 ? 7 : 5);
    }
    expect(KINDS.length).toBe(13);
  });

  it("is the same for everybody in a session and different in the next one", () => {
    expect(buildClimb(8, "a")).toEqual(buildClimb(8, "a"));
    expect(buildClimb(8, "a").pieces).not.toEqual(buildClimb(8, "b").pieces);
  });

  it("starts on open street with room to try the controls", () => {
    const c = all[0], s = groundSpawn(c);
    expect(s.x).toBeGreaterThan(c.pieces[0].x);
    expect(c.pieces[0].w).toBeGreaterThan(1000);
    expect(c.hints.length).toBeGreaterThan(3);
  });
});
