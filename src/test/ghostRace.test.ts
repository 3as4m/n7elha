import { describe, expect, it } from "vitest";
import { clock, gap, inventRun, lineUp, marksAt, MIN_GHOSTS, DIG_MAX, PASS, placeAmong, sandFor, THINK_MAX, validRun, type Driver } from "@/lib/ghostRace";
import { afterMiss, seeded } from "@/lib/guessWho";

/** Plays a whole quiz: `think` ms per question, right `skill` of the time, always right on one that came back. */
const play = (n: number, think: number, skill: number, rnd: () => number) => {
  let queue = Array.from({ length: n }, (_, i) => `${i}`), t = 0, misses = 0;
  const tries: Record<string, number> = {}, run: number[] = [];
  while (queue.length) {
    const id = queue[0];
    t += Math.min(THINK_MAX, think);
    if (tries[id] || rnd() < skill) { run.push(t); queue = queue.slice(1); t += PASS; }
    else { tries[id] = 1; t += PASS + sandFor(misses++) - DIG_MAX; queue = afterMiss(queue, 1); }
  }
  return run;
};
const ghost = (run: number[]): Driver => ({ id: "g", name: "g", full: "g", color: 0, face: 0, run, kind: "mate" });

describe("Ghost Race", () => {
  it("counts marks", () => {
    expect([0, 999, 1000, 2500, 9000].map(t => marksAt([1000, 2000, 3000], t))).toEqual([0, 0, 1, 2, 3]);
  });
  it("accepts only a full, ordered run", () => {
    expect(validRun([1, 2, 3], 3)).toBe(true);
    for (const bad of [null, [], [1, 2], [3, 2, 1], [1, "2", 3], "123", [-1, 2, 3]]) expect(validRun(bad, 3)).toBe(false);
  });
  it("starts you last, and puts whoever reached a mark first ahead", () => {
    const a = [5000, 9000], b = [4000, 12000];
    expect(placeAmong([], [ghost(a), ghost(b)], 0)).toBe(3);
    expect(gap([5000], [4000], 6000)).toBeGreaterThan(0);
    expect(gap([4000], [5000], 6000)).toBeLessThan(0);
    expect(gap([4000], [5000], 4500)).toBeLessThan(-0.9);
  });
  it("agrees with the finishing times at the end", () => {
    const rnd = seeded("finish");
    for (let i = 0; i < 300; i++) {
      const me = play(10, 5000, 0.8, rnd), them = Array.from({ length: 6 }, () => ghost(inventRun(10, 0.8, 5000, rnd)));
      const end = me[9];
      expect(placeAmong(me, them, end)).toBe(1 + them.filter(g => g.run[9] < end).length);
    }
  });
  it("invents full runs", () => {
    const rnd = seeded("bots");
    for (const n of [1, 3, 10, 40]) for (let i = 0; i < 50; i++) expect(validRun(inventRun(n, 0.6, 5000, rnd), n)).toBe(true);
  });
  it("never rewards tapping anything: the slowest careful reader beats a guesser", () => {
    const rnd = seeded("guess");
    const avg = (think: number, skill: number) => Array.from({ length: 400 }, () => play(10, think, skill, rnd)[9]).reduce((a, b) => a + b, 0) / 400;
    const guess = avg(600, 0.25);
    expect(avg(60_000, 1)).toBeLessThan(guess);
    expect(avg(60_000, 0.9)).toBeLessThan(guess);
    expect(avg(5000, 0.7)).toBeLessThan(guess);
  });
  it("fills the road, classmates first, and adds your own ghost on a rematch", () => {
    const mates = [{ id: "1", name: "سارة القحطاني", race_run: [1, 2, 3] }, { id: "2", name: "تركي", race_run: null }, { id: "3", name: "فهد", race_run: [1, 2] }];
    const first = lineUp({ seed: "x", mates, marks: 3, ar: true });
    expect(first).toHaveLength(MIN_GHOSTS);
    expect(first.filter(d => d.kind === "mate").map(d => d.name)).toEqual(["سارة"]);
    expect(lineUp({ seed: "x", mates, marks: 3, ar: true, self: [4, 5, 6] }).at(-1)?.kind).toBe("self");
    const full = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, name: `n${i}`, race_run: [1, 2, 3] }));
    expect(lineUp({ seed: "x", mates: full, marks: 3, ar: true }).every(d => d.kind === "mate")).toBe(true);
  });
  it("writes times", () => { expect([0, 59_400, 60_000, 125_000].map(clock)).toEqual(["0:00", "0:59", "1:00", "2:05"]); });
});
