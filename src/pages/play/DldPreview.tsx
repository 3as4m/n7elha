// DEV-ONLY: Don't Look Down with a made-up quiz and class, no server.
// /join/dld-preview (?min=10 length, ?seed=abc another course, ?y=2000 start that high, ?lang=en,
// ?fly=1 fly over the whole map, ?img=1 questions with pictures, ?assign=1 as homework, ?phase=lobby|finished; ?board=1 the projector, ?n=30 its class)

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import DontLookDownGame, { type DldIO } from "@/pages/play/DontLookDownGame";
import DontLookDownMonitor from "@/pages/teacher/DontLookDownMonitor";
import { buildClimb, climbHeightFor, toMetres } from "@/lib/dontLookDown";
import { drawBackdrop, drawCourse, setupCanvas, skyAt, type View } from "@/lib/dontLookDownRender";
import { NAMES, PICS, QUIZ } from "@/pages/play/WhoPreview";


/** Fly over the whole course: drag or arrows to move, wheel, pinch or the buttons to zoom. */
const Fly = ({ minutes, seed, ar, onPlay, onNew }: { minutes: number; seed: string; ar: boolean; onPlay: (y: number) => void; onNew: () => void }) => {
  const ref = useRef<HTMLCanvasElement>(null), climb = useMemo(() => buildClimb(minutes, seed), [minutes, seed]);
  const cam = useRef({ x: 0, y: 0, k: 0.55 }), touches = useRef(new Map<number, { x: number; y: number }>()), keys = useRef(new Set<string>());
  const [up, setUp] = useState(0);
  const zoom = (by: number) => { cam.current.k = Math.max(0.05, Math.min(1.6, cam.current.k * by)); };
  const all = () => { const el = ref.current!; cam.current = { x: (climb.minX + climb.maxX) / 2, y: climb.summitY / 2 + 60, k: Math.min(el.clientWidth / (climb.maxX - climb.minX + 700), el.clientHeight / (climb.summitY + 900)) }; };
  useEffect(() => { cam.current = { x: climb.startX + 200, y: 420, k: 0.55 }; }, [climb]);
  useEffect(() => {
    const el = ref.current!, wheel = (e: WheelEvent) => {
      e.preventDefault(); const m = cam.current;
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY / 120)); else { m.x += e.deltaX / m.k; m.y -= e.deltaY / m.k; }
    };
    const key = (e: KeyboardEvent) => { if (e.key.startsWith("Arrow")) e.preventDefault(); if (e.type === "keydown") keys.current.add(e.key); else keys.current.delete(e.key); };
    el.addEventListener("wheel", wheel, { passive: false }); window.addEventListener("keydown", key); window.addEventListener("keyup", key);
    // Zoomed far out, every height gets its own sky and the city behind stays out of the way.
    const sky = (c: CanvasRenderingContext2D, v: View) => {
      const g = c.createLinearGradient(0, 0, 0, v.h);
      for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, skyAt((v.y + (v.h / 2 - (i / 12) * v.h) / v.k) / climb.summitY)[1]);
      c.fillStyle = g; c.fillRect(0, 0, v.w, v.h);
    };
    let raf = 0, last = performance.now(), n = 0;
    const frame = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000), m = cam.current, go = (900 * dt) / m.k, K = keys.current; last = t;
      if (K.has("ArrowLeft")) m.x -= go; if (K.has("ArrowRight")) m.x += go; if (K.has("ArrowUp")) m.y += go; if (K.has("ArrowDown")) m.y -= go;
      if (K.has("+") || K.has("=")) zoom(1 + dt * 1.5); if (K.has("-")) zoom(1 - dt * 1.5);
      const { c, w, h } = setupCanvas(el);
      m.x = Math.max(climb.minX - 400, Math.min(climb.maxX + 400, m.x)); m.y = Math.max(0, Math.min(climb.summitY + 300, m.y));
      if (c) { const v: View = { w, h, k: m.k, x: m.x, y: m.y }; if (m.k > 0.3) drawBackdrop(c, v, m.y / climb.summitY); else sky(c, v); drawCourse(c, v, climb, null, Date.now(), ar); }
      if (++n % 8 === 0) setUp(Math.max(0, m.y));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); el.removeEventListener("wheel", wheel); window.removeEventListener("keydown", key); window.removeEventListener("keyup", key); };
  }, [climb, ar]);
  const drag = (e: React.PointerEvent) => {
    const T = touches.current, was = T.get(e.pointerId); if (!was) return;
    const m = cam.current, other = [...T].find(([id]) => id !== e.pointerId)?.[1], share = other ? 2 : 1;
    if (other) zoom(Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)));
    m.x -= (e.clientX - was.x) / m.k / share; m.y += (e.clientY - was.y) / m.k / share;
    T.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const B = "h-12 rounded-full border-[3px] border-[#14282D] px-5 text-[17px] font-extrabold shadow-[4px_4px_0_0_#14282D] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none";
  return (
    <div className="dld fixed inset-0 select-none overflow-hidden" dir={ar ? "rtl" : "ltr"} style={{ color: "#14282D" }}>
      <canvas ref={ref} className="absolute inset-0 h-full w-full cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
        onPointerMove={drag} onPointerUp={e => touches.current.delete(e.pointerId)} onPointerCancel={e => touches.current.delete(e.pointerId)} />
      <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-wrap items-center justify-center gap-3 px-3 [&>button]:pointer-events-auto">
        <button className={B} style={{ background: "#FFF8E6" }} onClick={() => zoom(1 / 1.4)} aria-label={ar ? "تصغير" : "Zoom out"}>-</button>
        <button className={B} style={{ background: "#FFF8E6" }} onClick={() => zoom(1.4)} aria-label={ar ? "تكبير" : "Zoom in"}>+</button>
        <button className={B} style={{ background: "#FFF8E6" }} onClick={all}>{ar ? "الخريطة كلها" : "Whole map"}</button>
        <button className={B} style={{ background: "#F5C64E" }} onClick={onNew}>{ar ? "خريطة ثانية" : "Another map"}</button>
        <button className={B} style={{ background: "#A9CB1E" }} onClick={() => onPlay(up)}>{ar ? "العب من هنا" : "Play from here"} <span dir="auto" className="tabular-nums">{toMetres(up)} {ar ? "م" : "m"}</span></button>
      </div>
    </div>
  );
};

