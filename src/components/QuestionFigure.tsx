// Draws a question's figure (see src/lib/figures.ts) as plain SVG. The model
// only gave numbers and labels; every point, tick and shape is computed here.
// Always LTR (axes and number lines read left to right) and always a white
// panel, so it reads the same on the projector and on a phone.

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { parseFigure, type FigureOf } from "@/lib/figures";

const INK = "#14282D";
const MUTED = "rgba(20,40,45,.45)";
const GRID = "rgba(20,40,45,.08)";
const COLORS = ["#0E7C7B", "#E07A5F", "#5E8A1E"];
const SHADE = "#A9CB1E";
const FONT = "'Almarai', system-ui, sans-serif";

// ── helpers ─────────────────────────────────────────────────────────────────
const niceStep = (span: number, target = 6) => {
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const r = raw / mag;
  return (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag;
};
const ticks = (lo: number, hi: number, target = 6) => {
  const s = niceStep(hi - lo, target);
  const out: number[] = [];
  for (let v = Math.ceil(lo / s) * s; v <= hi + s * 1e-9; v += s) out.push(+v.toFixed(10));
  return out;
};
const fmt = (v: number) => (Math.abs(v) >= 1000 || Number.isInteger(v) ? String(Math.round(v)) : String(+v.toFixed(2)));

const Txt = (p: React.SVGProps<SVGTextElement>) => <text fontFamily={FONT} fill={INK} fontSize={13} {...p} />;

// ── function graph ──────────────────────────────────────────────────────────
type MathMod = typeof import("mathjs");
const FunctionGraph = ({ f }: { f: FigureOf<"function"> }) => {
  const [math, setMath] = useState<MathMod | null>(null);
  useEffect(() => { import("mathjs").then(setMath); }, []);
  const W = 440, H = 300, L = 40, R = 14, T = 14, B = 30;

  const plot = useMemo(() => {
    if (!math) return null;
    const N = 400;
    const curves = f.functions.map(fn => {
      let code: { evaluate: (s: object) => unknown };
      try { code = math.compile(fn.expr); } catch { return null; }
      const pts: [number, number][] = [];
      for (let i = 0; i <= N; i++) {
        const x = f.xMin + ((f.xMax - f.xMin) * i) / N;
        let y = NaN;
        try { const v = code.evaluate({ x }); y = typeof v === "number" ? v : NaN; } catch { /* outside the domain */ }
        pts.push([x, y]);
      }
      return pts.some(p => Number.isFinite(p[1])) ? pts : null;
    });
    if (curves.some(c => !c)) return "bad" as const;
    let yMin = f.yMin, yMax = f.yMax;
    if (yMin === undefined || yMax === undefined) {
      const ys = curves.flatMap(c => c!.map(p => p[1])).filter(Number.isFinite).sort((a, b) => a - b);
      ys.push(...(f.points ?? []).map(p => p.y));
      ys.sort((a, b) => a - b);
      let lo = ys[Math.floor(ys.length * 0.02)], hi = ys[Math.ceil(ys.length * 0.98) - 1];
      if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
      const pad = (hi - lo) * 0.1;
      yMin ??= lo - pad; yMax ??= hi + pad;
      if (yMin > 0 && yMin < (yMax - yMin) * 0.3) yMin = 0;
      if (yMax < 0 && -yMax < (yMax - yMin) * 0.3) yMax = 0;
    }
    return { curves: curves as [number, number][][], yMin, yMax };
  }, [math, f]);

  if (!plot) return <div style={{ width: W, height: H }} className="max-w-full" />;
  if (plot === "bad") return null;
  const { curves, yMin, yMax } = plot;
  const sx = (x: number) => L + ((x - f.xMin) / (f.xMax - f.xMin)) * (W - L - R);
  const sy = (y: number) => T + ((yMax - y) / (yMax - yMin)) * (H - T - B);
  const ax = yMin <= 0 && yMax >= 0 ? sy(0) : H - B;
  const ay = f.xMin <= 0 && f.xMax >= 0 ? sx(0) : L;
  const span = yMax - yMin;
  const path = (c: [number, number][]) => {
    let d = "", pen = false, prev: number | null = null;
    for (const [x, y] of c) {
      const ok = Number.isFinite(y) && y > yMin - span * 2 && y < yMax + span * 2 && !(prev !== null && Math.abs(y - prev) > span * 1.5);
      if (ok) { d += `${pen ? "L" : "M"}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`; pen = true; } else pen = false;
      prev = Number.isFinite(y) ? y : null;
    }
    return d;
  };
  const xt = ticks(f.xMin, f.xMax, 8), yt = ticks(yMin, yMax, 6);
  const named = f.functions.filter(fn => fn.label);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img">
      <defs><clipPath id="plot-area"><rect x={L} y={T} width={W - L - R} height={H - T - B} /></clipPath></defs>
      {xt.map(v => <line key={`gx${v}`} x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} stroke={GRID} />)}
      {yt.map(v => <line key={`gy${v}`} x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} stroke={GRID} />)}
      <line x1={L} x2={W - R} y1={ax} y2={ax} stroke={INK} strokeWidth={1.5} />
      <line x1={ay} x2={ay} y1={T} y2={H - B} stroke={INK} strokeWidth={1.5} />
      {xt.map(v => <Txt key={`tx${v}`} x={sx(v)} y={Math.min(ax + 15, H - 6)} textAnchor="middle" fontSize={14} fill={MUTED}>{v === 0 && ay === sx(0) ? "" : fmt(v)}</Txt>)}
      {yt.map(v => <Txt key={`ty${v}`} x={ay - 5} y={sy(v) + 4} textAnchor="end" fontSize={14} fill={MUTED}>{v === 0 && ax === sy(0) ? "0" : fmt(v)}</Txt>)}
      <g clipPath="url(#plot-area)">
        {curves.map((c, i) => <path key={i} d={path(c)} fill="none" stroke={COLORS[i]} strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" />)}
      </g>
      {(f.points ?? []).map((p, i) => (
        <g key={i}>
          <circle cx={sx(p.x)} cy={sy(p.y)} r={4.5} fill={INK} />
          {p.label && <Txt x={sx(p.x) + 7} y={sy(p.y) - 7} fontWeight={700}>{p.label}</Txt>}
        </g>
      ))}
      {f.xLabel && <Txt x={W - R} y={ax - 6} textAnchor="end" fontWeight={700}>{f.xLabel}</Txt>}
      {f.yLabel && <Txt x={ay + 6} y={T + 12} fontWeight={700}>{f.yLabel}</Txt>}
      {named.length > 0 && named.length === f.functions.length && f.functions.map((fn, i) => (
        <g key={`lg${i}`} transform={`translate(${L + 8}, ${T + 8 + i * 18})`}>
          <rect width={14} height={4} y={4} rx={2} fill={COLORS[i]} />
          <Txt x={20} y={11} fontSize={12} fontWeight={700}>{fn.label}</Txt>
        </g>
      ))}
    </svg>
  );
};

