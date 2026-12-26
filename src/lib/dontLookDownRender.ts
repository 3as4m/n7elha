// ── Don't Look Down — the drawing ────────────────────────────────────────────
// Flat cut-paper shapes with an ink outline and one soft shade, all vector, on one
// canvas. The land is drawn in world units (y up, so everything is placed at -y);
// the backdrop moves slower than the front, which is where the depth comes from.
// The projector (DontLookDownMonitor) uses the same backdrop and climbers.

import { drawAvatar } from "@/lib/avatarCanvas";
import { BUDDY_SHAPES, type BuddyShape } from "@/components/site/buddyShapes";
import { type Climb, CRUMBLE_MS, isGone, type Mover, offsetAt, type Piece, WORLD } from "@/lib/dontLookDown";

export const INK = "#14282D", CREAM = "#FFF8E6", CORAL = "#E8794A", LIME = "#A9CB1E", TEAL = "#0E7C7B", SLATE = "#2B3F45", SUN = "#F5C64E";
const PLASTER = "#FFF1D2", WOOD = "#A56B3A", RED = "#C8402F", STEEL = "#9AA6A8", MOON = "#FFE9A8", SHADE = "rgba(20,40,45,.14)";
const WALLS = ["#E8B57A", "#D98F6B", "#E3C08C", "#CFA27A"];

export type C = CanvasRenderingContext2D;
export type Look = { name: string; color: string; face: HTMLImageElement | null };
const cache = new Map<string, Path2D>();
const P = (d: string) => { let p = cache.get(d); if (!p) cache.set(d, p = new Path2D(d)); return p; };
const fill = (c: C, d: string, color: string | CanvasGradient) => { c.fillStyle = color; c.fill(P(d)); };
const line = (c: C, d: string, w: number, color: string | CanvasGradient = INK) => { c.strokeStyle = color; c.lineWidth = w; c.stroke(P(d)); };
const inked = (c: C, d: string, color: string, w = 3) => { fill(c, d, color); line(c, d, w); };
const box = (c: C, x: number, y: number, w: number, h: number, color: string | CanvasGradient, r = 4, o = 3) => {
  c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = color; c.fill();
  if (o) { c.strokeStyle = INK; c.lineWidth = o; c.stroke(); }
};
const shade = (c: C, x: number, y: number, w: number, h: number) => { c.fillStyle = SHADE; c.fillRect(x, y, w, h); };
const seg = (c: C, pts: number[], w: number, color: string | CanvasGradient = INK) => {
  c.beginPath(); for (let i = 0; i < pts.length; i += 4) { c.moveTo(pts[i], pts[i + 1]); c.lineTo(pts[i + 2], pts[i + 3]); }
  c.strokeStyle = color; c.lineWidth = w; c.stroke();
};
const oval = (c: C, x: number, y: number, rx: number, ry: number, color: string, o = 0) => {
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fillStyle = color; c.fill(); if (o) { c.strokeStyle = INK; c.lineWidth = o; c.stroke(); }
};
const at = (c: C, x: number, y: number, s: number, turn: number, draw: () => void) => { c.save(); c.translate(x, y); if (turn) c.rotate(turn); if (s !== 1) c.scale(s, s); draw(); c.restore(); };
const shape = (c: C, name: BuddyShape, x: number, y: number, s: number, color: string, w = 0) =>
  at(c, x, y, s, 0, () => { fill(c, BUDDY_SHAPES[name].d, color); if (w) line(c, BUDDY_SHAPES[name].d, w / s); });
const rgb = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
/** A color that thins out to nothing on the way down: what holds a piece up fades into the haze. */
const fade = (c: C, from: number, to: number, hex: string) => {
  const g = c.createLinearGradient(0, from, 0, to); g.addColorStop(0, hex); g.addColorStop(0.45, hex); g.addColorStop(1, rgb(hex, 0)); return g;
};
const rand = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ── canvas and camera ───────────────────────────────────────────────────────

export type View = { w: number; h: number; k: number; x: number; y: number };

export const setupCanvas = (canvas: HTMLCanvasElement) => {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const c = canvas.getContext("2d");
  if (c) { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.lineJoin = "round"; c.lineCap = "round"; }
  return { c, w, h };
};
/** Pixels per world unit: enough room to see where a jump lands, on a phone either way up. */
export const zoomFor = (w: number, h: number) => Math.max(0.5, Math.min(1.3, Math.min(w / 620, h / 620)));

// ── behind everything ───────────────────────────────────────────────────────

