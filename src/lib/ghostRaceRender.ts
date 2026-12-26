// The road of Ghost Race (rules in ghostRace.ts), drawn on a canvas: a desert
// road seen from behind the truck. Flat ground, one vanishing line: a point `x`
// meters to the side and `z` meters from the camera lands at
//   y = hz + (ty - hz) * TRUCK_Z / z      scale = view.p * TRUCK_Z / z
// so the player's truck, at TRUCK_Z, always stands on `ty`. The game moves `hz`
// and `ty` to keep the road clear of the question and the answers.

import { drawAvatar, shapeForName } from "@/lib/avatarCanvas";
import { BUDDY_SHAPES, type BuddyShape } from "@/components/site/buddyShapes";

export const TRUCK_Z = 8;
/** Where the gates wait for an answer, in meters ahead of the truck. */
export const HOLD = 5;
/** One gate's width in meters. */
export const LANE = 2.46;
/** Meters on the road for one mark of the race. */
export const MARK = 9;

const INK = "#14282D", CREAM = "#FFF8E6", CORAL = "#E8794A", LIME = "#A9CB1E", TEAL = "#0E7C7B", SLATE = "#2B3F45", SUN = "#F5C64E";
const BODY = "'Almarai', sans-serif";

export type View = { w: number; h: number; hz: number; ty: number; p: number };
export type Look = { name: string; color: string; face: HTMLImageElement | null };
export type Ghost = { id: string; label: string; look: Look; x: number; rel: number };
export type Gates = { g: number; labels: string[] | null; right: number | null };
export type Puff = { x: number; y: number; r: number; vx: number; vy: number; life: number };
export type Scene = {
  dist: number; x: number; lean: number; sink: number; bounce: number; turbo: number;
  truck: string; me: Look; label: string;
  ghosts: Ghost[]; gates: Gates | null; arch: { g: number; text: string } | null; puffs: Puff[];
};

export const GATE_STYLE: { bg: string; fg: string; shape: BuddyShape }[] = [
  { bg: TEAL, fg: "#FFFFFF", shape: "splash" },
  { bg: CORAL, fg: INK, shape: "heart" },
  { bg: LIME, fg: INK, shape: "pinwheel" },
  { bg: SLATE, fg: "#FFFFFF", shape: "bows" },
];

const cache = new Map<string, Path2D>();
const P = (d: string) => { let p = cache.get(d); if (!p) cache.set(d, p = new Path2D(d)); return p; };
type C = CanvasRenderingContext2D;
const fill = (c: C, d: string, color: string) => { c.fillStyle = color; c.fill(P(d)); };
const inked = (c: C, d: string, color: string | null, w: number) => {
  if (color) fill(c, d, color);
  c.strokeStyle = INK; c.lineWidth = w; c.stroke(P(d));
};

// ── the camera ──────────────────────────────────────────────────────────────

const A = 7, K = 0.022;
const bend = (d: number) => A * Math.sin(K * d) + 3 * Math.sin(K * 2.3 * d + 1);
const heading = (d: number) => A * K * Math.cos(K * d) + 3 * K * 2.3 * Math.cos(K * 2.3 * d + 1);
const rand = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

const camera = (v: View, s: Pick<Scene, "dist" | "x">) => {
  const here = bend(s.dist), turn = heading(s.dist), cam = s.x * 0.72;
  return (x: number, z: number) => {
    const k = TRUCK_Z / z, ahead = z - TRUCK_Z;
    const s1 = v.p * k;
    return { x: v.w / 2 + (x - cam + bend(s.dist + ahead) - here - turn * ahead) * s1, y: v.hz + (v.ty - v.hz) * k, s: s1 };
  };
};

/** Where each gate's sign is on the screen, for tapping it. */
export const gateRects = (v: View, s: Scene) => {
  if (!s.gates) return [];
  const at = camera(v, s)(0, TRUCK_Z + s.gates.g), u = at.s / 37;
  return [0, 1, 2, 3].map(i => ({ x: at.x + (i - 2) * 91 * u, y: at.y - 126 * u, w: 91 * u, h: 130 * u }));
};

// ── things on the road ──────────────────────────────────────────────────────