// ── bar / line chart ────────────────────────────────────────────────────────
const Chart = ({ f }: { f: FigureOf<"chart"> }) => {
  const W = 440, H = 280, L = 40, R = 12, T = f.series.length > 1 ? 30 : 14, B = 40;
  const all = f.series.flatMap(s => s.values);
  const lo = Math.min(0, ...all), hi = Math.max(...all, lo + 1);
  const yt = ticks(lo, hi * 1.05, 5);
  const top = Math.max(hi, yt[yt.length - 1]);
  const sy = (v: number) => T + ((top - v) / (top - lo)) * (H - T - B);
  const cw = (W - L - R) / f.categories.length;
  const bw = Math.min(46, (cw * 0.7) / f.series.length);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img">
      {yt.map(v => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} stroke={GRID} />
          <Txt x={L - 6} y={sy(v) + 5} textAnchor="end" fontSize={14} fill={MUTED}>{fmt(v)}</Txt>
        </g>
      ))}
      <line x1={L} x2={W - R} y1={sy(0)} y2={sy(0)} stroke={INK} strokeWidth={1.5} />
      {f.categories.map((c, i) => <Txt key={c + i} x={L + cw * (i + 0.5)} y={H - B + 17} textAnchor="middle" fontSize={15} fontWeight={700}>{c}</Txt>)}
      {f.kind === "bar"
        ? f.series.map((s, si) => s.values.map((v, i) => {
            const x = L + cw * (i + 0.5) - (bw * f.series.length) / 2 + bw * si;
            return <rect key={`${si}-${i}`} x={x + 1} width={bw - 2} y={Math.min(sy(v), sy(0))} height={Math.abs(sy(v) - sy(0))} rx={3} fill={COLORS[si]} />;
          }))
        : f.series.map((s, si) => (
            <g key={si}>
              <polyline fill="none" stroke={COLORS[si]} strokeWidth={2.6} strokeLinejoin="round"
                points={s.values.map((v, i) => `${L + cw * (i + 0.5)},${sy(v)}`).join(" ")} />
              {s.values.map((v, i) => <circle key={i} cx={L + cw * (i + 0.5)} cy={sy(v)} r={3.5} fill={COLORS[si]} />)}
            </g>
          ))}
      {f.yLabel && <Txt x={L} y={T - 4} fontSize={11} fontWeight={700}>{f.series.length > 1 ? "" : f.yLabel}</Txt>}
      {f.xLabel && <Txt x={(W + L) / 2} y={H - 4} textAnchor="middle" fontSize={11} fontWeight={700}>{f.xLabel}</Txt>}
      {f.series.length > 1 && f.series.map((s, i) => (
        <g key={`lg${i}`} transform={`translate(${L + i * 120}, 6)`}>
          <rect width={12} height={12} rx={3} fill={COLORS[i]} />
          <Txt x={17} y={11} fontSize={12} fontWeight={700}>{s.label ?? ""}</Txt>
        </g>
      ))}
    </svg>
  );
};

