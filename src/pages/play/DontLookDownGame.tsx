// ── Don't Look Down (لا تشوف تحت) ────────────────────────────────────────────
// The phone's screen. The course and its physics are in dontLookDown.ts, the
// drawing in dontLookDownRender.ts. Right answers fill the energy that running and
// jumping spend, a wrong one takes a little; a fall costs the height and nothing else.
//
// The server is only reached through `io`, so /join/dld-preview can play a made-up
// class with the very same screen.

import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Volume2, VolumeX, X } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import QuestionImage from "@/components/game/QuestionImage";
import MissedReview from "@/components/game/MissedReview";
import { BUDDY_SHAPES } from "@/components/site/buddyShapes";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { GATE_STYLE } from "@/lib/ghostRaceRender";
import { resolveColor, resolveFace } from "@/lib/avatarIdentity";
import { isMuted, playBrick, playClack, playCorrect, playGameOver, playSelect, playTurbo, playWrong, primeAudio, setMuted } from "@/lib/sound";
import { buildClimb, type Climb, ENERGY, groundSpawn, move, newMover, toMetres } from "@/lib/dontLookDown";
import { CORAL, CREAM, drawBackdrop, drawClimber, drawCourse, drawDust, drawName, INK, LIME, type Look, PLAYER_MID, setupCanvas, SUN, TEAL, type View, zoomFor } from "@/lib/dontLookDownRender";
import {
  loadQuestions, loadRoster, loadSession, newAttempt, sendAnswer, tellServer, watchRoom, type PhoneQuestion,
} from "@/lib/studentApi";
import "@/components/game/dontLookDown.css";

type Phase = "waiting" | "playing" | "done";
type Peer = { id: string; name: string; x: number; y: number; face: number; air?: boolean; t: number; avatarColor?: number | null; avatarFace?: number | null; look?: Look; sx?: number; sy?: number; vx?: number };
type Answer = { correct: boolean; correct_index: number; me: any };

/** Everything the game asks of the server. */
export type DldIO = {
  session: () => Promise<any>;
  questions: () => Promise<PhoneQuestion[]>;
  me: () => Promise<any>;
  watch: (on: { session: (s: any) => void; me: (m: any) => void }) => () => void;
  answer: (question: string, pick: number, attempt: string) => Promise<Answer | null>;
  height: (h: number) => void;
};
const serverIO = (id: string): DldIO => ({
  session: () => loadSession(id),
  questions: () => loadQuestions(id),
  me: async () => (await loadRoster(id))?.me,
  watch: on => watchRoom(id, { session: on.session, roster: r => { if (r) on.me(r.me); } }),
  answer: (q, pick, attempt) => sendAnswer(id, q, pick, attempt) as Promise<Answer | null>,
  height: h => tellServer(id, "st_height", { p_height: h }),
});

const NB = "border-[3px] border-[#14282D]";
const PRESS = "shadow-[4px_4px_0_0_#14282D] active:translate-x-[3px] active:translate-y-[3px] active:shadow-[1px_1px_0_0_#14282D] transition-[transform,box-shadow] duration-75";
const lookOf = (name: string, color?: number | null, face?: number | null): Look => { const img = new Image(); img.src = resolveFace(name, face); return { name, color: resolveColor(name, color), face: img }; };