const SKY: [number, [string, string, string]][] = [
  [0, ["#8FD0CC", "#C9E7DA", "#F6E6BE"]], [0.3, ["#86C8CF", "#CFE5CC", "#F9DDA0"]], [0.37, ["#E3A468", "#F5C784", "#FBE3AE"]], [0.44, ["#D0644A", "#F0964F", "#F8D07A"]],
  [0.58, ["#A8453A", "#E8794A", "#F5B653"]], [0.68, ["#22405C", "#7A4F5C", "#D9764C"]], [0.78, ["#0F2238", "#1E4460", "#3A7391"]], [1, ["#0A1828", "#12304A", "#245372"]],
];
const mix = (a: string, b: string, t: number) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), m = (s: number) => Math.round((x >> s & 255) + ((y >> s & 255) - (x >> s & 255)) * t);
  return `rgb(${m(16)},${m(8)},${m(0)})`;
};
/** The sky's three colors, top to bottom, `f` of the way up. */
export const skyAt = (f: number) => {
  const i = Math.max(1, SKY.findIndex(s => s[0] >= Math.min(1, Math.max(0, f)))), [a, from] = SKY[i - 1], [b, to] = SKY[i];
  const t = Math.min(1, Math.max(0, (f - a) / (b - a)));
  return from.map((q, j) => mix(q, to[j], t)) as [string, string, string];
};

const cloudShape = "M-52 16Q-70 14 -66 -2Q-62 -16 -44 -14Q-38 -36 -14 -32Q4 -48 24 -32Q44 -34 48 -14Q68 -14 68 2Q68 16 52 16Z";

/** Sky and clouds, nothing else: the founder wants nothing behind the course that could be mistaken for it. `f` is how far up the climb the camera is. */
export const drawBackdrop = (c: C, v: View, f: number) => {
  const g = c.createLinearGradient(0, 0, 0, v.h), s = skyAt(f);
  g.addColorStop(0, s[0]); g.addColorStop(0.55, s[1]); g.addColorStop(1, s[2]);
  c.fillStyle = g; c.fillRect(0, 0, v.w, v.h);
  const u = Math.max(0.7, Math.min(1.5, Math.min(v.w, v.h) / 390));
  // Soft and without an outline: anything with an ink edge is something you can stand on.
  const soft = f < 0.36 ? "rgba(255,255,255,.62)" : f < 0.64 ? "rgba(255,236,200,.5)" : "rgba(120,170,200,.24)";
  const drift = (slow: number, gap: number, size: number, seed: number) => {
    const ox = v.x * v.k * slow, oy = -v.y * v.k * slow, G = gap * u;
    for (let i = Math.floor(ox / G) - 1; i * G - ox < v.w + G; i++) for (let j = Math.floor(oy / G) - 1; j * G - oy < v.h + G; j++) {
      const n = i * 91 + j * 47 + seed;
      if (rand(n) < 0.5) at(c, (i + rand(n + 1)) * G - ox, (j + rand(n + 2)) * G - oy, size * u * (0.7 + rand(n + 4) * 0.6), 0, () => fill(c, cloudShape, soft));
    }
  };
  drift(0.16, 300, 0.62, 11);
  drift(0.34, 430, 0.95, 5);
};

// ── the pieces ──────────────────────────────────────────────────────────────

const windowAt = (c: C, x: number, y: number, lit: boolean) => { fill(c, `M${x - 11} ${y + 32}V${y + 8}Q${x - 11} ${y - 5} ${x} ${y - 5}T${x + 11} ${y + 8}V${y + 32}Z`, lit ? SUN : SLATE); line(c, `M${x - 11} ${y + 32}V${y + 8}Q${x - 11} ${y - 5} ${x} ${y - 5}T${x + 11} ${y + 8}V${y + 32}Z`, 2.6); };
const tank = (c: C) => {
  line(c, "M-26 0V-18M26 0V-18M-26 -2L26 -16M26 -2L-26 -16", 4);
  box(c, -36, -78, 72, 62, "#FFFDF6", 9); shade(c, 15, -76, 19, 58); line(c, "M-36 -58H36M-36 -37H36", 2.4); inked(c, "M-11 -78Q-11 -89 0 -89T11 -78Z", TEAL);
};
const dish = (c: C) => { line(c, "M-12 0L0 -26L12 0", 4); inked(c, "M-28 -52Q-26 -12 18 -20Z", PLASTER); line(c, "M-5 -36L14 -56", 3); oval(c, 15, -57, 5, 5, CORAL, 2.4); };
const cooler = (c: C) => { box(c, -26, -36, 52, 36, "#EDE6D3", 5); oval(c, -7, -18, 11, 11, SLATE, 2.4); line(c, "M12 -27H19M12 -19H19M12 -11H19", 2.4); };
const pigeon = (c: C, t: number, n: number) => { const peck = Math.sin(t / 700 + n) > 0.82 ? 0.35 : 0; at(c, 0, 0, 1, peck, () => { inked(c, "M-16 -10Q-14 -24 0 -23Q4 -32 12 -30L20 -26L13 -22Q14 -8 -4 -6L-22 -4Z", "#9AA6A8", 2.6); oval(c, 11, -26, 1.8, 1.8, INK); line(c, "M-3 -6V0M3 -7V0", 2.4); }); };