const PALM_LEAF = "M0 0Q24 -18 50 4Q24 0 0 6Z";
const palm = (c: C, sway: number) => {
  inked(c, "M-6 0Q0 -40 -3 -78L5 -78Q9 -38 7 0Z", "#8F5A2E", 3);
  for (const a of [-160, -125, -55, -20, 20, 200]) {
    c.save(); c.translate(1, -78); c.rotate((a + sway) * Math.PI / 180); inked(c, PALM_LEAF, TEAL, 2.6); c.restore();
  }
};
const camelSign = (c: C) => {
  inked(c, "M-3 0V-58H3V0Z", SLATE, 2.4);
  inked(c, "M0 -112L34 -54H-34Z", CREAM, 3);
  c.strokeStyle = CORAL; c.lineWidth = 4; c.stroke(P("M0 -103L26 -58H-26Z"));
  fill(c, "M-15 -61V-71Q-15 -77 -9 -77Q-5 -87 0 -77Q4 -86 8 -76L13 -78V-86Q13 -89 17 -89L21 -86L17 -84V-75Q15 -70 10 -70V-61H7V-69H-9L-11 -61Z", INK);
};
const prop = (c: C, n: number, time: number) => {
  const r = rand(n + 0.5);
  if (r < 0.4) palm(c, Math.sin(time / 900 + n) * 3);
  else if (r < 0.72) { inked(c, "M-120 4Q-70 -62 -8 -50Q60 -86 128 4Z", "#E2AC66", 3); fill(c, "M-118 3Q-70 -60 -8 -49Q-40 -26 -52 3Z", "#CF9550"); }
  else if (r < 0.86) { inked(c, "M-26 2L-20 -18L-4 -26L14 -20L27 2Z", "#B97F42", 3); fill(c, "M-4 -25L13 -19L25 1H6Z", "#9C6834"); }
  else if (r < 0.95) for (const a of [-38, -12, 14, 40]) { c.save(); c.rotate(a * Math.PI / 180); inked(c, "M-5 0Q-7 -20 0 -34Q7 -20 5 0Z", "#8FAE18", 2.4); c.restore(); }
  else camelSign(c);
};

const label = (c: C, text: string, x: number, y: number, size: number, max: number, color: string, weight = 800) => {
  c.font = `${weight} ${size}px ${BODY}`;
  c.textAlign = "center"; c.fillStyle = color; c.direction = /[؀-ۿ]/.test(text) ? "rtl" : "ltr";
  const w = c.measureText(text).width;
  if (w > max) c.font = `${weight} ${size * max / w}px ${BODY}`;
  c.fillText(text, x, y);
};

/** A pickup from behind with its driver riding in the bed: 132 wide, standing on y = 48. */
const truck = (c: C, color: string, who: Look, name: string, o: { ghost?: boolean; wave: number }) => {
  const g = o.ghost;
  c.save(); c.translate(48, -40); c.rotate(o.wave * 0.05);
  c.strokeStyle = INK; c.lineWidth = 3; c.stroke(P("M-2 0Q10 -46 2 -88"));
  inked(c, `M2 -88Q${18 + o.wave * 3} ${-92 + o.wave * 5} 46 ${-78 + o.wave * 6}Q${24 + o.wave * 2} -66 8 -58Z`, CORAL, 3);
  c.restore();
  for (const x of [-62, 38]) { c.beginPath(); c.roundRect(x, 14, 24, 34, 7); c.fillStyle = INK; c.fill(); }
  inked(c, "M-44 -8L-37 -52Q-35 -60 -26 -60H26Q35 -60 37 -52L44 -8Z", color, 3.6);
  inked(c, "M-33 -14L-28 -47H28L33 -14Z", g ? "#D8CDB4" : SLATE, 2.6);
  if (who.name) drawAvatar(c, 0, -42, 38, who.name, g ? CREAM : who.color, who.face, { stroke: INK, lineWidth: 2.8 });
  inked(c, "M-58 -12H58Q63 -12 63 -6V28Q63 34 57 34H-57Q-63 34 -63 28V-6Q-63 -12 -58 -12Z", color, 3.6);
  c.strokeStyle = INK; c.lineWidth = 2.4; c.stroke(P("M-42 -3H42V18H-42Z"));
  for (const x of [-60, 48]) { c.beginPath(); c.roundRect(x, -4, 12, 20, 3); c.fillStyle = g ? "#E8D9B8" : "#C8402F"; c.fill(); c.lineWidth = 2.2; c.stroke(); }
  label(c, name, 0, 13, 16, 78, INK);
  c.beginPath(); c.roundRect(-66, 27, 132, 9, 4); c.fillStyle = g ? "#D8CDB4" : SLATE; c.fill(); c.lineWidth = 2.4; c.stroke();
};

