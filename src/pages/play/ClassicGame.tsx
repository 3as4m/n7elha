import { useEffect, useRef, useState } from "react";
import { NAFS_LEVELS } from "@/lib/nafs";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "@/components/ui/sonner";
import { loadQuestions, loadReview, newAttempt, sendAnswer, watchRoom, type PhoneQuestion } from "@/lib/studentApi";
import { GainChip } from "@/components/game/GameFeedback";
import { cn } from "@/lib/utils";
import { Star, LogOut } from "lucide-react";
import QuestionImage from "@/components/game/QuestionImage";
import { playSelect, playCorrect, playWrong, playGameOver, primeAudio } from "@/lib/sound";
import { Avatar } from "@/components/Avatar";
import { Buddy, ShapeField, type Mood } from "@/components/site/Buddy";
import { BUDDY_SHAPES, type BuddyShape } from "@/components/site/buddyShapes";
import { PaperSheet } from "@/components/site/PaperSheet";
import { ClassicPodium } from "@/components/game/ClassicPodium";
import MissedReview from "@/components/game/MissedReview";

type Q = PhoneQuestion;
type Phase = "waiting" | "question" | "answered" | "finished" | "done";

const fmt = (n: number) => n.toLocaleString();

// Speed scoring (100 to 1000 points, faster earns more) happens on the server, in st_answer.

// DEV-ONLY PREVIEW HARNESS — /join/preview?preview=1&mode=classic&phase=waiting|question|answered|finished|done
// (&lang=ar for Arabic, &pick=1 to hold a right answer, &pick=0 a wrong one)
const MOCK_STUDENTS = [
  { id: "s1", name: "Sara",   crypto: 3840, correct_answers: 8, total_answers: 9 },
  { id: "s2", name: "Omar",   crypto: 3100, correct_answers: 7, total_answers: 9 },
  { id: "me", name: "You",    crypto: 2750, correct_answers: 5, total_answers: 9 },
  { id: "s4", name: "Lina",   crypto: 1900, correct_answers: 4, total_answers: 9 },
  { id: "s5", name: "Yousef", crypto:  900, correct_answers: 2, total_answers: 9 },
];
const MOCK_Q: Q = {
  id: "q1", position: 0, correct_index: 1,
  text: "Which planet is known as the Red Planet?",
  options: ["Venus", "Mars", "Jupiter", "Saturn"],
  // &img=<url> to see the question with a picture
  ...(new URLSearchParams(location.search).get("img") && import.meta.env.DEV ? { image_url: new URLSearchParams(location.search).get("img")! } : {}),
};
const MOCK_SESSION = { id: "preview", code: "DEMO", quiz_id: "mock", status: "running", settings: { lang: "en", timePerQ: 20 } };

// The site's palette (landing, buddies, cut paper)
const CREAM = "#F3E7C9";
const SLATE = "#2B3F45";
const INK = "#14282D";
const TEAL = "#0E7C7B";
const LIME = "#A9CB1E";
const CORAL = "#E8794A";
const HAND = "'ArslanWessam', 'Almarai', sans-serif";

// Each answer is a color and one of the buddy shapes, so "the coral heart" is
// as easy to find on the phone as "answer 2". On the reveal the right one gets
// a face.
const ANSWERS: { bg: string; fg: string; shape: BuddyShape }[] = [
  { bg: TEAL, fg: "#FFFFFF", shape: "splash" },
  { bg: CORAL, fg: INK, shape: "heart" },
  { bg: LIME, fg: INK, shape: "pinwheel" },
  { bg: SLATE, fg: "#FFFFFF", shape: "bows" },
];

const Glyph = ({ shape, color, className }: { shape: BuddyShape; color: string; className?: string }) => (
  <svg aria-hidden viewBox="-1.05 -1.05 2.1 2.1" className={className}><path d={BUDDY_SHAPES[shape].d} fill={color} /></svg>
);

interface Props { sessionId: string; studentId: string; }

