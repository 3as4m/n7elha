// ── Don't Look Down, projector ──────────────────────────────────────────────
// The climbing happens on the phones; the board is the race. Every climber stands
// on a block with their name on it, at the best height they've reached, over the
// same sky the phones are in. The course can be over a kilometer tall, so the board
// never shows all of it: the camera frames the class and pulls back as it spreads
// out, and the bar on the left says which part of the climb that is.

import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Maximize } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar } from "@/components/Avatar";
import { buildClimb, type Climb, toMetres } from "@/lib/dontLookDown";
import { CORAL, CREAM, drawBackdrop, drawBlock, drawClimber, INK, LIME, type Look, setupCanvas } from "@/lib/dontLookDownRender";
import { resolveColor, resolveFace } from "@/lib/avatarIdentity";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { cn } from "@/lib/utils";
import "@/components/game/dontLookDown.css";

/** `demo` fills the board with made-up climbers for the dev preview; nothing is read or written. */
interface Props { session: any; sessionId: string; demo?: { students: any[] } }

const DontLookDownMonitor = ({ session, sessionId, demo }: Props) => {
  const nav = useNavigate();
  const { confirm, ConfirmDialog } = useConfirmDialog();
  const { i18n } = useTranslation();
  const ar = (session?.settings?.lang ?? i18n.language) === "ar";
  const [students, setStudents] = useState<any[]>(demo?.students ?? []);
  const [now, setNow] = useState(Date.now());
  const [ending, setEnding] = useState(false);

  const minutes   = session?.settings?.minutes ?? 5;
  const startedAt = session?.started_at ? new Date(session.started_at).getTime() : 0;
  const elapsed   = startedAt ? Math.floor((now - startedAt) / 1000) : 0;
  const left      = Math.max(0, minutes * 60 - elapsed);
  const mm        = String(Math.floor(left / 60)).padStart(2, "0");
  const ss        = String(left % 60).padStart(2, "0");
  // Same climb the students are on — it is built from the session's length.
  const climb = useMemo(() => buildClimb(session?.settings?.minutes ?? 5, sessionId), [session?.settings?.minutes, sessionId]);

  useEffect(() => {
    if (!sessionId || demo) return;
    const refresh = async () => {
      const { data } = await supabase.from("game_students").select("*")
        .eq("session_id", sessionId).order("height_reached", { ascending: false });
      setStudents(data ?? []);
    };
    refresh();
    const ch = supabase.channel(`dld-${sessionId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_sessions", filter: `id=eq.${sessionId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_students", filter: `session_id=eq.${sessionId}` }, refresh)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [sessionId, demo]);

  const endNow = async () => {
    if (!session || !(await confirm(ar ? "إنهاء اللعبة الآن؟" : "End the game now?"))) return;
    await supabase.from("game_sessions").update({
      status: "finished", ended_at: new Date().toISOString(),
    }).eq("id", sessionId);
    nav(`/app/games/${session.id}/results`, { state: { justEnded: true } });
  };

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, []);

  // Without this the climb ran forever: this mode had no clock at all.
  useEffect(() => {
    if (!session || session.status !== "running" || ending || demo) return;
    if (left > 0) return;
    setEnding(true);
    supabase.from("game_sessions").update({
      status: "finished", ended_at: new Date().toISOString(),
    }).eq("id", sessionId).then(
      () => nav(`/app/games/${sessionId}/results`, { replace: true, state: { justEnded: true } }),
      () => nav(`/app/games/${sessionId}/results`, { replace: true, state: { justEnded: true } }),
    );
  }, [left, session, ending, sessionId, nav, demo]);

  useEffect(() => {
    if (session?.status === "finished") nav(`/app/games/${session.id}/results`, { replace: true, state: { justEnded: true } });
  }, [session?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const goFullscreen = () => {
    const el = document.documentElement as any;
    (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
  };

  const ranked = [...students].sort((a, b) => (b.height_reached ?? 0) - (a.height_reached ?? 0));
  const NB = "border-[3px] border-[#14282D] shadow-[4px_4px_0_0_#14282D]";
  const m = ar ? "م" : "m";

  return (
    <div className="dld fixed inset-0 flex overflow-hidden" dir="ltr" lang={ar ? "ar" : "en"} style={{ background: "#8FD0CC", color: INK }}>
      {ConfirmDialog}
      <div className="relative min-w-0 flex-1">
        <Race climb={climb} students={students} ar={ar} />
        <div className="absolute inset-x-5 top-4 flex items-start justify-between gap-4">
          <div dir={ar ? "rtl" : "ltr"} className={cn("flex h-14 items-center gap-3 rounded-full px-6", NB)} style={{ background: CREAM }}>
            <span className="text-base font-extrabold opacity-60">{ar ? "الرمز" : "Code"}</span>
            <span dir="ltr" className="text-3xl font-black tracking-[0.14em]" style={{ fontFamily: "'Outfit', sans-serif" }}>{session?.code}</span>
          </div>
          <div className={cn("rounded-full px-8 py-1.5 text-5xl font-extrabold tabular-nums leading-[1.15]", NB)} style={{ background: left <= 30 ? CORAL : CREAM }}>{mm}:{ss}</div>
          <button onClick={goFullscreen} aria-label={ar ? "ملء الشاشة" : "Full screen"} className={cn("grid h-14 w-14 place-items-center rounded-full", NB)} style={{ background: CREAM }}><Maximize className="h-6 w-6" strokeWidth={2.6} /></button>
        </div>
      </div>

      {/* who's highest, on a sheet of paper */}
      <div className="relative w-[clamp(270px,27vw,420px)] shrink-0">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-y-0 -left-4 h-full w-[calc(100%+1rem)]" aria-hidden><path d="M2.5 -2L0 38L3.2 71L.8 102H104V-2Z" fill={INK} /><path d="M4.2 -2L1.7 38L4.9 71L2.5 102H104V-2Z" fill={CREAM} /></svg>
        <div dir={ar ? "rtl" : "ltr"} className="relative flex h-full flex-col px-5 pb-4 pt-4">
          <div className="mb-2 flex shrink-0 items-center justify-between">
            <h2 className="text-[42px] leading-tight" style={{ fontFamily: ar ? "'ArslanWessam', 'Almarai'" : "'Outfit'", fontWeight: ar ? 400 : 900 }}>{ar ? "الأعلى" : "Highest"}</h2>
            <button onClick={endNow} className={cn("rounded-full px-5 py-1.5 text-base font-extrabold", NB)} style={{ background: CORAL }}>{ar ? "إنهاء" : "End"}</button>
          </div>
          {ranked.length === 0 && <p className="py-10 text-center text-lg font-extrabold opacity-60">{ar ? "ننتظر المتسلقين" : "Waiting for climbers"}</p>}
          <ol className="min-h-0 flex-1 overflow-y-auto">
            {ranked.map((s, i) => (
              <li key={s.id} className={cn("flex items-center gap-3", i ? "py-1.5" : "py-2.5")}>
                <span className={cn("w-7 shrink-0 text-center font-extrabold tabular-nums", i ? "text-lg opacity-55" : "text-2xl")}>{i + 1}</span>
                <Avatar name={s.name ?? "?"} colorIndex={s.avatar_color} faceIndex={s.avatar_face} size={i ? 40 : 60} />
                <span dir="auto" className={cn("min-w-0 flex-1 truncate font-extrabold", i ? "text-lg" : "text-2xl")}>{s.name}</span>
                <span className={cn("shrink-0 font-extrabold tabular-nums", i ? "text-xl" : "text-3xl")}>{toMetres(s.height_reached ?? 0)}<span className="ms-1 text-[.6em]">{m}</span></span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
};

/** The class on the climb. */
const Race = ({ climb, students, ar }: { climb: Climb; students: any[]; ar: boolean }) => {
  const canvas = useRef<HTMLCanvasElement>(null), list = useRef(students), looks = useRef(new Map<string, Look>()), frameBar = useRef<HTMLDivElement>(null);
  list.current = students;
  useEffect(() => {
    let raf = 0, last = performance.now(), cam: { lo: number; hi: number } | null = null;
    const shown = new Map<string, { y: number; x: number | null; lane: number }>();
    const frame = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000); last = t;
      raf = requestAnimationFrame(frame);
      const el = canvas.current; if (!el) return;
      const { c, w, h } = setupCanvas(el); if (!c) return;
      const all = [...list.current].sort((a, b) => (b.height_reached ?? 0) - (a.height_reached ?? 0)), n = Math.max(1, all.length);

      // Frame the class: the leader near the top, and the back of the pack at the bottom.
      // A few far behind (or not playing) don't drag the camera down with them.
      const hs = all.map(s => s.height_reached ?? 0), top = hs[0] ?? 0, low = hs[Math.min(n - 1, Math.floor(n * 0.88))] ?? 0;
      const lo = Math.max(0, Math.min(low, top - 500)), hi = Math.max(top, lo + 700);
      cam ??= { lo, hi };
      const e = 1 - Math.exp(-dt * 1.6); cam.lo += (lo - cam.lo) * e; cam.hi += (hi - cam.hi) * e;

      // Blocks shrink with the class so nobody covers anybody.
      const left = 134, right = w - 34, size = Math.max(0.55, Math.min(1.25, Math.sqrt(((right - left) * (h - 230)) / (n * 21000))));
      const bw = 104 * size, bh = 27 * size, tall = 92 * size, floor = h - 58 - bh, roof = 112 + tall;
      const Y = (y: number) => floor - ((y - cam!.lo) / (cam!.hi - cam!.lo)) * (floor - roof);
      const lanes = Math.max(1, Math.floor((right - left) / (bw + 10))), step = (right - left) / lanes;

      const mid = (cam.lo + cam.hi) / 2, k = (floor - roof) / (cam.hi - cam.lo);
      drawBackdrop(c, { w, h, k: 0.6, x: 0, y: mid * 0.8 }, Math.min(1, mid / climb.summitY));

      // height lines
      const every = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000].find(s => s * k > 74) ?? 10000;
      c.textBaseline = "alphabetic"; c.textAlign = "left"; c.font = "800 17px 'Almarai', sans-serif";
      for (let y = Math.ceil(cam.lo / every) * every; Y(y) > 96; y += every) {
        c.setLineDash([1, 13]); c.strokeStyle = "rgba(255,248,230,.75)"; c.lineWidth = 3; c.beginPath(); c.moveTo(left - 50, Y(y)); c.lineTo(right + 10, Y(y)); c.stroke(); c.setLineDash([]);
        c.direction = ar ? "rtl" : "ltr"; const label = `${toMetres(y)} ${ar ? "م" : "m"}`; c.lineWidth = 5; c.strokeStyle = INK; c.textAlign = "left"; c.strokeText(label, left - 76, Y(y) - 8); c.fillStyle = CREAM; c.fillText(label, left - 76, Y(y) - 8);
      }

      // Everyone keeps their lane while there's room in it, and steps aside when there isn't.
      const taken: number[][] = Array.from({ length: lanes }, () => []);
      const spots = all.map((s, i) => {
        const p = shown.get(s.id) ?? { y: s.height_reached ?? 0, x: null, lane: (i * 5 + Math.floor(i / lanes) * 2) % lanes };
        p.lane %= lanes; // the window may have been resized to fewer lanes
        p.y += ((s.height_reached ?? 0) - p.y) * (1 - Math.exp(-dt * 3));
        const y = Math.min(floor + bh * 0.4, Y(p.y)), free = (l: number) => taken[l].every(q => Math.abs(q - y) > tall + bh + 4);
        if (!free(p.lane)) {
          const open = [...Array(lanes).keys()].filter(free);
          if (open.length) p.lane = open.reduce((a, b) => (Math.abs(b - p.lane) < Math.abs(a - p.lane) ? b : a));
          else p.lane = [...Array(lanes).keys()].reduce((a, b) => (Math.min(...taken[b].map(q => Math.abs(q - y))) > Math.min(...taken[a].map(q => Math.abs(q - y))) ? b : a));
        }
        taken[p.lane].push(y);
        const x = left + (p.lane + 0.5) * step; p.x = p.x === null ? x : p.x + (x - p.x) * (1 - Math.exp(-dt * 5));
        shown.set(s.id, p);
        return { s, x: p.x, y, up: (s.height_reached ?? 0) - p.y > 12 };
      });
      for (const { s, x, y, up } of spots.reverse()) {
        const id = `${s.name}|${s.avatar_color}|${s.avatar_face}`;
        if (!looks.current.has(id)) { const face = new Image(); face.src = resolveFace(s.name ?? "?", s.avatar_face); looks.current.set(id, { name: s.name ?? "?", color: resolveColor(s.name ?? "?", s.avatar_color), face }); }
        let lane = 0; for (let i = 0; i < (s.id as string).length; i++) lane = (lane * 31 + (s.id as string).charCodeAt(i)) & 1023;
        drawBlock(c, x, y, bw, bh, lane, s.name ?? "");
        drawClimber(c, x, y, size * 1.15, looks.current.get(id)!, { t: Date.now(), air: up, vy: up ? 500 : 0 });
      }
      if (frameBar.current) { frameBar.current.style.bottom = `${(cam.lo / climb.summitY) * 100}%`; frameBar.current.style.height = `${Math.min(100, ((cam.hi - cam.lo) / climb.summitY) * 100)}%`; }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [climb, ar]);

  return (
    <>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden />
      <div className="absolute bottom-7 left-6 top-[118px] w-4 rounded-full border-[3px] border-[#14282D]" style={{ background: CREAM }} role="img" aria-label={ar ? `القمة ${toMetres(climb.summitY)} متر` : `Summit at ${toMetres(climb.summitY)} meters`}>
        <svg viewBox="-54 -54 108 108" className="absolute -left-[13px] -top-[32px] w-9"><circle r="48" fill="#FFE9A8" stroke={INK} strokeWidth="10" /><circle cx="-14" cy="-10" r="11" fill="#E9C96F" /><circle cx="16" cy="14" r="8" fill="#E9C96F" /></svg>
        <div ref={frameBar} className="absolute -left-[9px] -right-[9px] min-h-[18px] rounded-[9px] border-[3px] border-[#14282D]" style={{ background: LIME }} />
      </div>
    </>
  );
};

export default DontLookDownMonitor;
