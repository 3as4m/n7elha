// ── Question figures ────────────────────────────────────────────────────────
// A figure is not an image: it's a small JSON description saved with the
// question ("graph of x^2 - 1 from -3 to 3", "a clock at 4:30"), drawn by
// <QuestionFigure>. Whoever writes the question writes the description: the
// quiz generator's model, the library batch, or a teacher describing it in
// words. The model never plots points or draws pixels, so it can't draw a
// wrong curve; the app computes and draws everything itself.
//
// Anything that fails this schema is dropped and the question shows without a
// figure, so a bad description can never break a game.

import { z } from "zod";

const n = z.number().finite();
const label = z.string().trim().max(40);

export const FigureSchema = z.discriminatedUnion("type", [
  // y = f(x), up to three curves, mathjs syntax ("x^2 - 1", "2*sin(x)", "sqrt(x)")
  z.object({
    type: z.literal("function"),
    functions: z.array(z.object({ expr: z.string().trim().min(1).max(80), label: label.optional() })).min(1).max(3),
    xMin: n, xMax: n,
    yMin: n.optional(), yMax: n.optional(),
    points: z.array(z.object({ x: n, y: n, label: label.optional() })).max(6).optional(),
    xLabel: label.optional(), yLabel: label.optional(),
  }),
  // bar or line chart over named categories
  z.object({
    type: z.literal("chart"),
    kind: z.enum(["bar", "line"]),
    categories: z.array(label).min(2).max(12),
    series: z.array(z.object({ label: label.optional(), values: z.array(n).min(2).max(12) })).min(1).max(3),
    xLabel: label.optional(), yLabel: label.optional(),
  }),
  // a number line, with marked values and hops (for adding on a line)
  z.object({
    type: z.literal("numberline"),
    min: n, max: n, step: n.positive(),
    marks: z.array(z.object({ value: n, label: label.optional() })).max(6).optional(),
    jumps: z.array(z.object({ from: n, to: n })).max(6).optional(),
  }),
  // an analog clock
  z.object({ type: z.literal("clock"), hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59) }),
  // shaded parts of one or more wholes
  z.object({
    type: z.literal("fraction"),
    numerator: z.number().int().min(0).max(36),
    denominator: z.number().int().min(1).max(12),
    shape: z.enum(["bar", "circle"]),
  }),
  // rows x columns of dots (multiplication, counting)
  z.object({ type: z.literal("array"), rows: z.number().int().min(1).max(10), cols: z.number().int().min(1).max(12) }),
  // a plane shape with its sides labeled (drawn in fixed proportions, labels carry the numbers)
  z.object({
    type: z.literal("shape"),
    shape: z.enum(["square", "rectangle", "triangle", "right_triangle", "circle", "parallelogram", "trapezoid"]),
    labels: z.object({
      side: label, width: label, height: label, base: label, top: label,
      a: label, b: label, c: label, radius: label, diameter: label,
    }).partial().optional(),
    angles: z.array(label).max(4).optional(),
  }),
  // a simple circuit: parts in one loop, or side by side across the battery
  z.object({
    type: z.literal("circuit"),
    layout: z.enum(["series", "parallel"]),
    parts: z.array(z.object({
      kind: z.enum(["battery", "bulb", "resistor", "switch_open", "switch_closed"]),
      label: label.optional(),
    })).min(1).max(4),
  }),
  // a molecule from its SMILES string ("O" water, "O=C=O" carbon dioxide, "CCO" ethanol)
  z.object({ type: z.literal("molecule"), smiles: z.string().trim().min(1).max(120), name: label.optional() }),
  // a small data table
  z.object({
    type: z.literal("table"),
    headers: z.array(label).min(1).max(5),
    rows: z.array(z.array(z.union([label, n]))).min(1).max(8),
  }),
]);

export type Figure = z.infer<typeof FigureSchema>;
/** One kind of figure. (Extract<> can't narrow here: without strict mode zod infers `type` as string.) */
export type FigureOf<T extends Figure["type"]> = Figure & { type: T } & Fields[T];
type Fields = {
  function: { functions: { expr: string; label?: string }[]; xMin: number; xMax: number; yMin?: number; yMax?: number;
    points?: { x: number; y: number; label?: string }[]; xLabel?: string; yLabel?: string };
  chart: { kind: "bar" | "line"; categories: string[]; series: { label?: string; values: number[] }[]; xLabel?: string; yLabel?: string };
  numberline: { min: number; max: number; step: number; marks?: { value: number; label?: string }[]; jumps?: { from: number; to: number }[] };
  clock: { hour: number; minute: number };
  fraction: { numerator: number; denominator: number; shape: "bar" | "circle" };
  array: { rows: number; cols: number };
  shape: { shape: "square" | "rectangle" | "triangle" | "right_triangle" | "circle" | "parallelogram" | "trapezoid";
    labels?: Partial<Record<"side" | "width" | "height" | "base" | "top" | "a" | "b" | "c" | "radius" | "diameter", string>>; angles?: string[] };
  circuit: { layout: "series" | "parallel"; parts: { kind: "battery" | "bulb" | "resistor" | "switch_open" | "switch_closed"; label?: string }[] };
  molecule: { smiles: string; name?: string };
  table: { headers: string[]; rows: (string | number)[][] };
};