/** What stands under or behind a piece. Drawn first, so nothing ever hides a ledge. */
const back = (c: C, p: Piece, i: number) => {
  const { w } = p;
  if (p.art === "roof") {
    // A solid top floor or three, resting on a cloud.
    const rows = 2 + (i % 2), deep = 46 + rows * 70, n = Math.floor((w - 40) / 58);
    box(c, 6, 10, w - 12, deep, WALLS[i % 4], 4, 3.4); shade(c, w - 6 - w * 0.2, 14, w * 0.2 - 2, deep - 6);
    for (let r = 0; r < rows; r++) for (let q = 0; q < n; q++) windowAt(c, w / 2 + (q - (n - 1) / 2) * 56, 52 + r * 70, rand(i * 31 + r * 7 + q) < 0.34);
    c.save(); c.translate(w / 2, deep + 4); c.scale((w + 70) / 134, 1.15); fill(c, cloudShape, "#fff"); fill(c, "M-64 6Q-40 0 -20 5T30 3T66 2Q66 16 52 16H-52Q-62 15 -64 6Z", SHADE); c.restore();
    c.save(); c.translate(w / 2, deep + 4); const path = new Path2D(); path.addPath(P(cloudShape), new DOMMatrix([(w + 70) / 134, 0, 0, 1.15, 0, 0])); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(path); c.restore();
  } else if (p.art === "deck" || p.art === "scaffold") {
    if (p.move) { seg(c, [w / 2, 0, w / 2, -420], 3, fade(c, 0, -420, INK)); line(c, `M8 0L${w / 2} -56L${w - 8} 0`, 3); return; }
    const deep = p.art === "deck" ? 300 : 170, ink = fade(c, 0, deep, INK), pole: number[] = [], cross: number[] = [];
    for (let x = 12; x <= w - 11; x += (w - 24) / Math.max(1, Math.round((w - 24) / 90))) pole.push(x, 10, x, deep);
    for (let y = 16; y < deep - 30; y += 88) cross.push(12, y, w - 12, y + 88, w - 12, y, 12, y + 88);
    seg(c, cross, 2.6, ink); seg(c, pole, 5, ink);
  } else if (p.art === "tank" || p.art === "palm" || p.art === "lamp" || p.art === "barrel" || p.art === "pipe" || p.art === "awning") {
    const deep = 210, x = w / 2, col = p.art === "palm" ? "#8F5A2E" : p.art === "pipe" ? STEEL : p.art === "lamp" ? SLATE : WOOD, from = p.art === "tank" ? 84 : 14, thick = p.art === "palm" ? 15 : p.art === "pipe" ? 30 : 8;
    if (p.art === "tank") { seg(c, [x - 26, from, x - 34, deep + 60, x + 26, from, x + 34, deep + 60, x - 28, from + 30, x + 31, from + 90, x + 28, from + 30, x - 31, from + 90], 4, fade(c, from, deep + 60, INK)); return; }
    if (p.art === "awning") { seg(c, [10, 10, 10, deep, w - 10, 10, w - 10, deep], 8, fade(c, 0, deep, INK)); seg(c, [10, 10, 10, deep, w - 10, 10, w - 10, deep], 3.5, fade(c, 0, deep, WOOD)); return; }
    seg(c, [x, from, x, deep], thick + 6, fade(c, from, deep, INK)); seg(c, [x, from, x, deep], thick, fade(c, from, deep, col));
  } else if (p.art === "steel" || p.art === "lattice") {
    if (p.pts[0][1] !== p.pts[1][1]) return;
    seg(c, [14, 0, w / 2, -66, w - 14, 0, w / 2, -66, w / 2, -66, w / 2, -360], 3, fade(c, 0, -360, INK));
  } else if (p.art === "line") {
    const y0 = p.y - p.pts[0][1];
    seg(c, [0, y0 - 14, 0, y0 + 190, w, y0 - 14, w, y0 + 190], 9, fade(c, y0, y0 + 190, INK)); seg(c, [0, y0 - 12, 0, y0 + 190, w, y0 - 12, w, y0 + 190], 4, fade(c, y0, y0 + 190, WOOD));
  }
};

const plank = (c: C, w: number, h: number, color: string) => { box(c, 0, 0, w, h, color, 5); shade(c, 2, h * 0.56, w - 4, h * 0.4); line(c, `M${w * 0.3} 2V${h - 2}M${w * 0.68} 2V${h - 2}`, 2.2); oval(c, 8, h * 0.4, 1.8, 1.8, INK); oval(c, w - 8, h * 0.4, 1.8, 1.8, INK); };