// A ghost is see-through as a whole, so each is drawn once off screen and then faded.
const sprites = new Map<string, HTMLCanvasElement>();
export const forgetSprites = () => sprites.clear();
const SPR = 2.4;
const ghostSprite = (gh: Ghost) => {
  const key = `${gh.id}|${gh.look.face?.complete ? 1 : 0}`;
  let s = sprites.get(key);
  if (!s) {
    s = document.createElement("canvas");
    s.width = 220 * SPR; s.height = 200 * SPR;
    const c = s.getContext("2d")!;
    c.scale(SPR, SPR); c.translate(100, 142); c.lineJoin = c.lineCap = "round";
    truck(c, CREAM, gh.look, gh.label, { ghost: true, wave: 0.4 });
    sprites.set(key, s);
  }
  return s;
};

const SIGN = "M0 -124L45.5 -132L91 -124L88 -54L45.5 -60L3 -54Z";
const gates = (c: C, g: Gates) => {
  for (let i = 0; i < 4; i++) {
    const a = GATE_STYLE[i], x = (i - 2) * 91;
    c.save(); c.translate(x, 0);
    c.globalAlpha *= g.right !== null && g.right !== i ? 0.45 : 1;
    for (const px of [6, 85]) { c.strokeStyle = INK; c.lineWidth = 11; c.stroke(P(`M${px} 0V-110`)); c.strokeStyle = SUN; c.lineWidth = 5; c.stroke(P(`M${px} 0V-110`)); }
    inked(c, SIGN, a.bg, 3.2);
    const s = BUDDY_SHAPES[a.shape], big = !g.labels;
    c.save(); c.translate(45.5, big ? -94 : -110); c.scale(big ? 21 : 9, big ? 21 : 9); c.globalAlpha *= 0.8; fill(c, s.d, a.fg); c.restore();
    if (g.labels) label(c, g.labels[i] ?? "", 45.5, -70, 27, 78, a.fg);
    c.restore();
  }
};

const arch = (c: C, text: string) => {
  for (const x of [-155, 155]) { c.strokeStyle = INK; c.lineWidth = 17; c.stroke(P(`M${x} 0V-208`)); c.strokeStyle = CORAL; c.lineWidth = 10; c.stroke(P(`M${x} 0V-208`)); }
  const banner = "M-173 -232L0 -244L173 -232L169 -158L0 -168L-169 -158Z";
  fill(c, banner, CREAM);
  c.save(); c.clip(P(banner));
  c.fillStyle = INK;
  for (let i = 0; i < 18; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) c.fillRect(-173 + i * 19.7, -233 + j * 9 - (9 - Math.abs(i - 9)) * 1.25, 19.7, 9);
  c.restore();
  inked(c, banner, null, 3.6);
  c.font = `34px ${/[؀-ۿ]/.test(text) ? "'ArslanWessam', " : "'Outfit', "}${BODY}`;
  c.textAlign = "center"; c.fillStyle = INK; c.fillText(text, 0, -179);
};

// ── the picture ─────────────────────────────────────────────────────────────

const ROAD = 3.4;

