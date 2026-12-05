// ── Nafs placement ──────────────────────────────────────────────────────────
// A Nafs practice game can mix all four official performance levels of one
// subject (Library: "play all levels"); each question carries its level in
// `questions.nafs_level`. At the end every student is placed on a level from
// their own answers: they reach a level when they got at least PASS of that
// level's questions right AND reached every level below it. A level they never
// saw a question from stops the climb (nothing to show they reached it).
//
// This is our reading of the ETEC level descriptions, not an official Nafs
// score: ETEC publishes what each level can do, not cut scores.

export const NAFS_LEVELS = ["very_low", "low", "mid", "high"] as const;
export type NafsLevel = (typeof NAFS_LEVELS)[number];

/** Share of a level's questions a student must get right to reach it. */
export const PASS = 0.7;

export const nafsLevelName = (l: NafsLevel | "below", ar: boolean) => ({
  below: ar ? "دون المستوى المنخفض جدًا" : "Below very low",
  very_low: ar ? "المستوى المنخفض جدًا" : "Very low",
  low: ar ? "المستوى المنخفض" : "Low",
  mid: ar ? "المستوى المتوسط" : "Medium",
  high: ar ? "المستوى المرتفع" : "High",
}[l]);

export const isNafsLevel = (x: unknown): x is NafsLevel => (NAFS_LEVELS as readonly unknown[]).includes(x);

type Answer = { level: NafsLevel; correct: boolean };
export type LevelScore = { right: number; asked: number };

/** Right/asked per level. */
export const scoreByLevel = (answers: Answer[]) => {
  const s = Object.fromEntries(NAFS_LEVELS.map(l => [l, { right: 0, asked: 0 }])) as Record<NafsLevel, LevelScore>;
  for (const a of answers) { s[a.level].asked++; if (a.correct) s[a.level].right++; }
  return s;
};

/** The highest level reached, climbing from the bottom ("below" if not even the first). */
export const placeStudent = (answers: Answer[]): NafsLevel | "below" => {
  const s = scoreByLevel(answers);
  let reached: NafsLevel | "below" = "below";
  for (const l of NAFS_LEVELS) {
    const { right, asked } = s[l];
    if (!asked || right / asked < PASS) break;
    reached = l;
  }
  return reached;
};

/** The class at a glance: how many students on each level, and accuracy per level. */
export const classSummary = (byStudent: Answer[][]) => {
  const counts: Record<NafsLevel | "below", number> = { below: 0, very_low: 0, low: 0, mid: 0, high: 0 };
  for (const a of byStudent) if (a.length) counts[placeStudent(a)]++;
  const all = scoreByLevel(byStudent.flat());
  const accuracy = Object.fromEntries(NAFS_LEVELS.map(l => [l, all[l].asked ? all[l].right / all[l].asked : null])) as Record<NafsLevel, number | null>;
  const placed = byStudent.filter(a => a.length).length;
  // the class's typical level: the median student's
  const order: (NafsLevel | "below")[] = ["below", ...NAFS_LEVELS];
  const ranks = byStudent.filter(a => a.length).map(a => order.indexOf(placeStudent(a))).sort((x, y) => x - y);
  const median = ranks.length ? order[ranks[Math.floor((ranks.length - 1) / 2)]] : null;
  const flat = byStudent.flat();
  const overall = flat.length ? flat.filter(a => a.correct).length / flat.length : null;
  return { counts, accuracy, placed, median, overall };
};
