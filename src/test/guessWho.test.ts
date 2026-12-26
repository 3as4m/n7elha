import { describe, expect, it } from "vitest";
import { afterMiss, ASKS, disguise, drawCard, getUp, glimpse, RISE, cardNames, CAST, dealRound, fits, FREE, MAX_TRIES, rivalAsk, ruledOut, seeded, shortenRound, takeCard, standing, useful, winPoints, type Mate, type Round } from "@/lib/guessWho";

const klass = (n: number, color?: number): Mate[] => Array.from({ length: n }, (_, i) => ({
  id: `m${i}`, name: `طالب${i} العتيبي`, avatar_color: color ?? i % 7, correct_answers: 6, total_answers: 8,
}));
const deal = (i: number, mates: Mate[]) => dealRound({ seed: `s${i}`, no: 1, mates, ar: true });

/** Plays a round. `p`: how often I answer the quiz right. Returns who won and the questions it took. */
const play = (start: Round, p: number, rnd: () => number, max = 99) => {
  let r = start, dry = 0, hisDry = 0, hush = false;
  const ask = (who: "me" | "him", color: boolean) => {
    const up = who === "me" ? r.up : r.hisUp, target = who === "me" ? r.his : r.mine;
    const a = rivalAsk(r.cast, up, rnd, color)!;
    const out = ruledOut(r.cast, up, a, fits(r.cast[target], a));
    r = { ...r, [who === "me" ? "up" : "hisUp"]: up.map((u, i) => u && !out.includes(i)) };
  };
  for (let turn = 1; turn <= max; turn++) {
    if (rnd() < p) {
      const c = drawCard(r, "me", dry, rnd);
      dry = c === "ask" ? 0 : dry + 1;
      if (c === "ask" || c === "color") ask("me", c === "color");
      if (c === "drop") { const out = glimpse(r.up, r.his, rnd); r = { ...r, up: r.up.map((u, i) => u && !out.includes(i)) }; }
      if (c === "rise") { const add = getUp(r.hisUp, r.his, RISE, rnd); r = { ...r, hisUp: r.hisUp.map((u, i) => u || add.includes(i)) }; }
      if (c === "disguise") r = disguise(r, rnd).round;
      hush = c === "hush";
      if (standing(r.up) === 1) return { won: true, turn, right: r.up[r.his] };
    }
    if (!hush && rnd() < r.rival.skill) {
      const c = drawCard(r, "him", hisDry, rnd);
      hisDry = c === "ask" ? 0 : hisDry + 1;
      if (c === "ask" || c === "color") ask("him", c === "color");
      if (c === "drop") { const out = glimpse(r.hisUp, r.mine, rnd); r = { ...r, hisUp: r.hisUp.map((u, i) => u && !out.includes(i)) }; }
      if (c === "rise") { const add = getUp(r.up, r.mine, RISE, rnd); r = { ...r, up: r.up.map((u, i) => u || add.includes(i)) }; }
      if (standing(r.hisUp) === 1) return { won: false, turn, right: r.hisUp[r.mine] };
    }
    hush = false;
  }
  for (let i = 0; i < FREE && standing(r.up) > 1; i++) ask("me", false);
  return { won: rnd() < 1 / standing(r.up), turn: max, right: true, last: true };
};