export const drawRace = (c: C, v: View, s: Scene, time: number) => {
  const at = camera(v, s);
  c.lineJoin = c.lineCap = "round";

  // sky, sun, far dunes
  const sky = c.createLinearGradient(0, 0, 0, v.hz + 40);
  sky.addColorStop(0, "#C9523B"); sky.addColorStop(0.55, "#E8794A"); sky.addColorStop(1, SUN);
  c.fillStyle = sky; c.fillRect(0, 0, v.w, v.hz + 60);
  const turn = heading(s.dist) * v.p * 6;
  c.beginPath(); c.arc(v.w * 0.71 - turn * 0.25, v.hz - 40, 56, 0, 7); c.fillStyle = "#FFF1C4"; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
  const ridge = (step: number, low: number, high: number, shift: number, color: string) => {
    const from = Math.floor((-20 + shift) / step);
    c.beginPath(); c.moveTo(-20, v.hz + 80);
    for (let i = from; i * step - shift < v.w + step; i++) {
      const x = i * step - shift;
      c.lineTo(x, v.hz - low + rand(i) * 8);
      c.quadraticCurveTo(x + step * 0.5, v.hz - high * (0.75 + rand(i + 0.3) * 0.5), x + step, v.hz - low + rand(i + 1) * 8);
    }
    c.lineTo(v.w + 20, v.hz + 80); c.closePath(); c.fillStyle = color; c.fill(); c.stroke();
  };
  ridge(136, 12, 66, turn * 0.5, "#B9522A");
  ridge(310, -4, 34, turn, "#DDA45C");
  c.fillStyle = "#F0C27A"; c.fillRect(0, v.hz + 4, v.w, v.h);
  c.beginPath(); c.moveTo(-5, v.hz + 4); c.lineTo(v.w + 5, v.hz + 4); c.stroke();

  // sweeps of darker sand, then the road: all sliding toward us
  const near = Math.max(1.5, TRUCK_Z * (v.ty - v.hz) / (v.h + 60 - v.hz)), far = 260;
  const strip = (l: number, r: number, z0: number, z1: number, color: string, line = 0) => {
    const n = Math.max(2, Math.ceil(Math.log(z1 / z0) * 14));
    const L: { x: number; y: number }[] = [], R: { x: number; y: number }[] = [];
    for (let i = 0; i <= n; i++) { const z = z0 * Math.pow(z1 / z0, i / n); L.push(at(l, z)); R.push(at(r, z)); }
    c.beginPath(); L.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); R.reverse().forEach(q => c.lineTo(q.x, q.y)); c.closePath();
    c.fillStyle = color; c.fill();
    if (line) for (const side of [L, R]) { c.beginPath(); side.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.lineWidth = line; c.strokeStyle = INK; c.stroke(); }
  };
  const slices = (step: number, len: number, to: number, l: number, r: number, color: string) => {
    for (let n = Math.floor((s.dist + to) / step); n * step + len > s.dist + near - TRUCK_Z; n--) {
      const z0 = Math.max(near, n * step - s.dist + TRUCK_Z), z1 = n * step + len - s.dist + TRUCK_Z;
      if (z1 > z0) strip(l, r, z0, z1, color);
    }
  };
  slices(26, 12, 110, -60, -ROAD, "#EAB96D"); slices(26, 12, 110, ROAD, 60, "#EAB96D");
  strip(-ROAD, ROAD, near, far, "#D9A25F", 3);
  slices(7, 3.2, 60, -ROAD + 0.12, ROAD - 0.12, "#D0974F");
  strip(-1.36, -0.92, near, far, "#B97F42"); strip(0.92, 1.36, near, far, "#B97F42");

  // everything standing on the ground, far to near
  const list: { z: number; draw: () => void }[] = [];
  const stand = (x: number, z: number, unit: number, draw: () => void) => list.push({ z, draw: () => {
    const q = at(x, z), u = q.s / unit;
    c.save(); c.translate(q.x, q.y); c.scale(u, u);
    c.globalAlpha = Math.min(1, Math.max(0, (z - near) / 1.2), (190 - z) / 30);
    draw(); c.restore();
  } });
  for (let n = Math.ceil((s.dist + near - TRUCK_Z) / 6.5); n * 6.5 < s.dist + 175; n++) {
    const side = rand(n + 0.2) < 0.5 ? -1 : 1, r = rand(n + 0.5), wide = r >= 0.4 && r < 0.72;
    stand(side * (wide ? 8 + rand(n) * 9 : 5.9 + rand(n) * 7), n * 6.5 - s.dist + TRUCK_Z, 34, () => prop(c, n, time));
  }
  for (const gh of s.ghosts) {
    const z = TRUCK_Z + gh.rel * MARK;
    if (z < near + 0.2 || z > 150) continue;
    stand(gh.x, z, 60, () => {
      c.globalAlpha *= 0.66; c.translate(0, -44 + Math.sin(time / 90 + gh.x * 9) * 0.8);
      c.drawImage(ghostSprite(gh), -100, -142, 220, 200);
    });
  }
  if (s.gates && TRUCK_Z + s.gates.g > near) { const g = s.gates; stand(0, TRUCK_Z + g.g, 37, () => gates(c, g)); }
  if (s.arch) { const a = s.arch; stand(0, TRUCK_Z + a.g, 37, () => arch(c, a.text)); }
  list.push({ z: TRUCK_Z, draw: () => {
    const q = at(s.x, TRUCK_Z), u = v.p / 60;
    for (const p of s.puffs) puff(c, p, v.p / 60);
    c.save(); c.translate(q.x, q.y); c.scale(u, u);
    if (s.sink < 0.3) { c.fillStyle = "rgba(20,40,45,.25)"; c.beginPath(); c.ellipse(0, 1, 74, 11, 0, 0, 7); c.fill(); }
    c.save();
    if (s.sink > 0) { c.beginPath(); c.rect(-300, -400, 600, 400 + 4); c.clip(); }
    c.translate(0, -44 + s.sink * 26 + s.bounce); c.rotate(s.lean);
    if (s.turbo > 0.05) for (const x of [-34, 34]) {
      const l = s.turbo * (62 + 12 * Math.sin(time / 28 + x));
      inked(c, `M${x - 15} 34L${x - 19} ${34 + l}L${x - 4} ${34 + l * 0.76}L${x + 5} ${34 + l * 1.18}L${x + 15} 34Z`, SUN, 3);
      fill(c, `M${x - 7} 36L${x - 6} ${34 + l * 0.55}L${x + 7} 36Z`, CORAL);
    }
    truck(c, s.truck, s.me, s.label, { wave: Math.sin(time / 130) * (0.5 + s.turbo) });
    c.restore();
    if (s.sink > 0) {
      c.globalAlpha = Math.min(1, s.sink * 1.6);
      inked(c, "M-112 8Q-86 -22 -50 -12Q-14 -34 22 -14Q64 -30 112 8Q40 20 -112 8Z", "#E2AC66", 3);
      fill(c, "M-108 7Q-84 -20 -50 -11Q-66 0 -70 9Z", "#CF9550");
    }
    c.restore();
  } });
  list.sort((a, b) => b.z - a.z).forEach(o => o.draw());

  if (s.turbo > 0.05) {
    c.save(); c.globalAlpha = Math.min(0.85, s.turbo); c.strokeStyle = CREAM;
    const cx = v.w / 2, cy = v.hz + (v.ty - v.hz) * 0.45, reach = Math.hypot(v.w, v.h) / 2;
    for (let i = 0; i < 20; i++) {
      const a = i * 0.314 + 0.1, q = ((time / 260 + rand(i)) % 1), r0 = reach * (0.55 + 0.5 * q), r1 = r0 + 50 + 90 * q;
      c.lineWidth = 3 + (i % 3) * 2.5;
      c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.stroke();
    }
    c.restore();
  }
};

const puff = (c: C, p: Puff, u: number) => {
  c.save(); c.globalAlpha = Math.min(1, p.life * 2.2);
  c.beginPath(); c.arc(p.x, p.y, Math.max(1, p.r * u), 0, 7); c.fillStyle = "#FBE3B4"; c.fill();
  c.strokeStyle = INK; c.lineWidth = 2.6 * u; c.stroke(); c.restore();
};

/** Where the truck's wheels meet the ground, for throwing up dust. */
export const wheels = (v: View, s: Scene) => { const q = camera(v, s)(s.x, TRUCK_Z), u = v.p / 60; return [{ x: q.x - 50 * u, y: q.y }, { x: q.x + 50 * u, y: q.y }]; };

/** Warm the shapes up so the first frame doesn't stall. */
export const warm = (names: string[]) => names.forEach(n => n && shapeForName(n));
