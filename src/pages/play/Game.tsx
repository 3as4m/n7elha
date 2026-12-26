import { PausedOverlay } from "@/components/teacher/GameControls";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "@/components/ui/sonner";
import { asStudent, forgetStudent, loadQuestions, newAttempt, savedStudentId, sendAnswer, tellServer, watchRoom, type PhoneQuestion } from "@/lib/studentApi";
import { GainChip } from "@/components/game/GameFeedback";
import { Button } from "@/components/ui/button";
import { Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import logoLight from "@/assets/logo-light.png";
import { Seo } from "@/components/Seo";
import { HackingFlow } from "@/components/game/HackingFlow";
import { BreachModal } from "@/components/game/BreachModal";
import { OutputCards, OutputResult } from "@/components/game/OutputCards";
import { WrongScreen, NewPassword } from "@/components/game/CryptoScreens";
import HotPotatoGame from "./HotPotatoGame";
import LavaFloorGame from "./LavaFloorGame";
import ClassicGame from "./ClassicGame";
import GhostRaceGame from "./GhostRaceGame";
import GuessWhoGame from "./GuessWhoGame";
import HumansVsZombiesGame from "./HumansVsZombiesGame";
import DontLookDownGame from "./DontLookDownGame";
import PaintFightGame from "./PaintFightGame";
import { playSelect, playCorrect, playWrong, playHackAlert, playGameOver, primeAudio } from "@/lib/sound";
import MissedReview from "@/components/game/MissedReview";
import { AssignClock } from "@/components/game/AssignClock";
import { isAssignment } from "@/lib/assign";

type Q = PhoneQuestion;

// One printed line of the terminal. The waiting screen is an append-only log:
// lines are pushed once and never removed, re-ordered or re-derived from state.
type LogLine = { id: number; text: string; tone: "dim" | "green" | "white" };

const fmt = (n: number) => n.toLocaleString();

// DEV-ONLY PREVIEW HARNESS — view any phase at /join/preview?preview=1&phase=waiting|question|done
// No Supabase writes, no accounts. Remove before shipping to production.
const MOCK_STUDENTS = [
  { id: "s1", name: "Sara",   crypto: 4200, correct_answers: 8, total_answers: 9 },
  { id: "s2", name: "Omar",   crypto: 3100, correct_answers: 6, total_answers: 9 },
  { id: "me", name: "You",    crypto: 2750, correct_answers: 5, total_answers: 9 },
  { id: "s4", name: "Lina",   crypto: 1900, correct_answers: 4, total_answers: 9 },
  { id: "s5", name: "Yousef", crypto:  900, correct_answers: 2, total_answers: 9 },
];
const MOCK_Q: Q = {
  id: "q1", position: 0, correct_index: 1,
  text: "Which port does HTTPS traffic use by default?",
  options: ["21", "443", "8080", "22"],
};
const getMockSession = () => {
  const previewMode = new URLSearchParams(window.location.search).get("mode") ?? undefined;
  return { id: "preview", code: "DEMO", quiz_id: "mock", status: "running", settings: { lang: "en", timePerQ: 25, mode: previewMode } };
};

const Game = () => {
  const { sessionId } = useParams();
  const [searchParams] = useSearchParams();
  const isPreview = searchParams.get("preview") === "1";
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const [session, setSession] = useState<any>(isPreview ? getMockSession() : null);
  const [showLoading, setShowLoading] = useState(false);
  const [questions, setQuestions] = useState<Q[]>(isPreview ? [MOCK_Q] : []);
  const [students, setStudents] = useState<any[]>(isPreview ? MOCK_STUDENTS : []);
  const [me, setMe] = useState<any>(isPreview ? MOCK_STUDENTS[2] : null);
  const [phase, setPhase] = useState<"waiting"|"question"|"answered"|"wrong"|"output"|"hacking"|"breach"|"repass"|"done">(
    isPreview ? ((searchParams.get("phase") as any) ?? "waiting") : "waiting"
  );
  const [picked, setPicked] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [output, setOutput] = useState<OutputResult | null>(null);
  const [currentQ, setCurrentQ] = useState<Q | null>(isPreview ? MOCK_Q : null);
  const [qSeed, setQSeed] = useState(0);
  const studentId = sessionId ? (savedStudentId(sessionId) ?? (isPreview ? "me" : null)) : null;
  const startedAtRef = useRef<number>(0);
  const submitRef = useRef<(idx: number) => void>(() => {});

  // Removed or renamed by the teacher. This channel is set up for every mode
  // (the mode components render below it), so it's the one place to notice.
  // A kick arrives as `approved = false` just before the row is deleted.
  const standingRef = useRef<{ seen: boolean; name: string | null }>({ seen: false, name: null });
  const checkStanding = (m: any) => {
    const st = standingRef.current;
    const isAr = (sessionRef.current?.settings?.lang ?? i18n.language) === "ar";
    if (m && m.approved !== false) {
      if (st.seen && st.name && m.name !== st.name) toast(isAr ? `غيّر المعلّم اسمك إلى ${m.name}` : `Your teacher changed your name to ${m.name}`);
      st.seen = true; st.name = m.name;
      return;
    }
    if (!st.seen) return;
    st.seen = false;
    toast.error(isAr ? "أخرجك المعلّم من اللعبة" : "Your teacher removed you from the game");
  };
  const sessionRef = useRef<any>(null);
  sessionRef.current = session;
  const attemptRef = useRef("");                     // one per question shown (see sendAnswer)
  const [deck, setDeck] = useState<OutputResult[] | null>(null); // the cards dealt for the last right answer
  // Terminal log state. `students` is REPLACED wholesale (and re-sorted by crypto)
  // on every realtime event, so rendering the peer list straight off it made every
  // already-printed row re-mount/re-animate the moment a new player entered a name.
  // The log accumulates instead: one line per event, keyed by a monotonic id so
  // React never re-keys an existing line and each line animates in exactly once.
  const [log, setLog] = useState<LogLine[]>([]);
  const logIdRef = useRef(0);
  const announcedRef = useRef<Set<string>>(new Set()); // player ids already printed
  const bootedRef = useRef(false);                     // boot banner printed once
  const logBoxRef = useRef<HTMLDivElement | null>(null);
  const pushLines = (lines: { text: string; tone?: LogLine["tone"] }[]) =>
    setLog(prev => [...prev, ...lines.map(l => ({ id: ++logIdRef.current, text: l.text, tone: l.tone ?? "green" }))]);

  // paint root black while in game so cream body never bleeds through
  useEffect(() => {
    const prevHtml = document.documentElement.style.background;
    const prevBody = document.body.style.background;
    document.documentElement.style.background = "#050505";
    document.body.style.background = "#050505";
    // Prime audio on first user gesture (required by iOS Safari)
    const onFirstTouch = () => { primeAudio(); window.removeEventListener("pointerdown", onFirstTouch); };
    window.addEventListener("pointerdown", onFirstTouch, { once: true });
    return () => {
      document.documentElement.style.background = prevHtml;
      document.body.style.background = prevBody;
      window.removeEventListener("pointerdown", onFirstTouch);
    };
  }, []);

  // Only show loading screen if session takes >400ms to load (avoids flash on fast navigation)
  useEffect(() => {
    if (session) { setShowLoading(false); return; }
    const t = setTimeout(() => setShowLoading(true), 400);
    return () => clearTimeout(t);
  }, [session]);

  // initial load
  useEffect(() => {
    if (!sessionId) return;
    if (isPreview) {
      const p = (searchParams.get("phase") as any) ?? "waiting";
      setPhase(p);
      return;
    }
    if (!studentId) {
      // never joined on this phone: only the code is needed, to send them to the join screen
      return watchRoom(sessionId, { session: setSession });
    }
    // Every mode's component renders below this one and watches the same room
    // (one shared connection), so this is also where a kick is noticed.
    return watchRoom(sessionId, {
      session: setSession,
      roster: r => {
        checkStanding(r?.me);
        if (!r) {
          // the saved player is gone (removed while away, or picked up on another phone)
          forgetStudent(sessionId);
          navigate("/join");
          return;
        }
        setStudents(r.students);
        setMe(r.me);
      },
      hack: targetId => { if (targetId === studentId) { playHackAlert(); setPhase("breach"); } },
    });
  }, [sessionId, studentId]);

  // Crypto Rush's own questions; the other modes load theirs.
  const isCrypto = !!session && (!session.settings?.mode || session.settings.mode === "crypto_rush");
  useEffect(() => {
    if (!sessionId || !studentId || isPreview || !isCrypto || questions.length) return;
    let gone = false;
    const load = () => loadQuestions(sessionId).then(qs => { if (!gone) setQuestions(qs); }, () => { if (!gone) setTimeout(load, 2000); });
    load();
    return () => { gone = true; };
  }, [sessionId, studentId, isCrypto]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opened on a device that never joined this game: send it to the join
  // screen with the code filled in rather than a game with no player.
  useEffect(() => {
    if (isPreview || studentId || !session?.code) return;
    navigate(`/join?code=${session.code}`, { replace: true });
  }, [session?.code, studentId]);

  // status sync
  useEffect(() => {
    if (!session || isPreview) return;
    if (session.status === "lobby") setPhase("waiting");
    else if (session.status === "finished") setPhase("done");
    else if (session.status === "running") {
      setPhase(prev => prev === "waiting" ? "question" : prev);
    } else if (session.status === "cancelled") {
      const ar = (session.settings?.lang ?? i18n.language) === "ar";
      toast.error(ar ? "أغلق المعلّم الردهة" : "The teacher closed the lobby");
      navigate("/join");
    }
  }, [session?.status]);

  // boot banner — printed once, the instant we know the session code
  useEffect(() => {
    if (!session || bootedRef.current) return;
    bootedRef.current = true; // ref, not state: survives StrictMode's double effect run
    const arNow = session.settings?.lang === "ar";
    pushLines([
      { text: arNow ? "تهيئة الطرفية..." : "booting terminal...", tone: "dim" },
      { text: arNow ? "تم رصد لاعب جديد!" : "New player detected!" },
      { text: `${arNow ? "جلسة #" : "session #"}${session.code}` },
      { text: arNow ? "بانتظار بدء المضيف" : "waiting for host to start", tone: "dim" },
    ]);
  }, [session]);

  // append one line per newly-seen player — never re-print, never remove.
  // A player who drops off the list keeps their line: the log is history, not state.
  useEffect(() => {
    if (!session || students.length === 0) return;
    const fresh = students.filter(s => !announcedRef.current.has(s.id));
    if (fresh.length === 0) return;
    fresh.forEach(s => announcedRef.current.add(s.id));
    const arNow = session.settings?.lang === "ar";
    pushLines(fresh.map(s => ({
      text: s.id === studentId
        ? `${s.name} ${arNow ? "متصل [أنت]" : "connected [you]"}`
        : `${s.name} ${arNow ? "متصل" : "connected"}`,
      tone: s.id === studentId ? ("white" as const) : ("green" as const),
    })));
  }, [students, session, studentId]);

  // Pin the terminal to its newest line. scrollTop on the log box only — never
  // scrollIntoView, which would scroll the document and shift the whole CRT frame.
  useEffect(() => {
    const el = logBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log.length, phase]);

  // Play game-over fanfare once when teacher ends the session
  useEffect(() => {
    if (phase === "done") playGameOver();
  }, [phase]);

  // pick a random new question whenever entering "question" phase
  useEffect(() => {
    if (phase !== "question" || questions.length === 0) return;
    const next = questions[Math.floor(Math.random() * questions.length)];
    setCurrentQ(next);
    setPicked(null);
    setOutput(null);
    attemptRef.current = newAttempt();
    startedAtRef.current = Date.now();
  }, [phase, qSeed, questions]);

  // Timer is OFF unless the teacher explicitly set a positive timePerQ.
  // null/undefined (the new default) means: no countdown, questions never expire.
  const timerEnabled = typeof session?.settings?.timePerQ === "number" && session.settings.timePerQ > 0;
  const duration = session?.settings?.timePerQ ?? 0;

  // per-question countdown — only runs (and only auto-advances) when enabled
  useEffect(() => {
    if (phase !== "question" || !currentQ || !timerEnabled) return;
    const t = setInterval(() => {
      const elapsed = (Date.now() - startedAtRef.current) / 1000;
      const left = Math.max(0, Math.ceil(duration - elapsed));
      setTimeLeft(left);
      if (left <= 0) { submitRef.current(-1); clearInterval(t); }
    }, 200);
    return () => clearInterval(t);
  }, [phase, currentQ, duration, timerEnabled]);

  // auto-advance after wrong/timeout
  useEffect(() => {
    if (phase !== "answered") return;
    const t = setTimeout(() => setQSeed(s => s + 1), 1400);
    const t2 = setTimeout(() => setPhase("question"), 1450);
    return () => { clearTimeout(t); clearTimeout(t2); };
  }, [phase]);

  const submit = async (idx: number) => {
    if (picked !== null || !currentQ || !me || !sessionId) return;
    playSelect();
    setPicked(idx);
    const attempt = attemptRef.current;
    const r = isPreview
      ? { correct: idx === MOCK_Q.correct_index, correct_index: MOCK_Q.correct_index!, deck: null, me }
      : await sendAnswer(sessionId, currentQ.id, idx, attempt);
    if (attempt !== attemptRef.current) return;
    // hacked, or the game ended, while the answer was on its way: that screen stays
    const move = (to: typeof phase) => setPhase(p => (p === "question" ? to : p));
    if (!r) {
      if (sessionRef.current?.status !== "running") return;
      if (idx < 0) { move("answered"); return; }
      toast.error(sessionRef.current?.settings?.lang === "ar" ? "ما وصلت إجابتك، جرّب مرة ثانية" : "Your answer didn't go through, try again");
      setPicked(null);
      return;
    }
    setCurrentQ(q => q && { ...q, correct_index: r.correct_index });
    setMe(r.me);
    setDeck(r.deck ?? null);
    if (r.correct) { playCorrect(); setTimeout(() => move("output"), 700); }
    else { playWrong(); move("wrong"); }
  };
  submitRef.current = submit;

  const nextQuestion = () => { setQSeed(s => s + 1); setPhase("question"); };

  // The server dealt the cards and pays out the one that was tapped.
  const onOutput = async (r: OutputResult, index: number) => {
    setOutput(r);
    if (!me) return;
    if (!isPreview) {
      const paid = asStudent<any>(sessionId!, "st_card", { p_index: index }).then(x => { if (x?.me) setMe(x.me); }, () => {});
      // hacking and a new password are only allowed once the card is registered
      if (r.kind === "hack" || r.kind === "password") await paid;
    }
    if (r.kind === "hack") { setPhase("hacking"); return; }
    if (r.kind === "password") { setPhase("repass"); return; }
    nextQuestion();
  };

  if (showLoading) return (
    <div className="theme-game terminal-screen min-h-screen text-foreground flex flex-col items-center justify-center font-mono gap-6">
      <div className="flex items-center gap-3">
        <div className="w-2 h-2 bg-[hsl(120_90%_62%)] rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
        <div className="w-2 h-2 bg-[hsl(120_90%_62%)] rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
        <div className="w-2 h-2 bg-[hsl(120_90%_62%)] rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
      </div>
      <p className="text-[hsl(120_90%_62%)] text-sm tracking-wider opacity-70">Connecting...</p>
    </div>
  );

  if (!session) return null;

  const ar = session.settings?.lang === "ar";

  // Route to mode-specific game
  const paused = <PausedOverlay session={session} ar={(session.settings?.lang ?? i18n.language) === "ar"} />;
  // Played at home: the student's own clock and the class board around the game.
  if (isAssignment(session.settings) && studentId) {
    const m = session.settings?.mode;
    if (m === "ghostrace") return (
      <AssignClock session={session} studentId={studentId}>
        {finish => <GhostRaceGame sessionId={sessionId!} studentId={studentId} onDone={finish} />}
      </AssignClock>
    );
    if (m === "guesswho") return (
      <AssignClock session={session} studentId={studentId}>
        {finish => <GuessWhoGame sessionId={sessionId!} studentId={studentId} onDone={finish} />}
      </AssignClock>
    );
    const inner = m === "dontlookdown"
      ? <DontLookDownGame sessionId={sessionId!} studentId={studentId} />
      : <ClassicGame sessionId={sessionId!} studentId={studentId} />;
    return <AssignClock session={session} studentId={studentId}>{inner}</AssignClock>;
  }
  if (session.settings?.mode === "hotpotato" && studentId) {
    return <><HotPotatoGame sessionId={sessionId!} studentId={studentId} />{paused}</>;
  }
  if (session.settings?.mode === "lavafloor" && studentId) {
    return <><LavaFloorGame sessionId={sessionId!} studentId={studentId} />{paused}</>;
  }
  if (session.settings?.mode === "classic" && studentId) {
    return <><ClassicGame sessionId={sessionId!} studentId={studentId} />{paused}</>;
  }
  if (session.settings?.mode === "humansvszombies" && studentId) {
    return <><HumansVsZombiesGame sessionId={sessionId!} studentId={studentId} />{paused}</>;
  }
  if (session.settings?.mode === "dontlookdown" && studentId) {
    return <><DontLookDownGame sessionId={sessionId!} studentId={studentId} />{paused}</>;
  }
  if (session.settings?.mode === "paintfight" && studentId) {
    return <><PaintFightGame sessionId={sessionId!} studentId={studentId} />{paused}</>;
  }

  return (
    <div className="theme-game terminal-screen crt-flicker min-h-[100dvh] font-mono flex flex-col overflow-hidden"
      style={{ color: "hsl(120 90% 62%)" }}>
      {/* Live-session view keyed to a one-off room code — nothing links to it
          and it's not in the sitemap, but noindex anyway as defense in depth. */}
      <Seo
        path={`/join/${sessionId}`}
        titleAr="جلسة لعب مباشرة"
        titleEn="Live Game Session"
        descriptionAr="جلسة لعب مباشرة على نحلها."
        descriptionEn="A live game session on nehelha."
        index={false}
      />
      {paused}
      <div className="pointer-events-none fixed inset-0 terminal-scanlines z-20" />
      <div className="pointer-events-none fixed inset-0 terminal-vignette z-20" />

      {/* minimal top strip — logo left, balance right, sits directly on the CRT glass */}
      <header className="relative shrink-0 flex items-center justify-between px-4 pt-3 pb-1 z-10">
        <img src={logoLight} alt="nehelha" className="h-6 w-6 object-contain" />
        <GainChip value={me ? me.crypto ?? 0 : null} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-sm font-bold tabular-nums overflow-hidden"
          style={{ color: "hsl(120 100% 68%)" }} popStyle={{ background: "hsl(120 100% 55%)", color: "#04140A" }}>
          ₿ {fmt(me?.crypto ?? 0)}
        </GainChip>
      </header>

      <main className="relative flex-1 flex flex-col min-h-0 overflow-hidden z-10">

        {/* WAITING — boot sequence + peer list ─────────────────────────────── */}
        {phase === "waiting" && (
          <div className="flex-1 flex flex-col min-h-0 max-w-md mx-auto w-full px-5 py-4">
            <h1
              className="shrink-0 font-pixel text-center leading-[1.7] mb-4"
              style={{ fontSize: "clamp(13px, 4vw, 18px)" }}
            >
              <span style={{ color: "hsl(120 90% 55%)" }}>WELCOME </span>
              <span style={{ color: "hsl(0 0% 96%)" }}>HACKER</span>
            </h1>

            {/* the terminal itself — scrolls down as lines are appended, like a real tty */}
            <div ref={logBoxRef} className="flex-1 min-h-0 overflow-y-auto text-sm leading-relaxed space-y-0.5">
              {log.map(l => (
                <div
                  key={l.id}
                  className="flex items-start gap-2"
                  style={{
                    color: l.tone === "white" ? "hsl(0 0% 96%)" : l.tone === "dim" ? "hsl(120 50% 44%)" : "hsl(120 80% 60%)",
                    // No index-derived delay: a stable per-line animation string means the
                    // browser runs it once on mount and never restarts it on later renders.
                    animation: "fade-up 0.22s cubic-bezier(0.16,1,0.3,1) both",
                  }}
                >
                  <span className="shrink-0" style={{ color: "hsl(120 50% 38%)" }}>{">"}</span>
                  <span className="min-w-0 break-words">{l.text}</span>
                </div>
              ))}
              {/* live prompt line — the only non-log row, always last */}
              <div className="flex items-start gap-2" style={{ color: "hsl(120 50% 44%)" }}>
                <span className="shrink-0" style={{ color: "hsl(120 50% 38%)" }}>{">"}</span>
                <span className="animate-pulse">_</span>
              </div>
            </div>

            <div className="shrink-0 mt-4 text-[11px] text-center" style={{ color: "hsl(120 50% 38%)" }}>
              {ar ? `[ ${students.length} متصل ]` : `[ ${students.length} connected ]`}
            </div>
          </div>
        )}

        {/* QUESTION / ANSWERED ──────────────────────────────────────────────── */}
        {(phase === "question" || phase === "answered") && currentQ && (
          <div className="flex-1 flex flex-col max-w-md mx-auto w-full px-5 py-4 gap-5 overflow-hidden">
            <div className="shrink-0 pt-2">
              {(currentQ as any).image_url && (
                <img
                  src={(currentQ as any).image_url}
                  alt=""
                  className="mb-3 max-h-[24vh] w-auto object-contain"
                  style={{ border: "1px solid hsl(120 100% 55% / 0.3)" }}
                />
              )}
              <p className="text-lg md:text-xl font-bold leading-snug" style={{ color: "hsl(0 0% 96%)" }}>
                {currentQ.text}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 flex-1 min-h-0 overflow-y-auto auto-rows-max content-center">
              {currentQ.options.map((opt, i) => {
                const isCorrect = i === currentQ.correct_index;
                const isPicked  = picked === i;
                const showResult = picked !== null && currentQ.correct_index != null;

                let border = "hsl(120 100% 55% / 0.55)";
                let color  = "hsl(120 90% 62%)";
                let anim   = "";
                let opacity = 1;
                let shadow = "shadow-[3px_3px_0_0_hsl(120_90%_62%_/_0.5)]";

                if (showResult) {
                  if (isCorrect) {
                    color = "hsl(0 0% 100%)";
                    anim = "ans-correct";
                    shadow = "shadow-[4px_4px_0_0_hsl(120_100%_55%)]";
                  } else if (isPicked) {
                    border = "hsl(0 85% 60%)";
                    color = "hsl(0 0% 100%)";
                    anim = "ans-wrong";
                    shadow = "shadow-[4px_4px_0_0_hsl(0_85%_60%)]";
                  } else {
                    opacity = 0.35;
                  }
                } else if (isPicked) {
                  color = "hsl(0 0% 96%)"; // sent, waiting for the verdict
                  shadow = "";
                }

                return (
                  <button
                    key={i}
                    disabled={picked !== null}
                    onClick={() => submit(i)}
                    className={cn("relative rounded-xl px-3 py-5 min-h-[72px] flex items-center justify-center font-bold text-sm leading-snug text-center transition-all active:scale-[0.97]", anim, shadow)}
                    style={{ border: `2px solid ${border}`, color, opacity, borderRadius: "12px" }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* DONE — shutdown log + leaderboard ────────────────────────────────── */}
        {phase === "done" && (() => {
          const myRank    = students.findIndex(s => s.id === studentId) + 1 || 1;
          const total     = students.length || 1;
          const top       = students.slice(0, 5);
          const isTop     = myRank === 1;
          const myBal     = me?.crypto ?? 0;

          return (
            <div className="flex-1 max-w-md mx-auto w-full px-5 py-4 flex flex-col gap-4 overflow-y-auto">
              <h1
                className="font-pixel text-center leading-[1.7] mb-1"
                style={{ fontSize: "clamp(12px, 3.6vw, 16px)" }}
              >
                <span style={{ color: "hsl(0 0% 96%)" }}>SESSION </span>
                <span style={{ color: "hsl(120 90% 55%)" }}>OVER</span>
              </h1>

              <div className="space-y-1 text-xs leading-relaxed" style={{ color: "hsl(120 80% 60%)" }}>
                <div>{">"} {ar ? "تفريغ المحافظ..." : "flushing wallets..."}</div>
                <div>{">"} {ar ? "حساب الترتيب..." : "computing leaderboard..."}</div>
                <div style={{ color: "hsl(0 0% 96%)" }}>
                  {">"} {isTop
                    ? (ar ? "أنت أفضل مخترق!" : "you're the top hacker!")
                    : (ar ? `ترتيبك #${myRank} من ${total}` : `you ranked #${myRank} of ${total}`)}
                </div>
              </div>

              <div className="text-sm py-2" style={{ color: "hsl(120 90% 62%)" }}>
                {">"} {ar ? "رصيدك النهائي" : "your final balance"}:{" "}
                <span className="font-bold" style={{ color: "hsl(0 0% 96%)" }}>₿{myBal.toLocaleString()}</span>
              </div>

              <div>
                <div className="text-[11px] mb-1.5" style={{ color: "hsl(120 50% 38%)" }}>
                  {ar ? "الترتيب" : "leaderboard"}
                </div>
                <div className="space-y-1">
                  {top.map((s: any, i: number) => {
                    const isMe = s.id === studentId;
                    return (
                      <div
                        key={s.id}
                        className="flex items-center gap-2 text-sm px-1 py-1"
                        style={{ color: isMe ? "hsl(0 0% 96%)" : "hsl(120 70% 55%)" }}
                      >
                        <span style={{ color: "hsl(120 50% 38%)" }}>{i + 1}.</span>
                        <span className="flex-1 truncate font-bold">{s.name}{isMe && " ←"}</span>
                        <span className="tabular-nums font-bold">₿{(s.crypto ?? 0).toLocaleString()}</span>
                      </div>
                    );
                  })}
                  {myRank > 5 && (
                    <div className="flex items-center gap-2 text-sm px-1 py-1" style={{ color: "hsl(0 0% 96%)" }}>
                      <span style={{ color: "hsl(120 50% 38%)" }}>{myRank}.</span>
                      <span className="flex-1 truncate font-bold">{me?.name} ←</span>
                      <span className="tabular-nums font-bold">₿{myBal.toLocaleString()}</span>
                    </div>
                  )}
                </div>
              </div>

              {sessionId && studentId && (
                <MissedReview sessionId={sessionId} studentId={studentId} ar={ar} tone="dark" className="self-center mt-auto" />
              )}
              <button
                onClick={() => navigate("/join")}
                className="mt-auto py-3 text-sm font-bold"
                style={{ border: "2px solid hsl(120 100% 55% / 0.5)", color: "hsl(120 90% 62%)" }}
              >
                [ {ar ? "خروج" : "exit"} ]
              </button>
            </div>
          );
        })()}

        {phase === "output" && me && (
          <OutputCards deck={deck ?? undefined} onPick={onOutput} picked={output} ar={ar} />
        )}

        {phase === "repass" && me && (
          <NewPassword ar={ar} current={me.password} onDone={async (pwd) => {
            if (!isPreview) tellServer(sessionId!, "st_password", { p_password: pwd });
            setMe((m: any) => m && { ...m, password: pwd });
            nextQuestion();
          }} />
        )}

        {phase === "hacking" && me && (
          <HackingFlow
            students={students.filter(s => s.id !== me.id)}
            sessionId={sessionId!}
            onDone={nextQuestion}
            ar={ar}
          />
        )}
      </main>

      {phase === "wrong" && currentQ && (
        <WrongScreen
          ar={ar}
          timedOut={picked === -1}
          answer={currentQ.options[currentQ.correct_index ?? -1] ?? ""}
          onNext={nextQuestion}
        />
      )}

      {phase === "breach" && me && (
        <BreachModal me={me} ar={ar} onDone={async () => {
          if (!isPreview) tellServer(sessionId!, "st_breach_done");
          nextQuestion();
        }} />
      )}
    </div>
  );
};
export default Game;