/** The figure if it's valid, else null (the question then shows without one). */
export const parseFigure = (raw: unknown): Figure | null => {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  if (!raw || typeof raw !== "object") return null;
  // forgive the commonest slip: a formula given as a bare string instead of {expr}
  const fx = raw as { type?: string; functions?: unknown[] };
  if (fx.type === "function" && Array.isArray(fx.functions))
    raw = { ...fx, functions: fx.functions.map(e => (typeof e === "string" ? { expr: e } : e)) };
  const r = FigureSchema.safeParse(raw);
  if (!r.success) return null;
  const f = r.data as any;
  // checks zod can't express
  if (f.type === "function" && !(f.xMax > f.xMin)) return null;
  if (f.type === "function" && f.yMin !== undefined && f.yMax !== undefined && !(f.yMax > f.yMin)) return null;
  if (f.type === "numberline" && (!(f.max > f.min) || (f.max - f.min) / f.step > 30)) return null;
  if (f.type === "chart" && f.series.some(s => s.values.length !== f.categories.length)) return null;
  if (f.type === "fraction" && Math.ceil(f.numerator / f.denominator) > 3) return null;
  if (f.type === "table" && f.rows.some(r => r.length !== f.headers.length)) return null;
  return f;
};

// What the model is told lives in supabase/functions/_shared/figurePrompt.ts (the edge functions use it); keep it in sync with FigureSchema.

// ── safety net ──────────────────────────────────────────────────────────────
// Even told not to, a model sometimes draws the answer into the figure (labels
// the vertex it asks for, hops the number line onto the sum, names the
// molecule). Before a figure is saved we strip anything on it that matches the
// correct option and isn't already given in the question text.
const norm = (t: string) => t.replace(/[\u064B-\u0652\u0640]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const numsIn = (t: string) => (t.replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

/** A figure with anything that gives the answer away removed (null if nothing useful is left). */
export const cleanFigure = (raw: unknown, q: { text: string; options: string[]; correct_index: number }): Figure | null => {
  const f = parseFigure(raw) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!f) return null;
  const answer = q.options[q.correct_index] ?? "";
  const ans = norm(answer);
  const ansNums = numsIn(answer);
  const given = new Set(numsIn(q.text));
  const leaks = (label?: string) => !!label && !!ans && (norm(label) === ans || (norm(label).length > 2 && ans.includes(norm(label))) || ans.includes(norm(label)) && norm(label).length > 3);
  // a number that is the answer and isn't stated in the question
  const isAnswerNum = (v: number) => ansNums.length === 1 && ansNums[0] === v && !given.has(v);

  switch (f.type) {
    case "function": {
      // drop points that sit on the answer's coordinates or are labeled with it
      // and points named as the special point (vertex, max, min) or sitting on a lone answer number
      const special = /رأس|راس|عظمى|صغرى|قمة|vertex|max|min/i;
      f.points = (f.points ?? []).filter((p: { x: number; y: number; label?: string }) =>
        !(ansNums.length >= 2 && ansNums.includes(p.x) && ansNums.includes(p.y)) && !leaks(p.label)
        && !(p.label && special.test(norm(p.label))) && !isAnswerNum(p.y) && !isAnswerNum(p.x));
      // a question whose options are formulas: don't plot the right one's label
      f.functions = f.functions.map((fn: { expr: string; label?: string }) => (leaks(fn.label) ? { expr: fn.expr } : fn));
      break;
    }
    case "numberline":
      f.jumps = (f.jumps ?? []).filter((j: { to: number }) => !isAnswerNum(j.to));
      f.marks = (f.marks ?? []).filter((m: { value: number; label?: string }) => !isAnswerNum(m.value) && !leaks(m.label));
      break;
    case "molecule":
      // the name is shown only when the question already says it (else it may be the answer, in any spelling)
      if (f.name && !norm(q.text).includes(norm(f.name))) delete f.name;
      break;
    case "shape":
      for (const k of Object.keys(f.labels ?? {})) if (leaks(f.labels[k])) f.labels[k] = "?";
      f.angles = f.angles?.map((a: string) => (leaks(a) ? "?" : a));
      break;
    case "circuit":
      f.parts = f.parts.map((p: { kind: string; label?: string }) => (leaks(p.label) ? { kind: p.kind } : p));
      break;
  }
  return parseFigure(f);
};
