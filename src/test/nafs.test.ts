import { describe, expect, it } from "vitest";
import { classSummary, placeStudent, type NafsLevel } from "@/lib/nafs";

const ans = (level: NafsLevel, right: number, wrong: number) => [
  ...Array.from({ length: right }, () => ({ level, correct: true })),
  ...Array.from({ length: wrong }, () => ({ level, correct: false })),
];

describe("placeStudent", () => {
  it("climbs while each level is at least 70% right", () => {
    expect(placeStudent([...ans("very_low", 9, 1), ...ans("low", 8, 2), ...ans("mid", 5, 5), ...ans("high", 10, 0)])).toBe("low");
  });
  it("a high score on a level doesn't count if a lower level failed", () => {
    expect(placeStudent([...ans("very_low", 3, 7), ...ans("high", 10, 0)])).toBe("below");
  });
  it("reaches the top when every level passes", () => {
    expect(placeStudent([...ans("very_low", 7, 3), ...ans("low", 7, 3), ...ans("mid", 7, 3), ...ans("high", 7, 3)])).toBe("high");
  });
  it("a level never asked stops the climb", () => {
    expect(placeStudent([...ans("very_low", 10, 0), ...ans("mid", 10, 0)])).toBe("very_low");
  });
});

describe("classSummary", () => {
  it("counts students per level, accuracy per level, and the median student's level", () => {
    const s = classSummary([
      [...ans("very_low", 10, 0), ...ans("low", 10, 0)],
      [...ans("very_low", 10, 0), ...ans("low", 2, 8)],
      ans("very_low", 1, 9),
      [],
    ]);
    expect(s.counts).toEqual({ below: 1, very_low: 1, low: 1, mid: 0, high: 0 });
    expect(s.placed).toBe(3);
    expect(s.accuracy.very_low).toBeCloseTo(21 / 30);
    expect(s.accuracy.mid).toBeNull();
    expect(s.median).toBe("very_low");
  });
});