// ── number line ─────────────────────────────────────────────────────────────
const NumberLine = ({ f }: { f: FigureOf<"numberline"> }) => {
  const W = 460, L = 24, R = 24, Y = 92, H = 132;
  const sx = (v: number) => L + ((v - f.min) / (f.max - f.min)) * (W - L - R);
  const count = Math.round((f.max - f.min) / f.step);
  const vals = Array.from({ length: count + 1 }, (_, i) => +(f.min + i * f.step).toFixed(10));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img">
      <line x1={L - 12} x2={W - R + 12} y1={Y} y2={Y} stroke={INK} strokeWidth={2} />
      <path d={`M${W - R + 12},${Y} l-8,-5 v10 z`} fill={INK} />
      <path d={`M${L - 12},${Y} l8,-5 v10 z`} fill={INK} />
      {vals.map(v => (
        <g key={v}>
          <line x1={sx(v)} x2={sx(v)} y1={Y - 7} y2={Y + 7} stroke={INK} strokeWidth={1.6} />
          {(count <= 20 || Math.round((v - f.min) / f.step) % 2 === 0) &&
            <Txt x={sx(v)} y={Y + 24} textAnchor="middle" fontSize={count > 14 ? 14 : 17} fontWeight={700}>{fmt(v)}</Txt>}
        </g>
      ))}
      {(f.jumps ?? []).map((j, i) => {
        const x1 = sx(j.from), x2 = sx(j.to), h = Math.min(46, Math.abs(x2 - x1) * 0.5 + 10);
        return (
          <g key={i}>
            <path d={`M${x1},${Y - 6} C${x1},${Y - 6 - h} ${x2},${Y - 6 - h} ${x2},${Y - 6}`} fill="none" stroke={COLORS[1]} strokeWidth={2.2} />
            <path d={`M${x2},${Y - 6} l${x2 > x1 ? -7 : 7},-6`} stroke={COLORS[1]} strokeWidth={2.2} fill="none" />
          </g>
        );
      })}
      {(f.marks ?? []).map((m, i) => (
        <g key={i}>
          <circle cx={sx(m.value)} cy={Y} r={6} fill={COLORS[0]} />
          {m.label && <Txt x={sx(m.value)} y={Y - 14 - ((f.jumps?.length ?? 0) ? 40 : 0)} textAnchor="middle" fontWeight={700}>{m.label}</Txt>}
        </g>
      ))}
    </svg>
  );
};