describe("Who Is It: dealing", () => {
  it("always seats a full table of people who can be told apart", () => {
    for (const mates of [[], klass(3), klass(40), klass(12, 2)]) for (let i = 0; i < 60; i++) {
      const r = deal(i, mates);
      expect(r.cast).toHaveLength(CAST);
      expect(new Set(r.cast.map(p => p.name)).size).toBe(CAST);
      expect(new Set(r.cast.map(p => ASKS.map(a => fits(p, a)).join())).size).toBe(CAST);
      expect(r.up[r.mine] || r.hisUp[r.his]).toBe(false);
      expect(r.up[r.his] && r.hisUp[r.mine]).toBe(true);
    }
  });
  it("is the same round after a reload, and a different one for someone else", () => {
    expect(deal(1, klass(5))).toEqual(deal(1, klass(5)));
    expect(deal(1, klass(5))).not.toEqual(deal(2, klass(5)));
  });
  it("never gives a classmate a mustache, a shemagh or a flower", () => {
    for (let i = 0; i < 80; i++) for (const p of deal(i, klass(14)).cast.filter(p => p.mate)) {
      expect(p.look.mustache).toBe(false);
      expect(["shemagh", "flower"]).not.toContain(p.look.hat);
    }
  });
  it("meets a new rival each round", () => {
    const faced: string[] = [];
    for (let no = 1; no <= 5; no++) { const r = dealRound({ seed: "x", no, mates: [], faced, ar: true }); expect(faced).not.toContain(r.rival.name); faced.push(r.rival.name); }
  });
  it("tells two students with one first name apart", () => {
    expect(cardNames(["محمد العتيبي", "محمد القحطاني", "سارة"])).toEqual(["محمد", "محمد ق", "سارة"]);
  });
});

describe("Who Is It: playing", () => {
  it("never rules out the right person", () => {
    const rnd = seeded("play");
    for (let i = 0; i < 300; i++) expect(play(deal(i, klass(i % 12)), 0.8, rnd).right).toBe(true);
  });
  it("rewards knowing the lesson, and fits a normal homework", () => {
    const rate = (p: number, q = 99) => {
      const rnd = seeded(`rate${p}`);
      const rs = Array.from({ length: 1500 }, (_, i) => play(q < 99 ? shortenRound(deal(i, []), q) : deal(i, []), p, rnd, q));
      const t = rs.map(r => r.turn).sort((a, b) => a - b);
      return { won: rs.filter(r => r.won).length / 1500, turns: t.reduce((a, b) => a + b, 0) / 1500, p10: t[150], p90: t[1350], last: rs.filter(r => "last" in r).length / 1500 };
    };
    const strong = rate(0.95), fair = rate(0.7), weak = rate(0.35);
    if (process.env.SHOW) console.log(JSON.stringify({ strong, fair, weak, q5: rate(0.9, 5), q8: rate(0.9, 8), q10: rate(0.9, 10) }, null, 1));
    expect(strong.won).toBeGreaterThan(0.75);
    expect(fair.won).toBeGreaterThan(0.45);
    expect(weak.won).toBeLessThan(0.3);
    expect(rate(0.9, 8).won).toBeGreaterThan(0.6);
    expect(strong.turns).toBeGreaterThan(7);
    expect(strong.turns).toBeLessThan(12);
  });
  it("lets you be anyone, never the same person as the rival", () => {
    for (let i = 0; i < CAST; i++) {
      const r = takeCard(deal(3, []), i);
      expect(r.mine).toBe(i);
      expect(r.his).not.toBe(i);
      expect([r.up[r.mine], r.hisUp[r.his], r.up[r.his], r.hisUp[r.mine]]).toEqual([false, false, true, true]);
    }
  });
  it("opens a short round with the right people still standing", () => {
    for (let q = 1; q <= 6; q++) for (let i = 0; i < 40; i++) {
      const r = shortenRound(deal(i, []), q);
      expect(r.up[r.his] && r.hisUp[r.mine]).toBe(true);
      expect(standing(r.up)).toBe(Math.min(CAST - 1, Math.max(3, q * 2)));
    }
  });
  it("knows a wasted question", () => {
    const r = deal(1, []);
    const only = r.cast.map((_, i) => i === 0);
    expect(ASKS.some(a => useful(r.cast, only, a))).toBe(false);
    expect(rivalAsk(r.cast, only)).toBeNull();
  });
  it("brings a missed question back, but not forever", () => {
    expect(afterMiss(["a", "b", "c", "d", "e"], 1)).toEqual(["b", "c", "d", "a", "e"]);
    expect(afterMiss(["a"], 1)).toEqual(["a"]);
    expect(afterMiss(["a", "b"], MAX_TRIES)).toEqual(["b"]);
  });
  it("pays more for a win from ahead", () => {
    expect(winPoints(20)).toBe(400);
    expect(winPoints(0)).toBe(210);
  });
});
