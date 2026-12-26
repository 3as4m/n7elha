// ── Ghost Race (سباق الأشباح) ────────────────────────────────────────────────
// The race itself. Rules in src/lib/ghostRace.ts, the road in ghostRaceRender.ts.
//
// Every question is four gates across the road. Short answers are written on the
// gates and you tap one; long answers and questions with a picture get buttons
// under the road, and the gates carry their colors and shapes. The truck coasts
// up to the gates and waits there, so there's always time to read.
//
// The game reaches the server only through `io`, so /join/race-preview can play
// it with a made-up quiz. Where the student is (questions left, race time, marks)
// lives in localStorage: homework gets closed and picked up again.

import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import QuestionImage from "@/components/game/QuestionImage";
import { asStudent, loadQuestions, loadReview, loadRoster, loadSession, newAttempt, sendAnswer, type PhoneQuestion } from "@/lib/studentApi";
import { clock, DIG, DIG_MAX, type Driver, gap, lineUp, PASS, placeAmong, sandFor, THINK_MAX, validRun } from "@/lib/ghostRace";
import { drawRace, forgetSprites, GATE_STYLE, gateRects, HOLD, LANE, type Look, type Scene, type View, wheels } from "@/lib/ghostRaceRender";
import { afterMiss, MAX_TRIES, shuffle } from "@/lib/guessWho";
import { resolveColor, resolveFace } from "@/lib/avatarIdentity";
import { BUDDY_SHAPES } from "@/components/site/buddyShapes";
import { isMuted, playCorrect, playCrystal, playLight, playSand, playSelect, playTurbo, playWrong, primeAudio, setMuted } from "@/lib/sound";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import "@/components/game/ghostRace.css";

const INK = "#14282D", CREAM = "#FFF8E6", LIME = "#A9CB1E", CORAL = "#E8794A", TEAL = "#0E7C7B";
const TRUCKS = ["#F5C64E", "#F08A8A", "#7FB3C4", "#A9CB1E", "#A99BE0"];
const NB = "border-[2.5px] border-[#14282D]";
const PRESS = "shadow-[4px_4px_0_0_#14282D] active:translate-x-[3px] active:translate-y-[3px] active:shadow-[1px_1px_0_0_#14282D] transition-transform";
const LANES = [-2.45, 2.45, -1.9, 2.1, -2.7, 2.6];

type Checked = { correct: boolean; correct_index: number; me?: any };
export type RaceIO = {
  load: () => Promise<{ ar: boolean; me: any; mates: any[]; questions: PhoneQuestion[]; answered: string[] }>;
  answer: (questionId: string, pick: number, attempt: string) => Promise<Checked | null>;
  /** The first race is over: `run` is the race time at each mark. Returns the new row. */
  finish: (run: number[]) => Promise<any>;
};
const serverIO = (sessionId: string): RaceIO => ({
  load: async () => {
    const [s, r, questions, review] = await Promise.all([loadSession(sessionId), loadRoster(sessionId), loadQuestions(sessionId), loadReview(sessionId)]);
    if (!s || !r) throw new Error("not in the game");
    return { ar: s.settings?.lang !== "en", me: r.me, mates: r.students.filter((x: any) => x.id !== r.me.id), questions, answered: review.rows.map(x => x.question_id) };
  },
  answer: (q, pick, attempt) => sendAnswer(sessionId, q, pick, attempt),
  finish: async run => (await asStudent<any>(sessionId, "st_race_finish", { p_run: run }))?.me,
});

/** What survives a reload. `t`: race time when the current question came up. `again`: a rematch, which counts for nothing. */
type Save = { queue: string[]; tries: Record<string, number>; run: number[]; t: number; misses: number; again: boolean; first: number[] | null; truck: number; begun: boolean };
type Phase = "load" | "ready" | "count" | "question" | "pass" | "sand" | "arrive" | "end";

const places = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
const placeText = (n: number, ar: boolean) => ar ? `المركز ${places[n - 1] ?? n}!`
  : `You came ${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}!`;
const seconds = (ms: number, ar: boolean) => {
  const n = Math.max(1, Math.round(ms / 1000));
  if (n >= 60) return clock(ms) + (ar ? " دقيقة" : " min");
  return ar ? (n === 1 ? "ثانية" : n === 2 ? "ثانيتين" : n <= 10 ? `${n} ثواني` : `${n} ثانية`) : `${n} second${n > 1 ? "s" : ""}`;
};
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const faceImage = (name: string, face: number | null) => { const i = new Image(); i.src = resolveFace(name, face); return i; };