// ── clock ───────────────────────────────────────────────────────────────────
const Clock = ({ f }: { f: FigureOf<"clock"> }) => {
  const C = 100, R = 88;
  const hand = (deg: number, len: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return { x2: C + Math.cos(a) * len, y2: C + Math.sin(a) * len };
  };
  return (
    <svg viewBox="0 0 200 200" className="w-full h-auto max-w-[220px] mx-auto" role="img">
      <circle cx={C} cy={C} r={R} fill="#fff" stroke={INK} strokeWidth={4} />
      {Array.from({ length: 60 }, (_, i) => {
        const a = (i * 6 - 90) * Math.PI / 180, big = i % 5 === 0;
        return <line key={i} x1={C + Math.cos(a) * (R - (big ? 10 : 5))} y1={C + Math.sin(a) * (R - (big ? 10 : 5))}
          x2={C + Math.cos(a) * (R - 2)} y2={C + Math.sin(a) * (R - 2)} stroke={INK} strokeWidth={big ? 2.4 : 1} />;
      })}
      {Array.from({ length: 12 }, (_, i) => {
        const h = i + 1, a = (h * 30 - 90) * Math.PI / 180;
        return <Txt key={h} x={C + Math.cos(a) * (R - 24)} y={C + Math.sin(a) * (R - 24) + 6} textAnchor="middle" fontSize={17} fontWeight={700}>{h}</Txt>;
      })}
      <line x1={C} y1={C} {...hand(((f.hour % 12) + f.minute / 60) * 30, R * 0.5)} stroke={INK} strokeWidth={7} strokeLinecap="round" />
      <line x1={C} y1={C} {...hand(f.minute * 6, R * 0.78)} stroke={COLORS[0]} strokeWidth={4.5} strokeLinecap="round" />
      <circle cx={C} cy={C} r={6} fill={INK} />
    </svg>
  );
};

// ── fraction ────────────────────────────────────────────────────────────────
const Fraction = ({ f }: { f: FigureOf<"fraction"> }) => {
  const wholes = Math.max(1, Math.ceil(f.numerator / f.denominator));
  if (f.shape === "circle") {
    const r = 54, gap = 18, W = wholes * (2 * r + gap) + gap;
    return (
      <svg viewBox={`0 0 ${W} ${2 * r + 24}`} className="w-full h-auto" style={{ maxWidth: wholes * 170 }} role="img">
        {Array.from({ length: wholes }, (_, w) => {
          const cx = gap + r + w * (2 * r + gap), cy = r + 12;
          return (
            <g key={w}>
              {Array.from({ length: f.denominator }, (_, i) => {
                const shaded = w * f.denominator + i < f.numerator;
                if (f.denominator === 1) return <circle key={i} cx={cx} cy={cy} r={r} fill={shaded ? SHADE : "#fff"} stroke={INK} strokeWidth={2.5} />;
                const a0 = (i / f.denominator) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / f.denominator) * 2 * Math.PI - Math.PI / 2;
                const big = a1 - a0 > Math.PI ? 1 : 0;
                return <path key={i} d={`M${cx},${cy} L${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)} A${r},${r} 0 ${big} 1 ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)} Z`}
                  fill={shaded ? SHADE : "#fff"} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />;
              })}
            </g>
          );
        })}
      </svg>
    );
  }
  const w = 300, h = 46, gap = 14, H = wholes * (h + gap) + gap;
  return (
    <svg viewBox={`0 0 ${w + 20} ${H}`} className="w-full h-auto max-w-[360px] mx-auto" role="img">
      {Array.from({ length: wholes }, (_, k) => Array.from({ length: f.denominator }, (_, i) => (
        <rect key={`${k}-${i}`} x={10 + (i * w) / f.denominator} y={gap + k * (h + gap)} width={w / f.denominator} height={h}
          fill={k * f.denominator + i < f.numerator ? SHADE : "#fff"} stroke={INK} strokeWidth={2.5} />
      )))}
    </svg>
  );
};

// ── dot array ───────────────────────────────────────────────────────────────
const DotArray = ({ f }: { f: FigureOf<"array"> }) => {
  const s = 30, W = f.cols * s + 20, H = f.rows * s + 20;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto mx-auto" style={{ maxWidth: Math.min(380, f.cols * 40) }} role="img">
      {Array.from({ length: f.rows }, (_, r) => Array.from({ length: f.cols }, (_, c) => (
        <circle key={`${r}-${c}`} cx={10 + s * (c + 0.5)} cy={10 + s * (r + 0.5)} r={s * 0.34} fill={COLORS[r % 2 ? 1 : 0]} />
      )))}
    </svg>
  );
};

// ── plane shapes ────────────────────────────────────────────────────────────
const RightMark = ({ x, y, dx, dy }: { x: number; y: number; dx: number; dy: number }) =>
  <path d={`M${x + dx * 14},${y} L${x + dx * 14},${y + dy * 14} L${x},${y + dy * 14}`} fill="none" stroke={INK} strokeWidth={1.6} />;