const ClassicGame = ({ sessionId, studentId }: Props) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isPreview = searchParams.get("preview") === "1" && searchParams.get("mode") === "classic";
  const { i18n } = useTranslation();
  const [session,   setSession]   = useState<any>(isPreview ? { ...MOCK_SESSION, settings: { ...MOCK_SESSION.settings, lang: searchParams.get("lang") ?? "en" } } : null);
  const [questions, setQuestions] = useState<Q[]>(isPreview ? [MOCK_Q] : []);
  const [students,  setStudents]  = useState<any[]>(isPreview ? MOCK_STUDENTS : []);
  const [me,        setMe]        = useState<any>(isPreview ? MOCK_STUDENTS[2] : null);
  const [phase, setPhase] = useState<Phase>(isPreview ? ((searchParams.get("phase") as any) ?? "waiting") : "waiting");
  const previewPick = isPreview && searchParams.get("pick") != null ? Number(searchParams.get("pick")) : null;
  const [picked,   setPicked]   = useState<number | null>(previewPick);
  const ar = session?.settings?.lang === "ar";
  // what the last answer earned, for the feedback strip under the answers
  const [result,   setResult]   = useState<{ correct: boolean; points: number; timeout: boolean } | null>(
    previewPick != null ? { correct: previewPick === MOCK_Q.correct_index, points: previewPick === MOCK_Q.correct_index ? 840 : 0, timeout: false } : null);
  const [currentQ, setCurrentQ] = useState<Q | null>(isPreview ? MOCK_Q : null);
  const [qSeed,    setQSeed]    = useState(0);
  const startedAtRef = useRef<number>(isPreview ? Date.now() : 0);
  const attemptRef   = useRef("");   // one per question shown (see sendAnswer)
  const statusRef    = useRef<string>();
  const [loadTry, setLoadTry] = useState(0);
  const [asked, setAsked] = useState(0);   // the number on the question
  // Homework (settings.assign) and Nafs practice: every question once (Nafs in
  // level order, homework at random), picking up after a reload from what this
  // student has already answered.
  const answeredIds  = useRef<Set<string>>(new Set());
  const submitRef     = useRef<(idx: number) => void>(() => {});

  useEffect(() => {
    const onFirstTouch = () => { primeAudio(); window.removeEventListener("pointerdown", onFirstTouch); };
    window.addEventListener("pointerdown", onFirstTouch, { once: true });
    return () => window.removeEventListener("pointerdown", onFirstTouch);
  }, []);

  // initial load
  useEffect(() => {
    if (!sessionId) return;
    if (isPreview) {
      setPhase((searchParams.get("phase") as any) ?? "waiting");
      return;
    }
    let gone = false;
    (async () => {
      // what's already answered first, so a reload never re-asks a homework question
      const { rows } = await loadReview(sessionId);
      if (gone) return;
      answeredIds.current = new Set(rows.map(r => r.question_id));
      setAsked(rows.length);
      const qs = await loadQuestions(sessionId);
      if (!gone) setQuestions(qs);
    })().catch(() => { if (!gone) setTimeout(() => setLoadTry(n => n + 1), 2000); });
    return () => { gone = true; };
  }, [sessionId, studentId, loadTry]);

  // the game and the class, live
  useEffect(() => {
    if (!sessionId || isPreview) return;
    return watchRoom(sessionId, {
      session: setSession,
      roster: r => { if (r) { setStudents(r.students); setMe(r.me); } },
    });
  }, [sessionId, studentId]);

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

  useEffect(() => {
    if (phase === "done") playGameOver();
  }, [phase]);

  // a Nafs quiz (questions tagged with a level) is a placement test: one pass, easiest level first
  const nafsRun = questions.some(q => q.nafs_level);
  const oneEach = !!session?.settings?.assign || nafsRun;
  const levelRank = (q: Q) => (NAFS_LEVELS as readonly string[]).indexOf(q.nafs_level ?? "");

  // pick question
  useEffect(() => {
    if (phase !== "question" || questions.length === 0 || isPreview) return;
    const pool = oneEach ? questions.filter(q => !answeredIds.current.has(q.id)) : questions;
    if (!pool.length) {
      // homework: AssignClock takes over with the board; live Nafs: show the student their result
      setCurrentQ(null);
      if (!session?.settings?.assign) setPhase("finished");
      return;
    }
    const next = nafsRun
      ? [...pool].sort((a, b) => levelRank(a) - levelRank(b) || a.position - b.position)[0]
      : pool[Math.floor(Math.random() * pool.length)];
    setCurrentQ(next);
    setPicked(null);
    setResult(null);
    attemptRef.current = newAttempt();
    setAsked(n => n + 1);
    startedAtRef.current = Date.now();
  }, [phase, qSeed, questions]);

  // Timer is opt-in per session (HostGame). Absent/null => no countdown at all.
  // `duration` stays a nominal 20s when it's off purely so speed scoring below
  // keeps its curve — nothing auto-expires unless timerEnabled.
  const timerEnabled = typeof session?.settings?.timePerQ === "number" && session.settings.timePerQ > 0;
  const duration = session?.settings?.timePerQ ?? 20;

  const submit = async (idx: number) => {
    if (picked !== null || !currentQ || !me || !sessionId) return;
    playSelect();
    setPicked(idx);
    const attempt = attemptRef.current;
    // The server knows the right answer and the points; the phone finds out here.
    const r = isPreview
      ? { correct: idx === MOCK_Q.correct_index, correct_index: MOCK_Q.correct_index!, points: idx === MOCK_Q.correct_index ? 840 : 0, me }
      : await sendAnswer(sessionId, currentQ.id, idx, attempt, Date.now() - startedAtRef.current);
    if (attempt !== attemptRef.current) return;
    if (!r) {
      if (statusRef.current !== "running") return;
      toast.error(ar ? "ما وصلت إجابتك، جرّب مرة ثانية" : "Your answer didn't go through, try again");
      if (idx < 0) setPhase("answered"); else setPicked(null);
      return;
    }
    answeredIds.current.add(currentQ.id);
    setCurrentQ(q => q && { ...q, correct_index: r.correct_index });
    setResult({ correct: r.correct, points: r.points, timeout: idx < 0 });
    if (r.correct) playCorrect(); else playWrong();
    setMe(r.me);
    setTimeout(() => setPhase(p => (p === "question" ? "answered" : p)), 700);
  };
  submitRef.current = submit;

  // countdown -> auto-submit on timeout (only when the teacher enabled a timer)
  useEffect(() => {
    if (!timerEnabled || phase !== "question" || !currentQ) return;
    const t = setInterval(() => {
      const elapsed = (Date.now() - startedAtRef.current) / 1000;
      if (elapsed >= duration) { submitRef.current(-1); clearInterval(t); }
    }, 200);
    return () => clearInterval(t);
  }, [timerEnabled, phase, currentQ, duration]);

  // auto-advance after reveal
  useEffect(() => {
    if (phase !== "answered" || isPreview) return;
    const t = setTimeout(() => { setQSeed(s => s + 1); setPhase(p => (p === "answered" ? "question" : p)); }, 1600);
    return () => clearTimeout(t);
  }, [phase]);

  statusRef.current = session?.status;
  if (!session) return (
    <div className="min-h-[100dvh] grid place-items-center" style={{ background: CREAM }}>
      <Buddy shape="pebble" color={TEAL} mood="smile" faceColor={CREAM} className="w-16 animate-pulse" />
    </div>
  );

  const NB = "border-2 border-[hsl(var(--nb-border))]";

  return (
    <div className="relative isolate min-h-[100dvh] flex flex-col overflow-hidden" style={{ background: CREAM, color: SLATE }}>
      <ShapeField color="#E8D6AE" />

      {/* top strip: who you are, and your points */}
      <header className="relative z-10 shrink-0 flex items-center justify-between gap-3 px-4 pt-4 pb-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {me && <Avatar name={me.name} colorIndex={me.avatar_color} faceIndex={me.avatar_face} size={36} />}
          <span dir="auto" className="font-extrabold text-[15px] truncate">{me?.name ?? "—"}</span>
        </div>
        <GainChip value={me ? me.crypto ?? 0 : null}
          className={cn("flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-black text-[15px] tabular-nums overflow-hidden shrink-0", NB, "shadow-[3px_3px_0_0_hsl(var(--nb-border))]")}
          style={{ background: "#FFFFFF", color: SLATE }} popStyle={{ background: LIME, color: INK }}>
          <Star className="h-4 w-4" style={{ fill: LIME, color: LIME }} />
          {fmt(me?.crypto ?? 0)}
        </GainChip>
      </header>

      <main className="relative z-10 flex-1 flex flex-col min-h-0 px-4">

        {/* WAITING ──────────────────────────────────────────────────────────── */}
        {phase === "waiting" && (
          <div className="flex-1 flex flex-col max-w-md mx-auto w-full py-6 overflow-y-auto">
            <h1 className="text-[48px] leading-none text-center" style={{ fontFamily: HAND }}>
              {ar ? "استعد!" : "Get ready!"}
            </h1>
            <p className="mt-3 text-center text-[14px] font-bold opacity-60">
              <span dir="ltr">#{session.code}</span>
              <span className="mx-2">·</span>
              {ar ? `${students.length} في الفصل` : `${students.length} in class`}
            </p>

            {/* the class, as buddies: no boxes */}
            <div className="mt-8 flex flex-wrap justify-center gap-x-4 gap-y-5">
              {students.map((s, i) => {
                const isMe = s.id === studentId;
                return (
                  <div key={s.id} className="flex w-[72px] flex-col items-center"
                    style={{ animation: `fade-up 0.35s cubic-bezier(0.16,1,0.3,1) ${Math.min(i * 45, 600)}ms both` }}>
                    <Avatar name={s.name} colorIndex={s.avatar_color} faceIndex={s.avatar_face} size={isMe ? 58 : 48} />
                    <span dir="auto" className={cn("mt-1.5 max-w-full truncate text-[12.5px]", isMe ? "font-black" : "font-bold opacity-75")} style={isMe ? { color: TEAL } : undefined}>
                      {s.name}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-auto pt-10 flex flex-col items-center gap-3">
              <div className="flex items-end gap-1.5" dir="ltr">
                {(["splash", "pebble", "heart"] as BuddyShape[]).map((sh, i) => (
                  <Buddy key={sh} shape={sh} color={[LIME, TEAL, CORAL][i]} mood={(["grin", "happy", "oh"] as Mood[])[i]} faceColor={i === 1 ? CREAM : undefined}
                    className="w-9 animate-bounce" style={{ animationDelay: `${i * 160}ms`, animationDuration: "1.4s" }} />
                ))}
              </div>
              <span className="text-[14px] font-bold opacity-60">{ar ? "بانتظار المعلّم يبدأ اللعبة" : "Waiting for the teacher to start"}</span>
            </div>
          </div>
        )}

        {/* QUESTION / ANSWERED ──────────────────────────────────────────────── */}
        {(phase === "question" || phase === "answered") && currentQ && (
          <div className="flex-1 flex flex-col max-w-md mx-auto w-full pt-3 pb-5 gap-5 min-h-0">
            <PaperSheet color="#FFFDF6" tilt={-1.2} edge={asked} className="shrink-0">
              <div className="px-6 pt-5 pb-6">
                <span className="block text-center text-[12px] font-black tracking-wide" style={{ color: TEAL }}>
                  {ar ? `سؤال ${Math.max(1, asked)}` : `Question ${Math.max(1, asked)}`}
                </span>
                {currentQ.image_url && (
                  <QuestionImage src={currentQ.image_url} ar={ar} className="mt-4" imgClassName="max-h-[min(30dvh,calc(100dvh-520px))]" />
                )}
                <p dir="auto" className="mt-2 text-[20px] sm:text-[22px] font-extrabold text-center leading-snug" style={{ color: SLATE }}>
                  {currentQ.text}
                </p>
                {timerEnabled && picked === null && (
                  <div className="mt-4 h-2 rounded-full overflow-hidden" style={{ background: "rgba(43,63,69,0.12)" }}>
                    <div key={currentQ.id + qSeed} className="h-full rounded-full origin-left"
                      style={{ background: TEAL, animation: `classic-timer ${duration}s linear forwards` }} />
                  </div>
                )}
              </div>
            </PaperSheet>

            <div className={cn("grid grid-cols-2 gap-3 content-center flex-1 min-h-0", currentQ.image_url ? "auto-rows-[minmax(64px,76px)]" : "auto-rows-[minmax(112px,140px)]")}>
              {currentQ.options.map((opt, i) => {
                const a = ANSWERS[i % ANSWERS.length];
                const isCorrect = i === currentQ.correct_index;
                const isPicked = picked === i;
                const shown = picked !== null && currentQ.correct_index != null;
                const dim = shown && !isCorrect && !isPicked;
                return (
                  <div key={i} className="grid" style={{ animation: `fade-up 0.35s cubic-bezier(0.16,1,0.3,1) ${i * 60}ms both` }}>
                  <button
                    disabled={picked !== null}
                    onClick={() => submit(i)}
                    className={cn(
                      "relative rounded-[26px] flex items-center justify-center text-center font-extrabold text-[16px] leading-snug transition-all duration-300",
                      currentQ.image_url ? "py-2 ps-12 pe-3" : "px-3 pt-10 pb-4",
                      NB,
                      !shown && (isPicked ? "translate-x-[3px] translate-y-[3px] !shadow-none" : "active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"),
                      shown && isCorrect ? "scale-[1.03] shadow-[6px_6px_0_0_hsl(var(--nb-border))]" : "shadow-[4px_4px_0_0_hsl(var(--nb-border))]",
                    )}
                    style={{ background: a.bg, color: a.fg, opacity: dim ? 0.28 : 1 }}
                  >
                    <span className={cn("absolute start-3 w-8 h-8", currentQ.image_url ? "top-1/2 -translate-y-1/2" : "top-2.5")}>
                      {shown && (isCorrect || isPicked)
                        ? <Buddy shape={a.shape} color={CREAM} mood={isCorrect ? "grin" : "meh"} className="w-8 h-8" />
                        : <Glyph shape={a.shape} color={a.fg} className="w-8 h-8 opacity-80" />}
                    </span>
                    <span dir="auto">{opt}</span>
                  </button>
                  </div>
                );
              })}
            </div>

            {/* what that answer earned */}
            <div className="shrink-0 h-[68px]">
              {result && (
                <div style={{ animation: "fade-up 0.3s cubic-bezier(0.16,1,0.3,1) both" }}>
                  <PaperSheet color={result.correct ? LIME : CORAL} tilt={result.correct ? 1.2 : -1.2} edge={result.correct ? 0 : 1}>
                    <div className="flex items-center justify-center gap-3 px-5 py-3">
                      <Buddy shape={result.correct ? "splash" : "pebble"} color={CREAM} mood={result.correct ? "grin" : "oh"} className="w-10 h-10 shrink-0" />
                      <span className="text-[26px] leading-none" style={{ fontFamily: HAND, color: INK }}>
                        {result.correct
                          ? (ar ? "صح!" : "Right!")
                          : result.timeout ? (ar ? "خلص الوقت" : "Time's up") : (ar ? "مو هذي" : "Not that one")}
                      </span>
                      {result.correct && <span dir="ltr" className="font-black text-[20px] tabular-nums" style={{ color: INK }}>+{fmt(result.points)}</span>}
                    </div>
                  </PaperSheet>
                </div>
              )}
            </div>
          </div>
        )}

        {/* FINISHED (Nafs, live): every question answered ──────────────────── */}
        {phase === "finished" && (
          <div className="flex-1 max-w-md mx-auto w-full py-10 flex flex-col items-center justify-center gap-5 text-center">
            {me && <Avatar name={me.name} colorIndex={me.avatar_color} faceIndex={me.avatar_face} size={120} />}
            <h1 className="text-[40px] leading-tight" style={{ fontFamily: HAND }}>{ar ? "خلّصت كل الأسئلة!" : "You answered them all!"}</h1>
            <p className="text-[15px] font-bold opacity-60">{ar ? "انتظر لين يخلص الباقين" : "Wait for the others to finish"}</p>
          </div>
        )}

        {/* DONE ─────────────────────────────────────────────────────────────── */}
        {phase === "done" && (() => {
          const ranked = [...students].sort((a, b) => (b.crypto ?? 0) - (a.crypto ?? 0));
          const myRank = ranked.findIndex(s => s.id === studentId) + 1 || 1;
          const rest = ranked.slice(3, 8);
          return (
            <div className="flex-1 max-w-md mx-auto w-full py-4 flex flex-col overflow-y-auto">
              <h1 className="text-[44px] leading-none text-center" style={{ fontFamily: HAND }}>
                {ar ? "انتهت اللعبة!" : "Game over!"}
              </h1>
              <p className="mt-3 text-center text-[15px] font-extrabold" style={{ color: TEAL }}>
                {ar ? `أنت في المركز ${myRank} من ${ranked.length}` : `You placed ${myRank} of ${ranked.length}`}
              </p>

              <div className="mt-8"><ClassicPodium ranked={ranked} meId={studentId} ar={ar} /></div>

              {(rest.length > 0 || myRank > 8) && (
                <ol className="mt-8">
                  {rest.map((s, i) => {
                    const isMe = s.id === studentId;
                    return (
                      <li key={s.id} className={cn("flex items-center gap-3 px-3 py-2.5 border-b border-black/10", isMe && "rounded-2xl border-transparent")}
                        style={isMe ? { background: "rgba(169,203,30,0.35)" } : undefined}>
                        <span className="w-6 text-center font-black tabular-nums opacity-50">{i + 4}</span>
                        <Avatar name={s.name} colorIndex={s.avatar_color} faceIndex={s.avatar_face} size={34} />
                        <span dir="auto" className="flex-1 truncate font-extrabold text-[15px]">{s.name}</span>
                        <span className="font-black tabular-nums text-[15px]">{fmt(s.crypto ?? 0)}</span>
                      </li>
                    );
                  })}
                  {myRank > 8 && me && (
                    <li className="mt-2 flex items-center gap-3 px-3 py-2.5 rounded-2xl" style={{ background: "rgba(169,203,30,0.35)" }}>
                      <span className="w-6 text-center font-black tabular-nums opacity-50">{myRank}</span>
                      <Avatar name={me.name} colorIndex={me.avatar_color} faceIndex={me.avatar_face} size={34} />
                      <span dir="auto" className="flex-1 truncate font-extrabold text-[15px]">{me.name}</span>
                      <span className="font-black tabular-nums text-[15px]">{fmt(me.crypto ?? 0)}</span>
                    </li>
                  )}
                </ol>
              )}

              <div className="mt-auto pt-8 flex flex-col items-center gap-4">
                <MissedReview sessionId={sessionId} studentId={studentId} ar={ar} />
                <button
                  onClick={() => navigate("/join")}
                  className={cn("w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-full font-extrabold text-[15px] text-white transition-all", NB,
                    "shadow-[4px_4px_0_0_hsl(var(--nb-border))] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0_0_hsl(var(--nb-border))]")}
                  style={{ background: SLATE }}
                >
                  <LogOut className="h-4 w-4" />
                  {ar ? "خروج" : "Exit"}
                </button>
              </div>
            </div>
          );
        })()}
      </main>
    </div>
  );
};

export default ClassicGame;