const front = (c: C, p: Piece, i: number, t: number) => {
  const { w, h } = p;
  switch (p.art) {
    case "street": break;
    case "roof":
      box(c, 0, 0, w, 18, PLASTER, 4); shade(c, 6, 19, w - 12, 8);
      if (i > 1) { const n = Math.floor(rand(i) * 4); at(c, w * 0.18, 0, 0.86, 0, () => [tank, dish, cooler, tank][n](c)); if (w > 270) at(c, w * 0.86, 0, 0.9, 0, () => [cooler, () => pigeon(c, t, i), dish, () => pigeon(c, t, i)][n](c)); }
      break;
    case "deck":
      box(c, 0, 0, w, 20, "#D8D2C2", 3); shade(c, 2, 12, w - 4, 7);
      box(c, 10, -38, 6, 38, CORAL, 2, 2.2); box(c, w - 16, -38, 6, 38, CORAL, 2, 2.2); line(c, `M13 -30H${Math.min(80, w * 0.24)}M13 -16H${Math.min(80, w * 0.24)}`, 3.4, CORAL);
      if (rand(i) < 0.5) at(c, w * 0.8, 0, 1, 0, () => { inked(c, "M-13 0L-4 -32H4L13 0Z", CORAL, 2.6); line(c, "M-8 -13H8", 5, CREAM); }); break;
    case "station":
      box(c, 0, 0, w, h * 0.7, "#EDE6D3", 12); shade(c, 5, h * 0.4, w - 10, h * 0.27);
      for (let x = 24; x < w - 14; x += 38) oval(c, x, h * 0.34, 5, 5, rand(i + x) < 0.5 ? SUN : TEAL, 2);
      if (!p.move) { inked(c, `M${w * 0.3} ${h * 0.7}L${w * 0.4} ${h * 0.7 + 22}H${w * 0.6}L${w * 0.7} ${h * 0.7}Z`, STEEL); line(c, `M${w - 26} 0V-30`, 3); oval(c, w - 26, -34, 5, 5, CORAL, 2.4); }
      else { inked(c, `M${w * 0.42} ${h * 0.7}H${w * 0.58}L${w * 0.5} ${h * 0.7 + 16 + Math.sin(t / 60) * 5}Z`, CORAL, 2.4); } break;
    case "plank": plank(c, w, h, p.crumble ? "#C98F55" : i % 2 ? "#8F5A2E" : "#A56B3A"); break;
    case "steel": box(c, 0, 0, w, h, p.crumble ? CORAL : RED, 3); shade(c, 2, h * 0.58, w - 4, h * 0.38); line(c, `M0 ${h * 0.26}H${w}M0 ${h * 0.76}H${w}`, 2); break;
    case "lattice": { box(c, 0, 0, w, h, SUN, 2); const n = Math.max(3, Math.round(w / 30)); let d = `M0 ${h}`; for (let q = 0; q < n; q++) d += `L${(q + 0.5) * w / n} 0L${(q + 1) * w / n} ${h}`; line(c, d, 2.6); break; }
    case "scaffold": box(c, 0, 0, w, h, p.move ? LIME : "#D9A066", 3); shade(c, 2, h * 0.55, w - 4, h * 0.38); if (p.move) line(c, `M6 0V-26H${w - 6}V0`, 3); break;
    case "balcony":
      box(c, 0, 0, w, 13, PLASTER, 4); inked(c, `M${w * 0.14} 13H${w * 0.86}L${w * 0.72} 30H${w * 0.28}Z`, WALLS[i % 4], 2.8);
      at(c, w * 0.2, 0, 1, 0, () => { inked(c, "M-10 0L-13 -16H13L10 0Z", CORAL, 2.4); shape(c, "sprout", 0, -26, 13, LIME, 2.4); }); break;
    case "cloud": { const k = w / 134; c.save(); c.translate(w / 2, 20); c.scale(k, 0.9); fill(c, cloudShape, "#EAF3F2"); fill(c, "M-64 6Q-40 0 -20 5T30 3T66 2Q66 16 52 16H-52Q-62 15 -64 6Z", SHADE); line(c, cloudShape, 3); c.restore(); break; }
    case "panel": { box(c, 0, 0, w, h, p.crumble ? "#5D9DB3" : "#3F7F96", 3); const n = Math.max(2, Math.round(w / 26)); let d = `M0 ${h / 2}H${w}`; for (let q = 1; q < n; q++) d += `M${q * w / n} 0V${h}`; line(c, d, 2); if (!p.crumble && p.pts[0][1] === p.pts[1][1]) box(c, w / 2 - 13, h, 26, 20, "#EDE6D3", 4); break; }
    case "tank": at(c, w / 2, 88, 1, 0, () => tank(c)); break;
    case "palm": for (const a of [-168, -140, -40, -12, 14, 166]) at(c, w / 2, 14, 0.92, a * Math.PI / 180, () => inked(c, "M0 0Q24 -18 50 4Q24 0 0 6Z", TEAL, 2.8)); oval(c, w / 2, 12, 15, 11, "#8F5A2E", 3); break;
    case "lamp": inked(c, `M4 0H${w - 4}L${w - 12} 24H12Z`, SUN); shade(c, w * 0.6, 3, w * 0.2, 19); box(c, 0, -2, w, 7, SLATE, 3, 2.4); break;
    case "barrel": box(c, 0, 0, w, 62, i % 2 ? TEAL : CORAL, 8); shade(c, w * 0.68, 3, w * 0.28, 56); line(c, `M0 19H${w}M0 42H${w}`, 2.6); break;
    case "pipe": box(c, 0, 0, w, 17, STEEL, 4); shade(c, w * 0.7, 2, w * 0.27, 13); box(c, 11, 17, w - 22, 22, "#B9C2C2", 2); break;
    case "star": shape(c, (["splash", "maple", "pinwheel"] as const)[i % 3], w / 2, 27, 30, SUN, 3); break;
    case "rock": inked(c, `M4 6Q10 -2 30 0H${w - 26}Q${w - 4} 0 ${w - 2} 12Q${w - 4} 36 ${w * 0.62} 46Q${w * 0.3} 50 12 32Q0 20 4 6Z`, "#C9B48C"); oval(c, w * 0.34, 20, 8, 5, "rgba(20,40,45,.18)"); oval(c, w * 0.68, 28, 6, 4, "rgba(20,40,45,.18)"); break;
    case "balloon": at(c, w / 2, 0, w / 118, 0, () => {
      inked(c, "M-58 72Q-58 2 0 0T58 72Q48 112 16 130H-16Q-48 112 -58 72Z", CREAM, 3.4); inked(c, "M-24 126Q-46 66 -18 6Q0 -2 18 6Q46 66 24 126Q0 134 -24 126Z", CORAL); inked(c, "M-9 129Q-18 66 -7 1H7Q18 66 9 129Z", SUN);
      fill(c, "M24 6Q58 24 57 72Q48 111 16 129Q50 76 24 6Z", SHADE); line(c, "M-14 132L-12 150M14 132L12 150", 3); box(c, -17, 150, 34, 24, "#8F5A2E", 5);
    }); break;
    case "awning": case "puff": {
      if (p.art === "puff") { c.save(); c.translate(w / 2, 22); c.scale(w / 134, 1); inked(c, cloudShape, "#F2A7B0"); c.restore(); }
      else { for (let q = 0; q < 6; q++) { c.beginPath(); const a = q * w / 6, b = a + w / 6; c.moveTo(a, 0); c.lineTo(b, 0); c.lineTo(b, 18); c.arc((a + b) / 2, 18, w / 12, 0, Math.PI); c.closePath(); c.fillStyle = q % 2 ? CREAM : CORAL; c.fill(); c.strokeStyle = INK; c.lineWidth = 2.6; c.stroke(); } box(c, -3, -4, w + 6, 8, SLATE, 4, 2.4); }
      const up = (t / 260) % 3; for (let q = 0; q < 2; q++) { c.globalAlpha = Math.max(0, 0.75 - up * 0.25); line(c, `M${w / 2 - 12} ${-22 - up * 12 - q * 13}L${w / 2} ${-33 - up * 12 - q * 13}L${w / 2 + 12} ${-22 - up * 12 - q * 13}`, 5, CREAM); } c.globalAlpha = 1; break;
    }
    case "fan": box(c, 0, 0, w, h, SLATE, 6); for (let x = 12; x < w - 6; x += 16) line(c, `M${x} 5V${h - 6}`, 3, "#5E7880"); break;
    case "wall": {
      const col = p.zone === "roofs" ? WALLS[i % 4] : p.zone === "towers" ? "#6FA5AE" : "#4A6E86";
      box(c, 0, 0, w, h, col, 5, 3.4); shade(c, w * 0.72, 3, w * 0.25, h - 6);
      if (p.zone === "roofs") { for (let y = 34; y < h - 40; y += 78) windowAt(c, w / 2, y, rand(i + y) < 0.3); box(c, -5, -3, w + 10, 13, PLASTER, 4); }
      else { let d = `M${w / 2} 4V${h - 4}`; for (let y = 34; y < h - 10; y += 34) d += `M3 ${y}H${w - 3}`; line(c, d, 2); box(c, -4, -2, w + 8, 10, p.zone === "towers" ? CORAL : "#EDE6D3", 4); }
      break;
    }
    case "crate": box(c, 0, 0, w, w, "#C98F55", 4); box(c, 8, 8, w - 16, w - 16, "#D9A066", 2, 2.4); line(c, `M9 ${w - 9}L${w - 9} 9`, 5, "#A56B3A"); break;
    case "moon": {
      c.save(); c.beginPath(); c.moveTo(0, p.y - p.pts[0][1]); for (const [x, y] of p.pts) c.lineTo(x - p.x, p.y - y);
      c.bezierCurveTo(w + 14, 190, w * 0.8, 330, w / 2, 330); c.bezierCurveTo(w * 0.2, 330, -14, 190, 0, p.y - p.pts[0][1]); c.closePath(); c.fillStyle = MOON; c.fill();
      c.clip(); c.fillStyle = "rgba(201,150,60,.22)"; c.beginPath(); c.ellipse(w * 0.86, 150, 150, 190, 0.5, 0, 7); c.fill(); c.restore();
      for (const [x, y, r] of [[0.25, 70, 26], [0.6, 110, 34], [0.36, 215, 22], [0.62, 250, 15], [0.78, 60, 15]]) oval(c, w * x, y, r, r * 0.66, "#E9C96F");
      c.beginPath(); c.moveTo(0, p.y - p.pts[0][1]); for (const [x, y] of p.pts) c.lineTo(x - p.x, p.y - y); c.bezierCurveTo(w + 14, 190, w * 0.8, 330, w / 2, 330); c.bezierCurveTo(w * 0.2, 330, -14, 190, 0, p.y - p.pts[0][1]); c.closePath(); c.strokeStyle = INK; c.lineWidth = 4; c.stroke();
      line(c, `M${w * 0.5} 0V-120`, 7); line(c, `M${w * 0.5} 0V-119`, 3, CREAM); const f = Math.sin(t / 300) * 5;
      inked(c, `M${w * 0.5 + 3} -118Q${w * 0.5 + 30} ${-126 + f} ${w * 0.5 + 70} -114V-72Q${w * 0.5 + 30} ${-84 + f} ${w * 0.5 + 3} -74Z`, LIME); shape(c, "splash", w * 0.5 + 36, -97, 13, CREAM);
      break;
    }
    case "line": {
      c.beginPath(); p.pts.forEach(([x, y], q) => c[q ? "lineTo" : "moveTo"](x - p.x, p.y - y)); c.strokeStyle = INK; c.lineWidth = 5; c.stroke();
      const hang = [2, 4, 6, 8];
      hang.forEach((q, j) => { const [x, y] = p.pts[q]; at(c, x - p.x, p.y - y + 3, 0.92, Math.sin(t / 700 + j) * 0.05, () => {
        if (p.zone !== "roofs") { inked(c, "M-13 0H13L0 24Z", [CORAL, SUN, TEAL, LIME][(j + i) % 4], 2.6); return; }
        const n = (j + i) % 4;
        if (n === 0) { inked(c, "M-9 0L-26 14L-19 24L-13 19L-17 62H17L13 19L19 24L26 14L9 0Q0 7 -9 0Z", "#fff", 2.8); line(c, "M0 5V24", 2); }
        else inked(c, "M-10 0L-25 11L-18 22L-13 18V42H13V18L18 22L25 11L10 0Q0 8 -10 0Z", [CORAL, TEAL, SUN][n - 1], 2.8);
      }); });
    }
  }
};