const Shape = ({ f }: { f: FigureOf<"shape"> }) => {
  const lb = f.labels ?? {};
  const stroke = { fill: "rgba(169,203,30,.18)", stroke: INK, strokeWidth: 3, strokeLinejoin: "round" as const };
  const Lbl = ({ x, y, t, anchor = "middle" }: { x: number; y: number; t?: string; anchor?: "start" | "middle" | "end" }) =>
    t ? <Txt x={x} y={y} textAnchor={anchor} fontSize={16} fontWeight={700}>{t}</Txt> : null;
  const dashed = { stroke: INK, strokeWidth: 1.6, strokeDasharray: "5 4" };
  // angle labels at the vertices, in the order the shape lists them
  const angleAt = (pts: [number, number][], c: [number, number]) => (f.angles ?? []).slice(0, pts.length).map((t, i) => {
    const [x, y] = pts[i], k = 0.22;
    return <Txt key={i} x={x + (c[0] - x) * k} y={y + (c[1] - y) * k + 5} textAnchor="middle" fontSize={14} fill={COLORS[1]} fontWeight={700}>{t}</Txt>;
  });
  let body: React.ReactNode;
  switch (f.shape) {
    case "square": {
      const p: [number, number][] = [[110, 40], [250, 40], [250, 180], [110, 180]];
      body = <><rect x={110} y={40} width={140} height={140} {...stroke} />
        <Lbl x={180} y={204} t={lb.side ?? lb.width ?? lb.base} /><Lbl x={262} y={115} t={lb.height ?? (lb.side ? undefined : undefined)} anchor="start" />
        {angleAt(p, [180, 110])}</>;
      break;
    }
    case "rectangle": {
      const p: [number, number][] = [[70, 55], [290, 55], [290, 175], [70, 175]];
      body = <><rect x={70} y={55} width={220} height={120} {...stroke} />
        <Lbl x={180} y={199} t={lb.width ?? lb.base} /><Lbl x={302} y={120} t={lb.height} anchor="start" />{angleAt(p, [180, 115])}</>;
      break;
    }
    case "triangle": {
      const A: [number, number] = [70, 180], B: [number, number] = [290, 180], C: [number, number] = [200, 40];
      body = <><path d={`M${A} L${B} L${C} Z`} {...stroke} />
        {lb.height && <><line x1={C[0]} y1={C[1]} x2={C[0]} y2={180} {...dashed} /><RightMark x={C[0]} y={180} dx={-1} dy={-1} />
          <Lbl x={C[0] + 8} y={120} t={lb.height} anchor="start" /></>}
        <Lbl x={180} y={204} t={lb.base ?? lb.c} />
        <Lbl x={(A[0] + C[0]) / 2 - 14} y={(A[1] + C[1]) / 2} t={lb.b} anchor="end" />
        <Lbl x={(B[0] + C[0]) / 2 + 14} y={(B[1] + C[1]) / 2} t={lb.a} anchor="start" />
        {angleAt([A, B, C], [187, 133])}</>;
      break;
    }
    case "right_triangle": {
      const A: [number, number] = [90, 180], B: [number, number] = [290, 180], C: [number, number] = [90, 40];
      body = <><path d={`M${A} L${B} L${C} Z`} {...stroke} /><RightMark x={90} y={180} dx={1} dy={-1} />
        <Lbl x={190} y={204} t={lb.b ?? lb.base} />
        <Lbl x={78} y={115} t={lb.a ?? lb.height} anchor="end" />
        <Lbl x={200} y={100} t={lb.c} anchor="start" />
        {angleAt([B, C], [157, 133])}</>;
      break;
    }
    case "circle": {
      body = <><circle cx={180} cy={112} r={84} {...stroke} /><circle cx={180} cy={112} r={4} fill={INK} />
        {lb.diameter
          ? <><line x1={96} y1={112} x2={264} y2={112} stroke={INK} strokeWidth={2} /><Lbl x={180} y={102} t={lb.diameter} /></>
          : lb.radius && <><line x1={180} y1={112} x2={264} y2={112} stroke={INK} strokeWidth={2} /><Lbl x={222} y={102} t={lb.radius} /></>}</>;
      break;
    }
    case "parallelogram": {
      const p: [number, number][] = [[60, 180], [250, 180], [300, 50], [110, 50]];
      body = <><path d={`M${p.join(" L")} Z`} {...stroke} />
        {lb.height && <><line x1={110} y1={50} x2={110} y2={180} {...dashed} /><RightMark x={110} y={180} dx={1} dy={-1} />
          <Lbl x={118} y={120} t={lb.height} anchor="start" /></>}
        <Lbl x={155} y={204} t={lb.base ?? lb.width} /><Lbl x={286} y={122} t={lb.side} anchor="start" />{angleAt(p, [180, 115])}</>;
      break;
    }
    case "trapezoid": {
      const p: [number, number][] = [[50, 180], [310, 180], [240, 55], [120, 55]];
      body = <><path d={`M${p.join(" L")} Z`} {...stroke} />
        {lb.height && <><line x1={120} y1={55} x2={120} y2={180} {...dashed} /><RightMark x={120} y={180} dx={1} dy={-1} />
          <Lbl x={128} y={122} t={lb.height} anchor="start" /></>}
        <Lbl x={180} y={204} t={lb.base} /><Lbl x={180} y={44} t={lb.top} />{angleAt(p, [180, 117])}</>;
      break;
    }
  }
  return <svg viewBox="0 0 360 215" className="w-full h-auto max-w-[400px] mx-auto" role="img">{body}</svg>;
};