/** What the drawing loop works on, sixty times a second, outside React. */
type Sim = {
  phase: Phase; t: number; think: number; since: number; speed: number; to: number; pick: number | null; waiting: boolean;
  sand: number; dug: number; ok: boolean; rel: Map<string, number>; spit: number;
};

export const GhostRaceGame = ({ sessionId, studentId, onDone, io: givenIO }: {
  sessionId: string; studentId: string; onDone: () => void; io?: RaceIO;
}) => {
  const io = useMemo(() => givenIO ?? serverIO(sessionId), [givenIO, sessionId]);
  const saveKey = `race_${sessionId}_${studentId}`;

  const [ar, setAr] = useState(true);
  const [phase, setPhaseState] = useState<Phase>("load");
  const [, redraw] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [shown, setShown] = useState<PhoneQuestion | null>(null);
  const [count, setCount] = useState(3);
  const [shout, setShout] = useState<{ text: string; n: number } | null>(null);
  const [place, setPlace] = useState(1);
  const [close, setClose] = useState<{ name: string; ahead: boolean } | null>(null); // who to chase, or who's on your tail
  const [dug, setDug] = useState(0);
  const [mute, setMute] = useState(isMuted);
  const [loadTry, setLoadTry] = useState(0);

  const g = useRef<Save>({ queue: [], tries: {}, run: [], t: 0, misses: 0, again: false, first: null, truck: 0, begun: false });
  const data = useRef<{ me: any; mates: any[]; questions: Map<string, PhoneQuestion>; ghosts: Driver[]; looks: Map<string, Look> }>(
    { me: null, mates: [], questions: new Map(), ghosts: [], looks: new Map() });
  const sim = useRef<Sim>({ phase: "load", t: 0, think: 0, since: 0, speed: 0, to: 0, pick: null, waiting: false, sand: 0, dug: 0, ok: false, rel: new Map(), spit: 0 });
  const scene = useRef<Scene>({ dist: 0, x: 0, lean: 0, sink: 0, bounce: 0, turbo: 0, truck: TRUCKS[0], me: { name: "", color: "", face: null }, label: "", ghosts: [], gates: null, arch: null, puffs: [] });
  const view = useRef<View | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLDivElement>(null), bottom = useRef<HTMLDivElement>(null);
  const hits = useRef<(HTMLButtonElement | null)[]>([]);
  const attempt = useRef("");
  const alive = useRef(true);
  const arRef = useRef(true);

  const setPhase = (p: Phase) => { sim.current.phase = p; sim.current.since = 0; setPhaseState(p); };
  const keep = useCallback(() => {
    try { localStorage.setItem(saveKey, JSON.stringify(g.current)); } catch { /* private mode: play on */ }
    redraw(n => n + 1);
  }, [saveKey]);

  // ── opening ───────────────────────────────────────────────────────────────

  const gather = useCallback(() => {
    const d = data.current, s = g.current;
    d.ghosts = lineUp({ seed: `${sessionId}|${studentId}`, mates: d.mates, marks: d.questions.size, ar: arRef.current, self: s.again ? s.first : null });
    d.looks = new Map(d.ghosts.map(o => {
      const name = o.kind === "self" ? d.me.name : o.full, face = o.kind === "self" ? d.me.avatar_face : o.face;
      return [o.id, { name, color: resolveColor(name, o.color), face: faceImage(name, face ?? null) }];
    }));
    sim.current.rel = new Map();
    forgetSprites();
    setPlace(placeAmong(s.run, d.ghosts, s.t));
  }, [sessionId, studentId]);

  /** The first race's result, kept trying until the server has it. */
  const hand = useCallback(async (run: number[]) => {
    for (const wait of [0, 1500, 4000, 9000]) {
      await sleep(wait);
      try { const row = await io.finish(run); if (row) { data.current.me = row; return; } } catch { /* again */ }
    }
  }, [io]);

  useEffect(() => {
    alive.current = true;
    const touch = () => primeAudio();
    window.addEventListener("pointerdown", touch, { once: true });
    let gone = false;
    (async () => {
      const d = await io.load();
      if (gone) return;
      arRef.current = d.ar; setAr(d.ar);
      Object.assign(data.current, { me: d.me, mates: d.mates, questions: new Map(d.questions.map(q => [q.id, q])) });
      const marks = d.questions.length;
      let old: Save | null = null;
      try { old = JSON.parse(localStorage.getItem(saveKey) ?? "null"); } catch { /* start over */ }
      if (old) g.current = { ...g.current, ...old, queue: old.queue.filter(id => data.current.questions.has(id)) };
      const s = g.current;
      if (!s.again) {
        const left = d.questions.map(q => q.id).filter(id => !d.answered.includes(id) && !s.queue.includes(id));
        s.queue = old ? [...s.queue, ...left] : shuffle(left, Math.random);
        // A mark for every question behind us: another phone answered some, or the quiz changed since.
        const behind = Math.max(0, marks - s.queue.length);
        while (s.run.length < behind) s.run.push((s.run.at(-1) ?? 0) + THINK_MAX);
        s.run = s.run.slice(0, behind);
        s.t = Math.max(s.t, s.run.at(-1) ?? 0);
        const done = validRun(d.me.race_run, marks) ? d.me.race_run as number[] : null;
        if (done) { s.run = done; s.queue = []; }
        else if (!s.queue.length && marks) void hand(s.run);
        if (!s.queue.length) s.first = s.run;
      }
      const me = d.me;
      Object.assign(scene.current, { me: { name: me.name, color: resolveColor(me.name, me.avatar_color), face: faceImage(me.name, me.avatar_face ?? null) }, label: d.ar ? "أنت" : "YOU", truck: TRUCKS[s.truck] ?? TRUCKS[0] });
      sim.current.t = s.t;
      gather();
      if (!marks) { onDone(); return; }
      if (s.queue.length) setPhase("ready");
      else { scene.current.arch = { g: HOLD + 1, text: d.ar ? "النهاية" : "FINISH" }; setPhase("end"); }
      redraw(n => n + 1);
    })().catch(() => { if (!gone) setTimeout(() => setLoadTry(n => n + 1), 2000); });
    return () => { gone = true; alive.current = false; window.removeEventListener("pointerdown", touch); };
  }, [io, loadTry]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { document.fonts?.ready.then(forgetSprites); }, []);

  // ── the race ──────────────────────────────────────────────────────────────

  const plain = (q: PhoneQuestion | null) => !!q && !q.image_url && q.options.length === 4 && q.options.every(o => o.length <= 9);

  const ask = () => {
    const s = g.current, q = data.current.questions.get(s.queue[0]);
    if (!q) return arrive();
    s.t = sim.current.t; keep();
    attempt.current = newAttempt();
    Object.assign(sim.current, { think: 0, pick: null, waiting: false, to: 0 });
    scene.current.gates = { g: 62, labels: plain(q) ? q.options : null, right: null };
    setPicked(null); setChecked(null); setShown(q);
    setPhase("question");
  };

  const start = async () => {
    g.current.begun = true; keep();
    setPhase("count");
    for (const n of [3, 2, 1]) { setCount(n); playLight(); await sleep(700); if (!alive.current) return; }
    playLight(true); playTurbo();
    scene.current.turbo = 1; sim.current.speed = 30;
    setShout({ text: ar ? "انطلق!" : "Go!", n: Date.now() });
    ask();
  };

  const answer = async (i: number) => {
    const m = sim.current, s = g.current, id = s.queue[0];
    if (m.phase !== "question" || m.pick !== null || !id) return;
    playSelect();
    m.pick = i; m.waiting = true; m.to = (i - 1.5) * LANE;
    setPicked(i);
    const r = await io.answer(id, i, attempt.current);
    if (!alive.current) return;
    m.waiting = false;
    if (!r) {
      toast.error(ar ? "ما وصلت إجابتك، جرّب مرة ثانية" : "Your answer didn't go through, try again");
      m.pick = null; m.to = 0; setPicked(null);
      return;
    }
    setChecked(r); m.ok = r.correct;
    if (scene.current.gates) scene.current.gates.right = r.correct_index;
    if (r.correct) {
      const before = placeAmong(s.run, data.current.ghosts, m.t), was = new Set(data.current.ghosts.filter(o => gap(s.run, o.run, m.t) > 0).map(o => o.id));
      s.run = [...s.run, Math.round(m.t)]; s.queue = s.queue.slice(1);
      const now = placeAmong(s.run, data.current.ghosts, m.t);
      const passed = data.current.ghosts.filter(o => was.has(o.id) && gap(s.run, o.run, m.t) <= 0);
      const names = passed.sort((a, b) => gap(s.run, b.run, m.t) - gap(s.run, a.run, m.t)).map(o => o.name);
      playCorrect(); playTurbo();
      setPlace(now);
      setShout({ n: Date.now(), text: now < before && names[0]
        ? names.length > 1 ? (ar ? `عدّيت ${names.length === 2 ? "اثنين" : names.length}!` : `Passed ${names.length}!`) : (ar ? `عدّيت ${names[0]}!` : `Passed ${names[0]}!`)
        : (ar ? "صح!" : "Right!") });
    } else playWrong();
    // Saved as if the sand were already behind us, so closing the page is no way out of it.
    s.t = m.t + PASS + (r.correct ? 0 : sandFor(s.misses));
    if (!r.correct) {
      const tries = (s.tries[id] ?? 0) + 1;
      s.tries = { ...s.tries, [id]: tries };
      s.queue = afterMiss(s.queue, tries);
      m.sand = sandFor(s.misses++); m.dug = 0; setDug(0);
      if (tries >= MAX_TRIES) s.run = [...s.run, Math.round(s.t)];
    }
    // The last answer is the end of the race, whether or not they stay for the finish line.
    if (!s.queue.length && !s.again) { s.first = s.run; void hand(s.run); }
    keep();
    setPhase("pass");
  };

  const dig = () => {
    const m = sim.current;
    if (m.phase !== "sand") return;
    playSand();
    scene.current.bounce = -5;
    for (let i = 0; i < 3; i++) dust(1.3);
    if (m.dug < DIG_MAX) { m.dug += DIG; m.sand -= DIG; setDug(m.dug); }
  };

  const arrive = () => {
    const s = g.current;
    keep();
    scene.current.gates = null; scene.current.arch = { g: 70, text: ar ? "النهاية" : "FINISH" };
    setShown(null); setShout(null); sim.current.to = 0;
    setPhase("arrive");
  };

  const again = () => {
    const s = g.current;
    playSelect();
    g.current = { ...s, first: s.first ?? s.run, queue: shuffle([...data.current.questions.keys()], Math.random), tries: {}, run: [], t: 0, misses: 0, again: true, begun: false };
    Object.assign(sim.current, { t: 0, speed: 0 });
    Object.assign(scene.current, { arch: null, gates: null, puffs: [], sink: 0, x: 0 });
    keep(); gather(); setPhase("ready");
  };

  const dust = (size = 1) => {
    const v = view.current; if (!v) return;
    for (const w of wheels(v, scene.current)) scene.current.puffs.push({
      x: w.x + (Math.random() - 0.5) * 16, y: w.y - 4, r: (8 + Math.random() * 14) * size, vx: (w.x > v.w / 2 ? 1 : -1) * (10 + Math.random() * 40), vy: 20 + Math.random() * 60, life: 0.9,
    });
  };

  // One loop moves the world and draws it. It calls the step functions through a ref so it always sees the latest.
  const steps = useRef({ ask, arrive });
  steps.current = { ask, arrive };

  useEffect(() => {
    let raf = 0, last = performance.now();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const cv = canvas.current; if (!cv) return;
      // the clock runs on real time, so a slow phone gets no faster race; only the motion is capped
      const ms = Math.min(400, now - last); last = now;
      const dt = Math.min(50, ms) / 1000, m = sim.current, s = scene.current, d = data.current;

      // the camera makes room for whatever is above and below the road
      const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const a = top.current?.offsetHeight ?? 0, b = bottom.current?.offsetHeight ?? 0, free = Math.max(150, h - a - b);
      const goal = { hz: a + free * 0.17, ty: h - b - free * (b > 30 ? 0.07 : 0.12), p: Math.min(Math.min(w, 560) * 0.154, free * 0.155, 84) };
      const v = view.current ??= { w, h, ...goal };
      const ease = 1 - Math.exp(-dt * 5);
      v.w = w; v.h = h; v.hz += (goal.hz - v.hz) * ease; v.ty += (goal.ty - v.ty) * ease; v.p += (goal.p - v.p) * ease;

      m.since += ms;
      let go = 0; // meters this frame
      const coast = (from: number) => { const next = HOLD + (from - HOLD) * Math.exp(-dt / 0.95); go = from - next; return next; };
      if (m.phase === "question" && s.gates) {
        if (!m.waiting) { if (m.think < THINK_MAX) m.t += Math.min(ms, THINK_MAX - m.think); m.think += ms; }
        s.gates.g = coast(s.gates.g);
      } else if (m.phase === "pass") {
        m.t += ms;
        const rush = m.ok ? 62 : 34;
        m.speed += (rush - m.speed) * (1 - Math.exp(-dt * 4));
        if (!m.ok && m.since > 620) { m.to = (m.pick ?? 0) < 2 ? -4.7 : 4.7; m.speed *= Math.exp(-dt * 7); }
        go = m.speed * dt;
        if (s.gates) { s.gates.g -= go; if (s.gates.g < -7) s.gates = null; }
        if (m.since >= PASS) { if (m.ok) steps.current.ask(); else { s.gates = null; m.speed = 0; setPhase("sand"); } }
      } else if (m.phase === "sand") {
        m.t += ms; m.sand -= ms;
        if ((m.spit += ms) > 330) { m.spit = 0; dust(0.8); }
        if (m.sand <= 0) { m.speed = 12; steps.current.ask(); }
      } else if (m.phase === "arrive" && s.arch) {
        s.arch.g = HOLD + 1 + (s.arch.g - HOLD - 1) * Math.exp(-dt / 0.8);
        go = 0.001; m.speed = 0;
        if (m.since > 2600) { setPlace(placeAmong(g.current.run, d.ghosts, Infinity)); playCrystal(); setPhase("end"); }
      }
      if (m.phase === "arrive") go = Math.max(0, 40 * Math.exp(-m.since / 800)) * dt;
      s.dist += go;
      const v0 = go / Math.max(dt, 0.001);
      const stuck = m.phase === "sand" ? 1 : m.phase === "pass" && !m.ok ? Math.max(0, Math.min(1, (m.since - 800) / 600)) : 0;
      s.sink += (stuck - s.sink) * (1 - Math.exp(-dt * 9));
      const dx = (m.to - s.x) * (1 - Math.exp(-dt * (m.phase === "pass" ? 9 : 3.2)));
      s.x += dx;
      const lean = Math.max(-0.16, Math.min(0.16, dx / Math.max(dt, 0.001) * 0.012)) + s.sink * (s.x < 0 ? -0.15 : 0.15) + (m.phase === "sand" ? Math.sin(now / 38) * 0.012 : 0);
      s.lean += (lean - s.lean) * (1 - Math.exp(-dt * 12));
      s.bounce += ((v0 > 1 ? Math.sin(now / 45) * Math.min(1.6, v0 * 0.05) : Math.sin(now / 60) * 0.35) - s.bounce) * 0.4;
      const boost = m.phase === "pass" && m.ok && m.since < 1300 ? 1 : 0;
      s.turbo += ((calm ? Math.min(boost, 0.4) : boost) - s.turbo) * (1 - Math.exp(-dt * (boost ? 14 : 3)));
      if (v0 > 6 && !stuck && (m.spit += ms) > (boost ? 45 : 120)) { m.spit = 0; dust(boost ? 1.2 : 0.7); }
      s.puffs = s.puffs.filter(p => { p.x += p.vx * dt; p.y += p.vy * dt * (1 + v0 / 30); p.r += 16 * dt; p.life -= dt * 1.7; return p.life > 0; });

      // ghosts slide to where the clock says they are; only the nearest are drawn
      s.ghosts = d.ghosts.map((o, i) => {
        const want = gap(g.current.run, o.run, m.phase === "end" ? Infinity : m.t, i / 4);
        const was = m.rel.get(o.id) ?? want, rel = was + (want - was) * (1 - Math.exp(-dt * 1.5));
        m.rel.set(o.id, rel);
        return { id: o.id, label: o.name, look: d.looks.get(o.id)!, x: LANES[i % LANES.length], rel };
      }).filter(o => o.rel > -1.2 && o.rel < 9).sort((x, y) => Math.abs(x.rel) - Math.abs(y.rel)).slice(0, 6);
      // Two in the same rut would hide each other: the one further off hangs back a truck's length.
      for (const side of [-1, 1]) for (const way of [-1, 1]) {
        let edge = -1;
        for (const o of s.ghosts) if (Math.sign(o.x) === side && (o.rel >= 0 ? 1 : -1) === way) { edge = Math.max(edge + 0.62, Math.abs(o.rel)); o.rel = way * edge; }
      }

      const c = cv.getContext("2d")!;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawRace(c, v, s, now);
      if (m.phase === "question" && s.gates?.labels) gateRects(v, s).forEach((r, i) => {
        const el = hits.current[i]; if (!el) return;
        el.style.transform = `translate(${r.x}px, ${r.y}px)`; el.style.width = `${r.w}px`; el.style.height = `${Math.max(44, r.h)}px`;
      });
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // The number on screen follows ghosts that pull past while you think.
  useEffect(() => {
    if (!["question", "pass", "sand"].includes(phase)) return;
    const look = () => {
      const { ghosts } = data.current, { run } = g.current, { t } = sim.current;
      setPlace(placeAmong(run, ghosts, t));
      if (!run.length) { setClose(null); return; }
      const by = ghosts.map(o => ({ name: o.name, d: gap(run, o.run, t) })), ahead = by.filter(o => o.d > 0).sort((a, b) => a.d - b.d)[0];
      const next = ahead ?? by.sort((a, b) => b.d - a.d)[0];
      setClose(c => (c?.name === next?.name && c?.ahead === !!ahead ? c : next ? { name: next.name, ahead: !!ahead } : null));
    };
    look();
    const t = setInterval(look, 250);
    return () => clearInterval(t);
  }, [phase]);

  // ── drawing it ────────────────────────────────────────────────────────────

  const s = g.current, total = data.current.ghosts.length + 1;
  const onGates = plain(shown);
  const stuck = phase === "sand" || (phase === "pass" && checked && !checked.correct);
  const racing = phase === "question" || phase === "pass" || phase === "sand";
  const rival = phase === "end" ? (() => {
    const mine = s.run.at(-1) ?? 0, ahead = data.current.ghosts.filter(o => o.run.at(-1)! < mine).sort((a, b) => b.run.at(-1)! - a.run.at(-1)!)[0];
    return ahead ? { name: ahead.name, self: ahead.kind === "self", by: mine - ahead.run.at(-1)! } : null;
  })() : null;
  const mates = data.current.ghosts.filter(o => o.kind === "mate").length;
  const outline: CSSProperties = { WebkitTextStroke: `9px ${INK}`, paintOrder: "stroke fill", strokeLinejoin: "round", color: CREAM, fontFamily: "var(--race-hand)" } as CSSProperties;

  return (
    <div className="race-game fixed inset-0 isolate select-none overflow-hidden" lang={ar ? "ar" : "en"} dir="ltr" onPointerDown={dig}
      style={{ background: "#D9A25F", color: INK, touchAction: "manipulation",
        "--race-hand": ar ? "'ArslanWessam', 'Almarai', sans-serif" : "'Outfit', system-ui, sans-serif" } as CSSProperties}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden />

      {phase === "load" && (
        <div className="absolute inset-0 grid place-items-center" style={{ background: CORAL }}>
          <svg viewBox="-1.1 -1.1 2.2 2.2" className="w-16 animate-pulse"><path d={BUDDY_SHAPES.splash.d} fill={LIME} stroke={INK} strokeWidth=".08" /></svg>
        </div>
      )}

      {/* the question, on a strip of paper */}
      {racing && shown && (
        <div ref={top} className="absolute inset-x-0 top-0 z-10 px-3 pt-3">
          <div key={shown.id + attempt.current} className="race-strip relative mx-auto max-w-[520px]">
            <svg viewBox="0 0 400 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
              <path d="M4 6L200 0L397 7L393 95L196 100L2 94Z" fill={INK} transform="translate(5 5)" />
              <path d="M4 6L200 0L397 7L393 95L196 100L2 94Z" fill={CREAM} />
            </svg>
            <div className="relative max-h-[52dvh] overflow-y-auto px-5 py-5">
              {(stuck || (s.tries[shown.id] && phase === "question")) && (
                <p dir="auto" className="mb-1 text-center text-[21px] leading-tight" style={{ fontFamily: "var(--race-hand)", color: "#B9522A" }}>
                  {stuck ? (ar ? "غرزت!" : "Stuck!") : (ar ? "رجع لك هالسؤال!" : "This one's back!")}
                </p>
              )}
              {shown.image_url && <QuestionImage src={shown.image_url} ar={ar} className="mb-2" imgClassName="max-h-[min(27dvh,calc(100dvh-480px))]" />}
              <p dir="auto" className={cn("text-center font-extrabold leading-snug", shown.text.length > 110 ? "text-[15.5px]" : shown.text.length > 60 ? "text-[17.5px]" : "text-[21px]")}>{shown.text}</p>
              {stuck && checked && onGates && (
                <p className="race-pop mt-2 text-center">
                  <span dir="auto" className="inline-block rounded-full px-4 py-1 text-[19px] font-extrabold" style={{ background: GATE_STYLE[checked.correct_index % 4].bg, color: GATE_STYLE[checked.correct_index % 4].fg }}>{shown.options[checked.correct_index]}</span>
                </p>
              )}
            </div>
          </div>
      {phase === "sand" && (
        <p dir="auto" className="race-dig pointer-events-none absolute inset-x-0 top-full pt-4 text-center text-[34px] leading-tight" style={outline}>
          {dug < DIG_MAX ? (ar ? "اضغط بسرعة واحفر!" : "Tap fast to dig out!") : (ar ? "شوي وتطلع" : "Nearly out")}
        </p>
      )}
      {shout && !stuck && (
        <p key={shout.n} dir="auto" className="race-shout pointer-events-none absolute inset-x-2 top-full z-20 pt-3 text-center text-[56px] leading-tight" style={{ ...outline, WebkitTextStroke: `12px ${INK}` } as CSSProperties}>{shout.text}</p>
      )}
        </div>
      )}

      {/* short answers: the gates themselves */}
      {phase === "question" && shown && onGates && shown.options.map((o, i) => (
        <button key={i} ref={el => { hits.current[i] = el; }} onClick={() => answer(i)} disabled={picked !== null} aria-label={o} className="race-gate absolute left-0 top-0 z-10" />
      ))}

      {/* long answers, or a picture above: buttons under the road */}
      {racing && shown && (
        <div ref={bottom} className={cn("absolute inset-x-0 bottom-0 z-10", onGates ? "h-4" : "px-3 pb-4 pt-2")}>
        {/* place in the race, and what's left */}
        <div className="pointer-events-none absolute inset-x-0 bottom-full flex items-end justify-between px-4">
          <div key={place} className="race-pop flex -rotate-3 items-end gap-2">
            <span className="text-[60px] font-bold leading-[.85]" style={{ ...outline, fontFamily: "'Outfit', system-ui, sans-serif" }}>{place}</span>
            <span dir="auto" className="pb-1 text-[15px] font-extrabold" style={{ ...outline, WebkitTextStroke: `6px ${INK}`, fontFamily: "inherit" } as CSSProperties}>{ar ? `من ${total}` : `of ${total}`}</span>
          </div>
          {close && <span key={close.name + close.ahead} dir="auto" className="race-pop pb-1 text-[15px] font-extrabold" style={{ ...outline, WebkitTextStroke: `6px ${INK}`, fontFamily: "inherit" } as CSSProperties}>
            {ar ? `${close.ahead ? "قدامك" : "وراك"} ${close.name}` : `${close.name} is ${close.ahead ? "ahead" : "behind"}`}</span>}
          <span dir="auto" className="pb-1 text-[15px] font-extrabold" style={{ ...outline, WebkitTextStroke: `6px ${INK}`, fontFamily: "inherit" } as CSSProperties}>{ar ? `باقي ${s.queue.length}` : `${s.queue.length} left`}</span>
        </div>
          {!onGates && (
          <div className="mx-auto grid max-w-[520px] grid-cols-2 gap-2.5">
            {shown.options.map((o, i) => {
              const a = GATE_STYLE[i % 4], right = checked?.correct_index === i, mine = picked === i;
              return (
                <button key={i} disabled={picked !== null} onClick={() => answer(i)}
                  className={cn("relative flex min-h-[60px] items-center justify-center rounded-[20px] py-2 pl-3 pr-11 text-center font-extrabold leading-snug transition-all duration-200", o.length > 34 ? "text-[13px]" : "text-[16px]", NB,
                    picked === null ? PRESS : right ? "scale-[1.03] shadow-[4px_4px_0_0_#14282D]" : mine ? "translate-x-[3px] translate-y-[3px]" : "shadow-[4px_4px_0_0_#14282D]")}
                  style={{ background: a.bg, color: a.fg, filter: checked && !right ? "saturate(.35) brightness(.8)" : undefined }}>
                  <svg viewBox="-1.05 -1.05 2.1 2.1" className="absolute right-3 top-1/2 h-6 w-6 -translate-y-1/2" aria-hidden><path d={BUDDY_SHAPES[a.shape].d} fill={a.fg} opacity=".8" /></svg>
                  <span dir="auto">{o}</span>
                </button>
              );
            })}
          </div>)}
        </div>
      )}

      {phase === "count" && (
        <p key={count} className="race-shout pointer-events-none absolute inset-x-0 top-[26%] z-20 text-center text-[130px] font-extrabold leading-none" style={{ ...outline, WebkitTextStroke: `18px ${INK}`, fontFamily: "'Outfit', system-ui, sans-serif" } as CSSProperties}>{count}</p>
      )}

      {/* the starting line */}
      {phase === "ready" && (
        <div className="absolute inset-0 z-10 flex flex-col items-center text-center">
          <div ref={top} className="flex w-full flex-col items-center px-6 pt-[6dvh]">
          <h1 className="race-pop text-[54px] leading-tight" style={{ ...outline, WebkitTextStroke: `11px ${INK}` } as CSSProperties}>{s.again ? (ar ? "جولة ثانية" : "Rematch") : (ar ? "سباق الأشباح" : "Ghost Race")}</h1>
          <p dir="auto" className="mt-2 max-w-[330px] text-[16px] font-extrabold leading-relaxed" style={{ ...outline, WebkitTextStroke: `5px ${INK}`, fontFamily: "inherit" } as CSSProperties}>
            {s.again ? (ar ? "هذي للمتعة. معلّمك وصلته جولتك الأولى، وشبحها معك في الطريق." : "This one's for fun. Your teacher has your first race, and its ghost is on the road with you.")
              : s.run.length ? (ar ? "كمّل من وين ما وقفت." : "Pick up where you left off.")
              : (ar ? "جاوب صح وتنطلق، وإذا غلطت تغرز في الرمل." : "Answer right and you take off. Get it wrong and you're stuck in the sand.")
                + " " + (mates ? (ar ? "السيارات الشفافة زملاؤك اللي لعبوا قبلك." : "The see-through trucks are classmates who raced before you.") : (ar ? "أنت أول واحد من فصلك، والباقين بيلحقونك." : "You're the first from your class. The others will chase you."))}
          </p>
          </div>
          <div ref={bottom} className="mt-auto w-full max-w-[408px] px-6 pb-7">
            <div className="mb-4 flex justify-center gap-3" role="group" aria-label={ar ? "لون سيارتك" : "Your truck's color"}>
              {TRUCKS.map((c, i) => (
                <button key={c} aria-label={`${i + 1}`} aria-pressed={s.truck === i} onClick={() => { playSelect(); s.truck = i; scene.current.truck = c; keep(); }}
                  className={cn("h-11 w-11 rounded-full transition-transform", NB, s.truck === i ? "scale-110 shadow-[3px_3px_0_0_#14282D]" : "scale-[.82]")} style={{ background: c }} />
              ))}
            </div>
            <button onClick={start} className={cn("w-full rounded-full pb-3 pt-2.5 text-[28px] leading-tight", NB, PRESS)} style={{ background: LIME, fontFamily: "var(--race-hand)" }}>{ar ? "يلا" : "Let's go"}</button>
          </div>
        </div>
      )}

      {/* the finish */}
      {phase === "end" && (
        <div className="absolute inset-0 z-10 flex flex-col items-center overflow-hidden text-center">
          {Array.from({ length: 16 }, (_, i) => (
            <svg key={i} viewBox="-1.1 -1.1 2.2 2.2" className="race-confetti absolute top-0 w-6" aria-hidden style={{ left: `${(i * 37 + 4) % 97}%`, animationDelay: `${-(i * 0.41) % 3.2}s`, animationDuration: `${2.8 + (i % 5) * 0.4}s` }}>
              <path d={Object.values(BUDDY_SHAPES)[i % 16].d} fill={[CREAM, LIME, TEAL, "#F5C64E"][i % 4]} stroke={INK} strokeWidth=".16" />
            </svg>
          ))}
          <div ref={top} className="w-full px-4 pt-[7dvh]">
          <h1 dir="auto" className="race-pop relative text-[52px] leading-tight" style={{ ...outline, WebkitTextStroke: `11px ${INK}` } as CSSProperties}>{placeText(place, ar)}</h1>
          <p className="race-pop relative mt-1 text-[34px] font-extrabold tabular-nums leading-tight" style={{ ...outline, WebkitTextStroke: `8px ${INK}`, fontFamily: "'Outfit', system-ui, sans-serif" } as CSSProperties}>{clock(s.run.at(-1) ?? 0)}</p>
          </div>
          <div ref={bottom} className="relative mt-auto w-full max-w-[408px] px-6 pb-6">
            <p dir="auto" className="mb-3 text-[17px] font-extrabold">
              {!rival ? (ar ? "ما أحد سبقك!" : "Nobody beat you!") : rival.self ? (ar ? `أبطأ من أول مرة بـ ${seconds(rival.by, ar)}` : `${seconds(rival.by, ar)} slower than your first run`)
                : (ar ? `بينك وبين ${rival.name} ${seconds(rival.by, ar)}` : `${rival.name} beat you by ${seconds(rival.by, ar)}`)}
            </p>
            <button onClick={again} className={cn("w-full rounded-full pb-3 pt-2.5 text-[26px] leading-tight", NB, PRESS)} style={{ background: LIME, fontFamily: "var(--race-hand)" }}>{ar ? "جولة ثانية" : "Race again"}</button>
            <button onClick={onDone} className={cn("mt-3 w-full rounded-full pb-2.5 pt-2 text-[21px] leading-tight", NB, PRESS)} style={{ background: CREAM, fontFamily: "var(--race-hand)" }}>{ar ? "ترتيب الفصل" : "See the class"}</button>
          </div>
        </div>
      )}

      {(phase === "ready" || phase === "end") && (
        <button onClick={() => { setMuted(!mute); setMute(!mute); }} aria-label={ar ? "الصوت" : "Sound"} className={cn("absolute right-3 top-3 z-20 grid h-11 w-11 place-items-center rounded-full", NB)} style={{ background: CREAM }}>
          {mute ? <VolumeX size={19} strokeWidth={2.6} /> : <Volume2 size={19} strokeWidth={2.6} />}
        </button>
      )}
    </div>
  );
};
export default GhostRaceGame;