/** Street level: road, curb, and palms, carrying on under the whole map. */
const street = (c: C, v: View, t: number) => {
  const half = v.w / 2 / v.k + 120, l = v.x - half, r = v.x + half;
  c.fillStyle = "#D9C49A"; c.fillRect(l, 0, r - l, 900); c.fillStyle = "#5C6F74"; c.fillRect(l, 34, r - l, 120);
  c.fillStyle = "#EFDDB4"; c.fillRect(l, 0, r - l, 14); seg(c, [l, 0, r, 0, l, 34, r, 34, l, 154, r, 154], 3.4);
  for (let x = Math.floor(l / 130) * 130; x < r; x += 130) { c.fillStyle = CREAM; c.fillRect(x, 90, 62, 8); }
  for (let i = Math.floor(l / 420); i * 420 < r; i++) {
    const x = i * 420 + rand(i) * 160;
    if (i % 3 === 0) at(c, x, 0, 1, 0, () => { line(c, "M0 0V-150", 9); line(c, "M0 0V-150", 4, SLATE); inked(c, "M-22 -150H22L15 -128H-15Z", SUN); });
    else at(c, x, 0, 1.25, 0, () => { inked(c, "M-4 0Q2 -50 0 -98H9Q12 -50 9 0Z", "#8F5A2E"); for (const a of [-160, -125, -55, -20, 20, 160]) at(c, 4, -98, 1, a * Math.PI / 180 + Math.sin(t / 1500 + i) * 0.02, () => inked(c, "M0 0Q24 -18 50 4Q24 0 0 6Z", TEAL, 2.8)); });
  }
};