// ── circuit ─────────────────────────────────────────────────────────────────
type Part = { kind?: "battery" | "bulb" | "resistor" | "switch_open" | "switch_closed"; label?: string };
// a part drawn on a horizontal wire from x-24 to x+24 at height y (vertical when rot)
const Symbol = ({ p, x, y, rot }: { p: Part; x: number; y: number; rot?: boolean }) => {
  const w = { stroke: INK, strokeWidth: 2.6, fill: "none" as const };
  let g: React.ReactNode;
  switch (p.kind) {
    case "battery": g = <><rect x={-8} y={-22} width={16} height={44} fill="#fff" stroke="none" />
      <line x1={-5} y1={-20} x2={-5} y2={20} {...w} strokeWidth={3} /><line x1={5} y1={-10} x2={5} y2={10} {...w} strokeWidth={5} />
      <Txt x={-14} y={-22} fontSize={12} fontWeight={700}>+</Txt></>; break;
    case "bulb": g = <><circle r={14} fill="#FFF6C9" stroke={INK} strokeWidth={2.6} />
      <line x1={-10} y1={-10} x2={10} y2={10} {...w} strokeWidth={2} /><line x1={10} y1={-10} x2={-10} y2={10} {...w} strokeWidth={2} /></>; break;
    case "resistor": g = <><rect x={-22} y={-8} width={44} height={16} fill="#fff" stroke="none" />
      <path d="M-22,0 l4,-8 l7,16 l7,-16 l7,16 l7,-16 l7,16 l5,-8" {...w} /></>; break;
    case "switch_open": g = <><rect x={-18} y={-20} width={36} height={24} fill="#fff" stroke="none" />
      <circle cx={-16} r={3} fill={INK} /><circle cx={16} r={3} fill={INK} /><line x1={-16} y1={0} x2={12} y2={-16} {...w} /></>; break;
    case "switch_closed": g = <><circle cx={-16} r={3} fill={INK} /><circle cx={16} r={3} fill={INK} /><line x1={-16} y1={0} x2={16} y2={0} {...w} /></>; break;
  }
  // the label sits beside a vertical part and above a horizontal one, never on it
  return (
    <>
      <g transform={`translate(${x},${y})${rot ? " rotate(90)" : ""}`}>{g}</g>
      {p.label && <Txt x={rot ? x + 20 : x} y={rot ? y + 5 : y - 24} textAnchor={rot ? "start" : "middle"} fontSize={13} fontWeight={700} fill={COLORS[0]}>{p.label}</Txt>}
    </>
  );
};