const Bolt = ({ className }: { className?: string }) => (
  <svg viewBox="-19 -28 38 56" className={className} aria-hidden><path d="M4 -24L-14 4H-2L-6 24L15 -6H3Z" fill={SUN} stroke={INK} strokeWidth="4" strokeLinejoin="round" /></svg>
);
const DontLookDownGame = ({ sessionId, studentId, io, spawnY }: { sessionId: string; studentId: string; io?: DldIO; /** Preview only: start this high up. */ spawnY?: number }) => {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const api = useMemo(() => io ?? serverIO(sessionId), [io, sessionId]);

  const [session, setSession]     = useState<any>(null);
  const [questions, setQuestions] = useState<PhoneQuestion[]>([]);
  const [me, setMe]               = useState<any>(null);
  const [phase, setPhase]         = useState<Phase>("waiting");
  const [sheet, setSheet]         = useState<"quiz" | null>(null);
  const [currentQ, setCurrentQ]   = useState<PhoneQuestion | null>(null);
  const [picked, setPicked]       = useState<number | null>(null);
  const [checked, setChecked]     = useState<{ correct: boolean; correct_index: number } | null>(null);
  const [qSeed, setQSeed]         = useState(0);
  const [showSummit, setShowSummit] = useState(false);
  const [muted, setMute]          = useState(isMuted());

  // Copies of the physics for the screen, a few times a second, so the 60fps loop
  // never renders React.
  const [hud, setHud] = useState({ energy: ENERGY.start as number, height: 0, up: 0, back: 0, peers: [] as { id: string; up: number; color: string }[] });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const keysRef   = useRef<Set<string>>(new Set());
  const peersRef  = useRef<Record<string, Peer>>({});
  const chanRef   = useRef<any>(null);
  const pickedRef = useRef<number | null>(null);
  // One id per question shown: a retry is counted once, and a late reply can
  // tell that another question is up by now.
  const attemptRef = useRef("");
  const lastQRef  = useRef("");
  const aliveRef  = useRef(true);
  const phaseRef  = useRef<Phase>("waiting");
  const localWriteAtRef = useRef(0);
  const meRef     = useRef<any>(null);
  const summitRef = useRef(false);

  // Everything that changes each frame, outside React.
  const run = useRef({ m: newMover(0, 4), energy: ENERGY.start as number, maxHeight: 0, cam: null as null | { x: number; y: number }, dust: [] as { x: number; y: number; t: number; up: boolean }[], landedAt: 0, next: null as number | null });

  const settings = session?.settings ?? {};
  const climb = useMemo(() => buildClimb(settings.minutes ?? 5, sessionId), [settings.minutes, sessionId]);
  const climbRef = useRef<Climb>(climb);
  climbRef.current = climb;
  const ar   = (settings.lang ?? i18n.language) === "ar";

  const myLook = useMemo(() => lookOf(me?.name ?? "?", me?.avatar_color, me?.avatar_face), [me?.name, me?.avatar_color, me?.avatar_face]);
  const lookRef = useRef(myLook);
  lookRef.current = myLook;

  useEffect(() => { meRef.current = me; }, [me]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => {
    aliveRef.current = true;
    const touch = () => primeAudio();
    window.addEventListener("pointerdown", touch, { once: true });
    return () => { aliveRef.current = false; window.removeEventListener("pointerdown", touch); };
  }, []);

  /** Takes a row from the server. The best height never goes down: the phone may be ahead of it. */
  const mergeRow = useCallback((row: any) => setMe((prev: any) => ({
    ...prev, ...row, height_reached: Math.max(prev?.height_reached ?? 0, row.height_reached ?? 0),
  })), []);
  /** A reply to something this phone just did: hold off live reads that may be older. */
  const takeReply = (row: any) => { localWriteAtRef.current = Date.now(); mergeRow(row); };

  // ── Loading and live updates ──────────────────────────────────────────────
  useEffect(() => {
    let gone = false;
    (async () => {
      while (!gone) {
        try {
          const s = await api.session(), qs = await api.questions(), m = await api.me();
          if (gone) return;
          if (m) {
            mergeRow(m);
            // From the session that just loaded: the ref still holds the placeholder course.
            const c = buildClimb(s?.settings?.minutes ?? 5, sessionId);
            const p = spawnY ? c.pieces.filter(q => q.checkpoint).reduce((a, b) => (Math.abs(b.y - spawnY) < Math.abs(a.y - spawnY) ? b : a)) : null;
            const at = p ? { x: p.x + p.w / 2, y: p.y + 4 } : groundSpawn(c);
            run.current.m = newMover(at.x, at.y); run.current.cam = null; run.current.maxHeight = m.height_reached ?? 0;
          }
          setSession(s); setQuestions(qs);
          return;
        } catch { await new Promise(r => setTimeout(r, 2000)); }
      }
    })();
    return () => { gone = true; };
  }, [api, sessionId, studentId, spawnY, mergeRow]);

  useEffect(() => api.watch({
    session: setSession,
    // Reads that may predate our own write are ignored for a moment. (A kicked player is Game.tsx's business.)
    me: row => { if (Date.now() - localWriteAtRef.current >= 2000) mergeRow(row); },
  }), [api, mergeRow]);

  useEffect(() => {
    if (io) return;
    const ch = supabase.channel(`dld-${sessionId}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "pos" }, ({ payload }: any) => {
        if (!payload?.id || payload.id === studentId) return;
        const old = peersRef.current[payload.id];
        peersRef.current[payload.id] = { ...payload, t: Date.now(), sx: old?.sx, sy: old?.sy, look: old?.look ?? lookOf(payload.name ?? "?", payload.avatarColor, payload.avatarFace) };
      })
      .subscribe();
    chanRef.current = ch;
    return () => { supabase.removeChannel(ch); chanRef.current = null; };
  }, [sessionId, studentId, io]);

  useEffect(() => {
    if (!session) return;
    if (session.status === "lobby") setPhase("waiting");
    else if (session.status === "finished") setPhase("done");
    else if (session.status === "running") setPhase(prev => (prev === "waiting" ? "playing" : prev));
    else if (session.status === "cancelled") {
      toast.error(ar ? "أغلق المعلّم الردهة" : "The teacher closed the lobby");
      navigate("/join");
    }
  }, [session?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (phase !== "done") return;
    playGameOver();
    const h = Math.round(run.current.maxHeight);
    if (h > (meRef.current?.height_reached ?? 0)) api.height(h);
  }, [phase, api]);

  // ── Keyboard ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (["arrowleft", "arrowright", "arrowup", " ", "a", "d", "w"].includes(k)) e.preventDefault();
      keysRef.current.add(k);
    };
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    const blur = () => keysRef.current.clear();
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);
  const holdKey = (key: string, on: boolean) => { if (on) keysRef.current.add(key); else keysRef.current.delete(key); };
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); holdKey(key, true); },
    onPointerUp: () => holdKey(key, false), onPointerLeave: () => holdKey(key, false), onPointerCancel: () => holdKey(key, false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  // You stand still while a sheet is open.
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  useEffect(() => { if (sheet) keysRef.current.clear(); }, [sheet]);

  // ── The loop ──────────────────────────────────────────────────────────────
  // A fall takes you back to the street and there is no respawn: the height IS the cost.
  useEffect(() => {
    if (phase !== "playing") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0, last = performance.now(), acc = 0, hudAcc = 0, netAcc = 0, dbAcc = 0, clock = Date.now();
    const STEP = 1 / 120;

    const physics = () => {
      const r = run.current, p = r.m, c = climbRef.current;
      clock += STEP * 1000;
      // Out of energy: frozen on the spot until a right answer.
      if (r.energy <= 0) { r.energy = 0; p.vx = 0; p.vy = 0; return; }
      const keys = sheetRef.current ? new Set<string>() : keysRef.current;
      const input = { left: keys.has("arrowleft") || keys.has("a"), right: keys.has("arrowright") || keys.has("d"), jump: keys.has("arrowup") || keys.has(" ") || keys.has("w") };
      const wasY = p.y, wasV = p.vy;
      const out = move(p, input, c, clock, STEP, { jump: r.energy >= ENERGY.jumpCost, double: r.energy >= ENERGY.doubleCost });
      if (input.left !== input.right) r.energy -= ENERGY.moveDrainPerSec * STEP;
      if (out.jumped) { r.energy -= out.jumped === "double" ? ENERGY.doubleCost : ENERGY.jumpCost; playClack(out.jumped === "double" ? 5 : out.jumped === "wall" ? 3 : 0); r.dust.push({ x: p.x + PLAYER_MID, y: wasY, t: clock, up: true }); }
      if (out.sprung) { playTurbo(); r.dust.push({ x: p.x + PLAYER_MID, y: p.y, t: clock, up: true }); }
      if (out.landed && wasV < -250) r.landedAt = clock;
      if (out.landed && wasV < -500) { r.dust.push({ x: p.x + PLAYER_MID, y: p.y, t: clock, up: false }); if (wasV < -1100) { playBrick(); navigator.vibrate?.(30); } }
      r.energy = Math.max(0, r.energy);
      if (p.y > r.maxHeight) r.maxHeight = p.y;
      if (p.on !== null && c.pieces[p.on].summit && !summitRef.current) { summitRef.current = true; playGameOver(); setShowSummit(true); }
    };

    const draw = (dt: number) => {
      const { c, w, h } = setupCanvas(canvas);
      if (!c) return;
      const r = run.current, p = r.m, climb = climbRef.current, k = zoomFor(w, h);
      // The player sits a little below the middle, with the view leaning the way they're
      // headed, and never more than a strip of street showing.
      // Standing on the way up, the view leans toward the next ledge so it's never a blind jump.
      if (p.on !== null) { const to = climb.route.find(l => l.from === p.on)?.to; r.next = to === undefined ? null : climb.pieces[to].x + climb.pieces[to].w / 2; }
      const lean = r.next === null ? 0 : Math.max(-170, Math.min(170, (r.next - p.x - PLAYER_MID) * 0.5));
      const tx = p.x + PLAYER_MID + p.vx * 0.12 + lean, ty = Math.max(p.y + 60 + Math.max(-150, Math.min(60, p.vy * 0.09)), h / 2 / k - 190);
      if (!r.cam || Math.abs(ty - r.cam.y) > 1800) r.cam = { x: tx, y: ty };
      const ease = 1 - Math.exp(-dt * 5);
      r.cam.x += (tx - r.cam.x) * ease; r.cam.y += (ty - r.cam.y) * (p.vy < -900 ? 1 - Math.exp(-dt * 13) : ease);
      const v: View = { w, h, k, x: r.cam.x, y: r.cam.y }, f = r.cam.y / climb.summitY;
      const sx = (x: number) => w / 2 + (x - v.x) * k, sy = (y: number) => h / 2 - (y - v.y) * k;
      drawBackdrop(c, v, f);
      drawCourse(c, v, climb, p, clock, ar);

      const now = Date.now();
      for (const id of Object.keys(peersRef.current)) {
        const q = peersRef.current[id];
        if (q.t < now - 5000) { delete peersRef.current[id]; continue; }
        const e = 1 - Math.exp(-dt * 14), was = q.sx ?? q.x;
        q.sx = was + (q.x - was) * e; q.sy = (q.sy ?? q.y) + (q.y - (q.sy ?? q.y)) * e; q.vx = dt ? (q.sx - was) / dt : 0;
        const X = sx(q.sx + PLAYER_MID), Y = sy(q.sy);
        if (X < -40 || X > w + 40 || Y < -40 || Y > h + 80) continue;
        drawClimber(c, X, Y, k, q.look!, { t: now, vx: q.vx, run: q.sx, air: q.air, vy: q.air ? 0 : undefined, face: q.face as 1 | -1, alpha: 0.72 });
        drawName(c, X, Y - 78 * k, q.name ?? "", 11);
      }

      r.dust = r.dust.filter(d => clock - d.t < 380);
      for (const d of r.dust) drawDust(c, sx(d.x), sy(d.y), k, (clock - d.t) / 380, d.up);
      const frozen = r.energy <= 0;
      drawClimber(c, sx(p.x + PLAYER_MID), sy(p.y), k, lookRef.current, {
        t: now, vx: p.vx, vy: p.vy, run: p.x, landed: clock - r.landedAt, air: !p.grounded, face: p.face, frozen, wall: p.wall && clock - p.wallAt < 60 ? p.wall : 0,
      });
    };

    const frame = (t: number) => {
      const dt = Math.min(0.25, (t - last) / 1000); // a tab that was away doesn't teleport
      last = t; acc += dt; hudAcc += dt; netAcc += dt; dbAcc += dt;
      while (acc >= STEP) { physics(); acc -= STEP; }
      draw(dt);
      const r = run.current, p = r.m;
      if (hudAcc >= 0.08) {
        hudAcc = 0;
        const top = climbRef.current.summitY, far = p.x - climbRef.current.startX;
        setHud({
          energy: r.energy, height: Math.max(0, p.y), up: Math.min(1, Math.max(0, p.y / top)),
          back: p.y < 40 && Math.abs(far) > 700 && far > 0 ? -1 : 0,
          peers: Object.values(peersRef.current).map(q => ({ id: q.id, up: Math.min(1, Math.max(0, q.y / top)), color: q.look!.color })),
        });
      }
      if (netAcc >= 0.066) {
        netAcc = 0;
        chanRef.current?.send({ type: "broadcast", event: "pos", payload: {
          id: studentId, name: meRef.current?.name ?? "", x: Math.round(p.x), y: Math.round(p.y), face: p.face, air: !p.grounded, avatarColor: meRef.current?.avatar_color, avatarFace: meRef.current?.avatar_face,
        } });
      }
      // The best height goes to the server every 3s, which is what the class is ranked on.
      if (dbAcc >= 3) {
        dbAcc = 0;
        const top = Math.round(r.maxHeight);
        if (meRef.current && top > (meRef.current.height_reached ?? 0)) {
          localWriteAtRef.current = Date.now();
          setMe((prev: any) => ({ ...prev, height_reached: top }));
          api.height(top);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [phase, studentId, ar, api]);

  // ── Questions ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (sheet !== "quiz" || questions.length === 0) return;
    const others = questions.filter(q => q.id !== lastQRef.current), from = others.length ? others : questions;
    const q = from[Math.floor(Math.random() * from.length)];
    lastQRef.current = q.id;
    setCurrentQ(q); setPicked(null); setChecked(null);
    pickedRef.current = null;
    attemptRef.current = newAttempt();
  }, [sheet, qSeed, questions]);

  const answer = async (idx: number) => {
    if (!currentQ || !me || pickedRef.current !== null) return;
    pickedRef.current = idx;
    setPicked(idx);
    const attempt = attemptRef.current;
    const r = await api.answer(currentQ.id, idx, attempt);
    if (!aliveRef.current) return;
    const over = phaseRef.current === "done", stillUp = attempt === attemptRef.current;
    if (!r) {
      if (!stillUp || over) return;
      pickedRef.current = null;
      setPicked(null);
      toast.error(ar ? "ما وصلت إجابتك، جرّب مرة ثانية" : "Your answer didn't go through, try again");
      return;
    }
    // It counted, so the row and the energy are owed even if another question is up by now.
    takeReply(r.me);
    if (over) return;
    // No limit on what you can save up.
    run.current.energy = Math.max(0, run.current.energy + (r.correct ? ENERGY.rewardPerCorrect : -ENERGY.wrongCost));
    if (r.correct) playCorrect(); else playWrong();
    if (!stillUp) return;
    setChecked({ correct: r.correct, correct_index: r.correct_index });
    if (r.correct) setTimeout(() => { if (attempt === attemptRef.current) setQSeed(s => s + 1); }, 1000);
  };
  const shut = () => { attemptRef.current = ""; setSheet(null); };

  // ── On screen ─────────────────────────────────────────────────────────────
  const low = hud.energy <= ENERGY.low, frozen = hud.energy <= 0;
  const hand = { fontFamily: "var(--dld-hand)" };
  const outline = (w: number): CSSProperties => ({ WebkitTextStroke: `${w}px ${INK}`, paintOrder: "stroke fill", strokeLinejoin: "round", color: CREAM } as CSSProperties);
  const shell = { background: "#8FD0CC", color: INK, touchAction: "none", "--dld-hand": ar ? "'ArslanWessam', 'Almarai', sans-serif" : "'Outfit', system-ui, sans-serif" } as CSSProperties;
  const pill = cn("flex h-10 items-center gap-1.5 rounded-full px-3 text-[19px] font-extrabold tabular-nums shadow-[3px_3px_0_0_#14282D]", NB);
  const best = toMetres(Math.max(run.current.maxHeight, me?.height_reached ?? 0));
  const m = ar ? "م" : "m";

  if (phase !== "playing") {
    const done = phase === "done";
    return (
      <div className="dld fixed inset-0 overflow-hidden" lang={ar ? "ar" : "en"} style={shell}>
        <Scene f={done ? Math.min(1, best / Math.max(1, toMetres(climb.summitY))) : 0.02} climb={climb} look={me ? myLook : null} />
        <div className="relative z-10 flex h-full flex-col items-center px-6 pt-[max(9dvh,1.5rem)] text-center">
          <h1 dir="auto" className="dld-pop text-[clamp(44px,13vw,68px)] leading-[1.15]" style={{ ...hand, ...outline(12), fontWeight: ar ? 400 : 900 }}>
            {done ? (ar ? "انتهى التسلق!" : "Climb over!") : (ar ? "لا تشوف تحت" : "Don't look down")}
          </h1>
          {done ? (
            <>
              <p dir="auto" className="dld-pop mt-3 text-[64px] font-extrabold leading-none tabular-nums" style={{ ...outline(12), color: SUN }}>{best}<span className="text-[32px]"> {m}</span></p>
              <p dir="auto" className="mt-4 text-[19px] font-extrabold" style={outline(6)}>{ar ? `${me?.correct_answers ?? 0} إجابة صح` : `${me?.correct_answers ?? 0} right answers`}</p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button onClick={() => navigate("/join")} className={cn("rounded-full px-9 pb-2 pt-1 text-[25px] leading-tight", NB, PRESS)} style={{ background: LIME, ...hand }}>{ar ? "خروج" : "Exit"}</button>
                {!io && <MissedReview sessionId={sessionId} studentId={studentId} ar={ar} className="bg-[#FFF8E6]" />}
              </div>
            </>
          ) : (
            <>
              <p dir="auto" className="mt-3 max-w-[330px] text-[18px] font-extrabold leading-relaxed" style={outline(5)}>{ar ? "جاوب عشان تشحن طاقتك، ونط لأعلى مكان تقدر توصله" : "Answer to fill your energy, then jump as high as you can"}</p>
              <p dir="auto" className="mt-5 text-[15px] font-extrabold" style={outline(5)}>{ar ? "ننتظر المعلّم يبدأ" : "Waiting for the teacher to start"}</p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="dld fixed inset-0 isolate select-none overflow-hidden" lang={ar ? "ar" : "en"} dir="ltr" style={shell}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />

      {/* height on one side, energy on the other; homework's clock sits between them */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-3" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
        <div className="mx-auto flex max-w-[640px] items-start justify-between">
          <div dir="auto" className={cn(pill, "-rotate-2")} style={{ background: CREAM }}>{toMetres(hud.height)}<span className="text-[14px]">{m}</span></div>
          <div className="flex flex-col items-end gap-2.5">
            <div className={cn(pill, "h-12 rotate-1 pl-2 text-[25px]", low && "dld-low")} style={{ background: low ? CORAL : CREAM }} role="status" aria-label={`${ar ? "الطاقة" : "Energy"} ${Math.round(hud.energy)}`}>
              <Bolt className="-my-2 h-11 w-8" />{Math.round(hud.energy)}
            </div>
            <button onClick={() => { setMuted(!muted); setMute(!muted); }} aria-label={ar ? (muted ? "شغّل الصوت" : "اكتم الصوت") : (muted ? "Sound on" : "Sound off")} className="pointer-events-auto grid h-10 w-10 place-items-center" style={{ color: INK }}>
              {muted ? <VolumeX size={23} strokeWidth={2.6} /> : <Volume2 size={23} strokeWidth={2.6} />}
            </button>
          </div>
        </div>
      </div>

      {/* the whole climb on a rail: you, and the class */}
      <div className="pointer-events-none absolute left-[14px] top-[118px] z-[5] w-[11px] rounded-full border-[2.5px] border-[#14282D]" style={{ background: CREAM, bottom: "calc(max(1.1rem, env(safe-area-inset-bottom)) + 108px)" }} aria-hidden>
        <div className="absolute inset-x-0 bottom-0 rounded-full" style={{ height: `${hud.up * 100}%`, background: TEAL }} />
        <svg viewBox="-54 -54 108 108" className="absolute -left-[9px] -top-[22px] w-6"><circle r="48" fill="#FFE9A8" stroke={INK} strokeWidth="10" /><circle cx="-14" cy="-10" r="11" fill="#E9C96F" /><circle cx="16" cy="14" r="8" fill="#E9C96F" /></svg>
        {hud.peers.map(q => <span key={q.id} className="absolute left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-[#14282D] transition-[bottom] duration-300" style={{ bottom: `${q.up * 100}%`, background: q.color }} />)}
        <span className="absolute left-1/2 h-[19px] w-[19px] -translate-x-1/2 translate-y-1/2 rounded-full border-[3px] border-[#14282D]" style={{ bottom: `${hud.up * 100}%`, background: myLook.color }} />
      </div>

      {hud.back !== 0 && !sheet && (
        <div dir="auto" className="dld-back pointer-events-none absolute left-9 top-[44%] z-10 flex items-center gap-2 text-[20px] font-extrabold" style={outline(6)}>
          <svg viewBox="-20 -20 40 40" className="h-9 w-9"><path d="M12 -15L-14 0L12 15Z" fill={SUN} stroke={INK} strokeWidth="4" strokeLinejoin="round" /></svg>{ar ? "البداية من هنا" : "Start is this way"}
        </div>
      )}
      {frozen && !sheet && (
        <p dir="auto" className="dld-pop pointer-events-none absolute inset-x-6 top-[27%] z-10 text-center text-[clamp(30px,9vw,42px)] leading-tight" style={{ ...hand, ...outline(9), fontWeight: ar ? 400 : 900 }}>
          {ar ? "خلصت طاقتك! جاوب" : "Out of energy! Answer"}
        </p>
      )}

      {/* controls: walking on the left, everything else stacked down the right edge */}
      <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between pl-3 pr-1.5" style={{ paddingBottom: "max(1.1rem, env(safe-area-inset-bottom))", pointerEvents: "none" }}>
        <div className="flex gap-3" style={{ pointerEvents: "auto" }}>
          {([["arrowleft", "M9 -14L-13 0L9 14Z", ar ? "يسار" : "Left"], ["arrowright", "M-9 -14L13 0L-9 14Z", ar ? "يمين" : "Right"]] as const).map(([key, d, label]) => (
            <button key={key} {...hold(key)} aria-label={label} className={cn("dld-ctrl grid place-items-center rounded-[24px]", NB, PRESS)} style={{ background: CREAM }}>
              <svg viewBox="-22 -22 44 44" className="h-[62%] w-[62%]"><path d={d} fill={INK} stroke={INK} strokeWidth="4" strokeLinejoin="round" /></svg>
            </button>
          ))}
        </div>
        <div className="flex flex-col items-end gap-3 [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:items-end" style={{ pointerEvents: "auto" }}>
          <button onClick={() => { playSelect(); setQSeed(s => s + 1); setSheet("quiz"); }} className={cn("dld-side flex flex-col items-center justify-center rounded-[22px]", NB, PRESS, low && "dld-call")} style={{ background: low ? CORAL : SUN }}>
            <Bolt className="h-8 w-7" /><span className="text-[13px] font-extrabold leading-tight">{ar ? "جاوب" : "Answer"}</span>
          </button>
          <button {...hold(" ")} aria-label={ar ? "نط" : "Jump"} className={cn("dld-jump grid place-items-center rounded-full text-[33px] leading-none", NB, PRESS)} style={{ background: LIME, ...hand }}>
            <span className={ar ? "pt-1.5" : "text-[21px] font-black"}>{ar ? "نط" : "Jump"}</span>
          </button>
        </div>
      </div>

      {/* sheets of paper over the climb */}
      {sheet && (
        <div className="absolute inset-0 z-20 flex items-end justify-center px-2" onClick={shut}>
          <div onClick={e => e.stopPropagation()} className="dld-sheet relative w-full max-w-[560px]">
            <svg viewBox="0 0 400 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
              <path d="M2 3L200 0L398 4L395 60L399 112L1 112L5 55Z" fill={INK} transform="translate(3 -1.6)" /><path d="M2 3L200 0L398 4L395 60L399 112L1 112L5 55Z" fill={CREAM} />
            </svg>
            <button onClick={() => { playSelect(); shut(); }} aria-label={ar ? "إغلاق" : "Close"} className={cn("absolute left-4 top-3 z-10 grid h-11 w-11 place-items-center rounded-[15px]", NB, PRESS)} style={{ background: CREAM }}><X size={22} strokeWidth={3.4} /></button>

            {sheet === "quiz" && currentQ && (
              <div className="relative max-h-[84dvh] overflow-y-auto overscroll-contain px-4 pb-6 pt-4" style={{ touchAction: "pan-y" }}>
                <div className="mb-3 flex h-10 items-center justify-end gap-2 pr-1 text-[17px] font-extrabold tabular-nums">
                  <Bolt className="h-7 w-5" />{Math.round(hud.energy)}
                </div>
                <div key={qSeed} className="dld-q">
                  {currentQ.image_url && <QuestionImage src={currentQ.image_url} ar={ar} className="mb-3" imgClassName="max-h-[min(30dvh,calc(100dvh-430px))]" />}
                  <p dir="auto" className={cn("mx-auto mb-4 max-w-[470px] text-center font-extrabold leading-snug", currentQ.text.length > 110 ? "text-[16px]" : currentQ.text.length > 60 ? "text-[18px]" : "text-[21px]")}>{currentQ.text}</p>
                  <div className="grid grid-cols-2 gap-3">
                    {currentQ.options.map((o, i) => {
                      const a = GATE_STYLE[i % 4], right = checked?.correct_index === i, tall = !currentQ.image_url && currentQ.options.every(x => x.length <= 26);
                      return (
                        <button key={i} disabled={picked !== null} onClick={() => answer(i)}
                          className={cn("relative flex items-center justify-center rounded-[20px] text-center font-extrabold leading-snug transition-all duration-200", tall ? "min-h-[92px] flex-col gap-1.5 px-2 py-2.5" : "min-h-[62px] py-2 pl-3 pr-11", o.length > 34 ? "text-[13px]" : "text-[17px]", NB,
                            picked === null ? PRESS : checked && right ? "dld-right shadow-[4px_4px_0_0_#14282D]" : picked === i ? "translate-x-[3px] translate-y-[3px]" : "shadow-[4px_4px_0_0_#14282D]")}
                          style={{ background: a.bg, color: a.fg, filter: checked && !right ? "saturate(.3) brightness(.85)" : undefined }}>
                          <svg viewBox="-1.05 -1.05 2.1 2.1" className={tall ? "h-7 w-7" : "absolute right-3 top-1/2 h-6 w-6 -translate-y-1/2"} aria-hidden><path d={BUDDY_SHAPES[a.shape].d} fill={a.fg} opacity=".85" /></svg>
                          <span dir="auto">{o}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                {checked && !checked.correct && (
                  <div className="dld-pop mt-4 flex items-center gap-3">
                    <button onClick={() => { playSelect(); setQSeed(s => s + 1); }} className={cn("flex-1 rounded-full pb-2 pt-1 text-[23px] leading-tight", NB, PRESS)} style={{ background: SUN, ...hand }}>{ar ? "سؤال ثاني" : "Next question"}</button>
                    <span dir="ltr" className="flex items-center gap-0.5 text-[20px] font-extrabold tabular-nums" style={{ color: "#B9522A" }}>-{ENERGY.wrongCost}<Bolt className="h-8 w-6" /></span>
                  </div>
                )}
                {checked?.correct && (
                  <div className="dld-earn pointer-events-none absolute inset-x-0 top-[34%] flex items-center justify-center gap-5 text-[46px] font-extrabold tabular-nums leading-none" style={{ ...outline(12), fontFamily: "'Outfit', sans-serif" }}>
                    <span dir="ltr" className="flex items-center gap-1">+{ENERGY.rewardPerCorrect}<Bolt className="h-14 w-10" /></span>
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      )}

      {showSummit && (
        <button className="absolute inset-0 z-30 flex flex-col items-center justify-start pt-[17dvh]" onClick={() => setShowSummit(false)}>
          <span dir="auto" className="dld-pop text-[clamp(48px,15vw,84px)] leading-tight" style={{ ...hand, ...outline(14), color: SUN, fontWeight: ar ? 400 : 900 }}>{ar ? "وصلت القمر!" : "You're on the moon!"}</span>
          <span dir="auto" className="dld-pop mt-2 text-[40px] font-extrabold tabular-nums" style={outline(10)}>{toMetres(climb.summitY)} {m}</span>
          <span dir="auto" className="mt-4 text-[16px] font-extrabold" style={outline(5)}>{ar ? "اضغط عشان تكمل" : "Tap to carry on"}</span>
        </button>
      )}
    </div>
  );
};

/** The world behind the waiting and end screens, with you standing on it as high as you got. */
const Scene = ({ f, climb, look }: { f: number; climb: Climb; look: Look | null }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const paint = () => {
      const el = ref.current; if (!el) return;
      const { c, w, h } = setupCanvas(el);
      if (c) {
        // The rest nearest to that height, just under the middle of the screen.
        const spot = climb.pieces.filter((p, i) => i > 0 && p.checkpoint && !p.solid).reduce((a, b) => (Math.abs(b.y / climb.summitY - f) < Math.abs(a.y / climb.summitY - f) ? b : a));
        const k = zoomFor(w, h), v: View = { w, h, k, x: spot.x + spot.w * 0.5, y: spot.y + (h * 0.24) / k };
        drawBackdrop(c, v, v.y / climb.summitY);
        drawCourse(c, v, { ...climb, hints: [] }, null, Date.now(), true);
        if (look) drawClimber(c, w / 2, h / 2 - (spot.y - v.y) * k, k * 1.5, look, { t: Date.now() });
      }
      raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [f, climb, look]);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden />;
};

export default DontLookDownGame;