/** The signs in view. When two would collide, the one you're closer to stays. */
const signs = (c: C, v: View, hints: Climb["hints"], ar: boolean) => {
  c.font = `800 21px ${ar ? "'Almarai'" : "'Outfit'"}, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.direction = ar ? "rtl" : "ltr";
  const half = v.w / 2 / v.k, up = v.h / 2 / v.k + 40, put: { x: number; y: number; w: number }[] = [];
  for (const h of hints.filter(h => Math.abs(h.x - v.x) < half + 60 && Math.abs(h.y - v.y) < up).sort((a, b) => Math.abs(a.x - v.x) - Math.abs(b.x - v.x))) {
    const text = ar ? h.ar : h.en, w = c.measureText(text).width + 36;
    // Slides along to stay clear of the screen's edge and of the buttons down the right side.
    const lo = v.x - half + w / 2 + 40 / v.k, hi = v.x + half - w / 2 - 96 / v.k, x = hi > lo ? Math.max(lo, Math.min(hi, h.x)) : h.x;
    if (put.some(q => Math.abs(q.x - x) < (q.w + w) / 2 + 12 && Math.abs(q.y - h.y) < 56)) continue;
    put.push({ x, y: h.y, w });
    c.save(); c.translate(x, -h.y); c.rotate(-0.025);
    box(c, -w / 2 + 4, -15, w, 42, INK, 12, 0); box(c, -w / 2, -20, w, 42, CREAM, 12);
    c.fillStyle = INK; c.fillText(text, 0, 2); c.restore();
  }
};

/** The course around the camera. */
export const drawCourse = (c: C, v: View, climb: Climb, me: Mover | null, ms: number, ar: boolean) => {
  c.save(); c.translate(v.w / 2, v.h / 2); c.scale(v.k, v.k); c.translate(-v.x, v.y);
  const halfW = v.w / 2 / v.k, halfH = v.h / 2 / v.k;
  const seen = climb.pieces.map((p, i) => ({ p, i })).filter(({ p }) => p.x < v.x + halfW + 130 && p.x + p.w > v.x - halfW - 130 && p.y - (p.solid ? p.h : 420) < v.y + halfH && p.y > v.y - halfH - 420 && p.y - (p.solid ? p.h : 0) < v.y + halfH + 130);
  const place = (p: Piece, i: number, draw: () => void) => {
    const o = offsetAt(p, ms), at0 = me?.broken.get(i);
    c.save(); c.translate(p.x + o.x, -(p.y + o.y));
    if (at0 !== undefined) {
      const age = ms - at0;
      if (me && isGone(me, i, ms)) { const k = (age - CRUMBLE_MS) / 500; if (k > 1) { c.restore(); return; } c.translate(0, 260 * k * k); c.rotate(k * 0.35); c.globalAlpha = 1 - k; }
      else if (age < CRUMBLE_MS) c.translate(Math.sin(ms / 18) * 2.6, 0);
    }
    draw(); c.restore();
  };
  if (v.y - halfH < 40) street(c, v, ms);
  for (const { p, i } of seen) place(p, i, () => back(c, p, i));
  for (const w of climb.winds) {
    if (w.x > v.x + halfW || w.x + w.w < v.x - halfW || w.y > v.y + halfH || w.y + w.h < v.y - halfH) continue;
    const g = c.createLinearGradient(0, -w.y, 0, -(w.y + w.h)); g.addColorStop(0, "rgba(255,248,230,.5)"); g.addColorStop(1, "rgba(255,248,230,0)");
    c.fillStyle = g; c.fillRect(w.x + 6, -(w.y + w.h), w.w - 12, w.h);
    for (let q = 0; q < 7; q++) { const k = ((ms / 1500 + q / 7) % 1), x = w.x + 20 + ((q * 37) % (w.w - 40)), y = -(w.y + k * w.h); c.globalAlpha = Math.sin(k * Math.PI) * 0.9; c.save(); c.translate(x, y); line(c, "M0 0Q8 -14 0 -28T0 -56", 4.5, CREAM); c.restore(); }
    c.globalAlpha = 1;
  }
  for (const { p, i } of seen) place(p, i, () => {
    const [a, b] = p.pts;
    if (p.pts.length === 2 && a[1] !== b[1]) { c.translate(a[0] - p.x, p.y - a[1]); c.rotate(-Math.atan2(b[1] - a[1], b[0] - a[0])); front(c, { ...p, w: Math.hypot(b[0] - a[0], b[1] - a[1]) }, i, ms); }
    else front(c, p, i, ms);
  });
  signs(c, v, climb.hints, ar);
  c.restore();
};

// ── the climbers ────────────────────────────────────────────────────────────

/** One stubby leg, hanging from the hip at (0, 0): narrow at the top, a round foot. */
const LEG = "M-5.5 -7Q-7 2 -9 8Q-12.5 20 -1 20H3Q14.5 20 11 8Q8 1 6.5 -7Z";
const darker = new Map<string, string>();
const legColor = (hex: string) => { let d = darker.get(hex); if (!d) darker.set(hex, d = hex.startsWith("#") && hex.length === 7 ? mix(hex, INK, 0.38) : SLATE); return d; };
/** Radians of leg swing per world unit covered: the legs keep up with the ground at any speed. */
const STRIDE = 0.025;
/**
 * A buddy with its feet at (x, y) on screen, `s` pixels per world unit. The legs come out
 * from under the body and scissor: apart, together, apart. The body rides up as they
 * open and down as they close. In the air they start together and spread as it floats.
 * The face is the student's own and never changes.
 */
export const drawClimber = (
  c: C, x: number, y: number, s: number, look: Look,
  o: { t: number; vx?: number; vy?: number; /** World x, which drives the legs. */ run?: number; air?: boolean; face?: 1 | -1; frozen?: boolean; wall?: number; alpha?: number; /** Milliseconds since landing. */ landed?: number },
) => {
  const vx = o.vx ?? 0, vy = o.vy ?? 0, f = o.face ?? 1, color = o.frozen ? "#B9CDD2" : look.color;
  const pace = o.air ? 0 : Math.min(1, Math.abs(vx) / 260), swing = Math.sin((o.run ?? 0) * STRIDE), open = Math.abs(swing) * pace;
  const hit = !o.air && o.landed !== undefined && o.landed < 190 ? Math.sin((o.landed / 190) * Math.PI) : 0;
  // Angles of the back and the front leg from straight down.
  const spread = o.air ? 0.16 + 0.8 * Math.max(0, Math.min(1, (620 - vy) / 620)) : 0;
  const a = o.air ? spread : swing * 0.82 * pace + hit * 0.3, b = o.air ? spread * 0.92 : a;
  const hip = 9 - pace * 3, lift = open * 5 - hit * 8, squash = o.air ? 1 + Math.max(-0.05, Math.min(0.09, vy / 9000)) : 1 - hit * 0.16;

  c.save(); c.translate(x, y); c.scale(s, s); if (o.alpha !== undefined) c.globalAlpha *= o.alpha;
  if (!o.air) oval(c, 0, 0, 23 + open * 5, 4.5, "rgba(20,40,45,.2)");
  c.save(); c.scale(f, 1);
  // A swinging leg's foot arcs up by itself; standing, both feet are flat on the ground.
  const leg = (side: 1 | -1, turn: number) => { c.save(); c.translate(side * hip, -20 - lift * 0.8); c.rotate(-side * turn); if (hit) c.scale(1, 1 - hit * 0.28); inked(c, LEG, legColor(color), 3); c.restore(); };
  leg(-1, a); leg(1, b);
  c.restore();
  c.translate(0, -39 - lift); c.rotate(o.wall ? -o.wall * 0.16 : (vx / 430) * (o.air ? 0.12 : 0.07)); c.scale(1 / squash, squash);
  drawAvatar(c, 0, 0, 27, look.name, color, look.face, { stroke: INK, lineWidth: 3 });
  if (o.frozen) shape(c, "splash", 24, -26, 8, SUN, 2);
  c.restore();
};
export const drawName = (c: C, x: number, y: number, name: string, size = 12) => {
  c.font = `800 ${size}px 'Almarai', 'Outfit', sans-serif`; c.textAlign = "center"; c.textBaseline = "alphabetic"; c.lineWidth = size * 0.34; c.strokeStyle = INK; c.fillStyle = CREAM;
  c.strokeText(name, x, y); c.fillText(name, x, y);
};
/** A named block on the projector. */
export const drawBlock = (c: C, x: number, y: number, w: number, h: number, n: number, name: string) => {
  box(c, x - w / 2, y, w, h, ["#D9A066", RED, "#8F5A2E", STEEL, TEAL][n % 5], 5); shade(c, x - w / 2 + 2, y + h * 0.6, w - 4, h * 0.36);
  c.save(); c.beginPath(); c.rect(x - w / 2 + 2, y, w - 4, h); c.clip();
  // Long names shrink to fit, down to a size that still reads from the back of the room.
  c.font = `800 ${h * 0.6}px 'Almarai', 'Outfit', sans-serif`; const size = h * 0.6 * Math.max(0.68, Math.min(1, (w - 12) / c.measureText(name).width));
  drawName(c, x, y + h * 0.5 + size * 0.36, name, size); c.restore();
};
export const drawDust = (c: C, x: number, y: number, s: number, k: number, up: boolean) => {
  c.save(); c.globalAlpha = 1 - k;
  for (let i = 0; i < 5; i++) oval(c, x + (i - 2) * (9 + k * 15) * s, y - (up ? k * 6 : Math.sin(k * 2) * 9 + (i % 2) * 5) * s, (6 - k * 2.5) * s, (6 - k * 2.5) * s, CREAM, 2 * s);
  c.restore();
};
export const PLAYER_MID = WORLD.playerW / 2;