const Circuit = ({ f }: { f: FigureOf<"circuit"> }) => {
  const battery = f.parts.find(p => p.kind === "battery") ?? { kind: "battery" as const };
  const others = f.parts.filter(p => p !== battery);
  const X0 = 50, X1 = 330, Y0 = 40, Y1 = 180;
  const wire = { stroke: INK, strokeWidth: 2.6, fill: "none" as const };
  if (f.layout === "series" || others.length <= 1) {
    // battery on the left side, the rest spread along the top and right
    const slots: [number, number, boolean][] = [[190, Y0, false], [X1, (Y0 + Y1) / 2, true], [190, Y1, false]];
    const order = others.length === 1 ? [0] : others.length === 2 ? [0, 2] : [0, 1, 2];
    return (
      <svg viewBox="0 0 380 220" className="w-full h-auto max-w-[400px] mx-auto" role="img">
        <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} rx={6} {...wire} />
        <Symbol p={battery} x={X0} y={(Y0 + Y1) / 2} rot />
        {others.slice(0, 3).map((p, i) => { const [x, y, r] = slots[order[i]]; return <Symbol key={i} p={p} x={x} y={y} rot={r} />; })}
      </svg>
    );
  }
  // parallel: the battery on the left, each part on its own rung
  const n = Math.min(3, others.length);
  const xs = Array.from({ length: n }, (_, i) => 150 + (i * (X1 - 150)) / Math.max(1, n - 1));
  return (
    <svg viewBox="0 0 380 220" className="w-full h-auto max-w-[400px] mx-auto" role="img">
      <path d={`M${xs[n - 1]},${Y0} H${X0} V${Y1} H${xs[n - 1]}`} {...wire} />
      <Symbol p={battery} x={X0} y={(Y0 + Y1) / 2} rot />
      {xs.map((x, i) => (
        <g key={i}>
          <line x1={x} y1={Y0} x2={x} y2={Y1} {...wire} />
          <circle cx={x} cy={Y0} r={3.5} fill={INK} /><circle cx={x} cy={Y1} r={3.5} fill={INK} />
          <Symbol p={others[i]} x={x} y={(Y0 + Y1) / 2} rot />
        </g>
      ))}
    </svg>
  );
};

// ── molecule ────────────────────────────────────────────────────────────────
const Molecule = ({ f, onFail }: { f: FigureOf<"molecule">; onFail: () => void }) => {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    let live = true;
    import("smiles-drawer").then(({ default: SD }) => {
      if (!live || !ref.current) return;
      const drawer = new SD.SvgDrawer({ width: 360, height: 220, bondThickness: 1.6, fontSizeLarge: 7, fontSizeSmall: 5, padding: 14 });
      SD.parse(f.smiles, (tree: unknown) => { if (live && ref.current) drawer.draw(tree, ref.current, "light"); }, () => live && onFail());
    }).catch(() => live && onFail());
    return () => { live = false; };
  }, [f.smiles]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex flex-col items-center">
      <svg ref={ref} className="w-full h-auto max-w-[360px]" style={{ aspectRatio: "360 / 220" }} />
      {f.name && <div className="mt-1 text-sm font-bold" style={{ color: INK }} dir="auto">{f.name}</div>}
    </div>
  );
};

// ── table ───────────────────────────────────────────────────────────────────
const Table = ({ f }: { f: FigureOf<"table"> }) => (
  <table className="mx-auto text-[15px] border-collapse" dir="auto" style={{ color: INK }}>
    <thead><tr>{f.headers.map((h, i) => <th key={i} className="px-4 py-2 font-black border-b-2" style={{ borderColor: INK }}>{h}</th>)}</tr></thead>
    <tbody>{f.rows.map((r, i) => (
      <tr key={i}>{r.map((c, j) => <td key={j} className="px-4 py-1.5 text-center border-b border-black/10 tabular-nums">{c}</td>)}</tr>
    ))}</tbody>
  </table>
);

// ── the figure ──────────────────────────────────────────────────────────────
export const QuestionFigure = ({ figure, className }: { figure: unknown; className?: string }) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const f = useMemo(() => parseFigure(figure), [figure]) as any;
  const [failed, setFailed] = useState(false);
  if (!f || failed) return null;
  let body: React.ReactNode;
  switch (f.type) {
    case "function": body = <FunctionGraph f={f} />; break;
    case "chart": body = <Chart f={f} />; break;
    case "numberline": body = <NumberLine f={f} />; break;
    case "clock": body = <Clock f={f} />; break;
    case "fraction": body = <Fraction f={f} />; break;
    case "array": body = <DotArray f={f} />; break;
    case "shape": body = <Shape f={f} />; break;
    case "circuit": body = <Circuit f={f} />; break;
    case "molecule": body = <Molecule f={f} onFail={() => setFailed(true)} />; break;
    case "table": body = <Table f={f} />; break;
  }
  return (
    <div dir="ltr" className={cn("rounded-xl bg-white p-3 border-2 border-[hsl(var(--nb-border))]", className)}>
      {body}
    </div>
  );
};

export default QuestionFigure;