const DldPreview = () => {
  const [sp, setSp] = useSearchParams();
  const lang = sp.get("lang") ?? "ar", minutes = Number(sp.get("min") ?? 10), seed = sp.get("seed") ?? "preview";
  const settings = useMemo(() => ({ mode: "dontlookdown", minutes, lang, assign: sp.get("assign") ? true : undefined }), [minutes, lang, sp]);
  const io = useMemo<DldIO>(() => {
    let me: any = { id: "me", name: "أسامة", correct_answers: 0, total_answers: 0, height_reached: sp.get("phase") === "finished" ? 2400 : 0 };
    const quiz = Array.from({ length: 10 }, (_, i) => (sp.get("img") ? { text: PICS[i % 3][0], img: PICS[i % 3][1], options: PICS[i % 3][2], right: PICS[i % 3][3] } : { text: QUIZ[i][0], img: "", options: QUIZ[i][1], right: QUIZ[i][2] }));
    return {
      session: async () => ({ id: "preview", status: sp.get("phase") ?? "running", settings }),
      questions: async () => quiz.map((q, i) => ({ id: `q${i}`, position: i, text: q.text, options: q.options, image_url: q.img || undefined }) as any),
      me: async () => me, watch: () => () => {}, height: () => {},
      answer: async (q, pick) => {
        await new Promise(r => setTimeout(r, 120));
        const right = quiz[Number(q.slice(1))].right, correct = pick === right;
        me = { ...me, correct_answers: me.correct_answers + +correct, total_answers: me.total_answers + 1 };
        return { correct, correct_index: right, me };
      },
    };
  }, [sp, settings]);

  if (sp.get("board")) {
    const n = Number(sp.get("n") ?? 18), top = climbHeightFor(minutes) * Number(sp.get("up") ?? 0.5);
    const students = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: NAMES[i % NAMES.length], height_reached: Math.round(top * (1 - (i / n) ** 1.3 * 0.75)), avatar_color: i % 7, avatar_face: (i * 5) % 20 }));
    return <DontLookDownMonitor sessionId={seed} demo={{ students }} session={{ id: seed, code: "K7RM", status: "running", started_at: new Date(Date.now() - 138_000).toISOString(), settings }} />;
  }
  const go = (patch: Record<string, string>) => { const q = new URLSearchParams(sp); for (const [k, v] of Object.entries(patch)) if (v) q.set(k, v); else q.delete(k); setSp(q); };
  if (sp.get("fly")) return <Fly minutes={minutes} seed={seed} ar={lang === "ar"} onNew={() => go({ seed: Math.random().toString(36).slice(2, 7) })} onPlay={y => go({ fly: "", y: String(Math.round(y)) })} />;
  return <DontLookDownGame sessionId={seed} studentId="me" io={io} spawnY={Number(sp.get("y") ?? 0) || undefined} />;
};
export default DldPreview;
