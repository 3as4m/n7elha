import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "@/components/ui/sonner";
import { asStudent, loadQuestions, newAttempt, sendAnswer, tellServer, watchRoom, type PhoneQuestion } from "@/lib/studentApi";
import { playSelect, playCorrect, playWrong, playBrick, playGameOver, primeAudio } from "@/lib/sound";
import MissedReview from "@/components/game/MissedReview";
import { LavaBackdrop, LavaQuestionView, LavaWrongScreen } from "@/components/game/LavaPhone";
import { LF_MODES, builtHeight, towerName, isOut, type LfMode, type Tower } from "@/lib/lavaFloor";

// ── Lava Floor — phone ───────────────────────────────────────────────────────
// Just the questions. The game is played in the room, so the towers and the
// lava are on the projector only. A correct answer lays a brick on the
// student's tower (or, while it's under the lava, counts toward climbing out);
// a wrong one shows the red screen with the right answer. The server marks the
// answer and lays the brick, so both show once it replies. The projector moves
// the lava and referees; this screen only sends answers. Rules: lavaFloor.ts.

type Phase = "waiting" | "question" | "correct" | "wrong" | "done";
type Student = { id: string; name: string; lf_tower: string | null; crypto: number | null };

const C = {
  bg: "#160C22", card: "#231229", line: "#41244A", text: "#F5EBD2", dim: "rgba(245,235,210,0.55)",
  lime: "#C6F04A",
};

interface Props { sessionId: string; studentId: string; }

const LavaFloorGame = ({ sessionId, studentId }: Props) => {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const [session, setSession] = useState<any>(null);
  const [questions, setQuestions] = useState<PhoneQuestion[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [towers, setTowers] = useState<Tower[]>([]);
  const [phase, setPhase] = useState<Phase>("waiting");
  const [q, setQ] = useState<PhoneQuestion | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);

  const deckRef = useRef<PhoneQuestion[]>([]);
  const attemptRef = useRef("");  // one id per question shown
  const aliveRef = useRef(true);
  const answerRef = useRef<(idx: number) => void>(() => {});
  const qStartRef = useRef(0);
  const pickedRef = useRef<number | null>(null);
  const assignedRef = useRef(false);
  const statusRef = useRef<string | undefined>();
  statusRef.current = session?.status;

  const settings = session?.settings ?? {};
  const ar = (settings.lang ?? i18n.language) === "ar";
  const mode: LfMode = settings.lfMode ?? "class";
  const me = students.find(s => s.id === studentId) ?? null;
  const myTower = towers.find(t => t.id === me?.lf_tower) ?? null;

  // ── load + live updates ────────────────────────────────────────────────────
  useEffect(() => {
    aliveRef.current = true;
    const onFirstTouch = () => primeAudio();
    window.addEventListener("pointerdown", onFirstTouch, { once: true });
    let retry: ReturnType<typeof setTimeout> | undefined;
    const fetchQuestions = () => loadQuestions(sessionId).then(
      qs => { if (aliveRef.current) setQuestions(qs); },
      () => { if (aliveRef.current) retry = setTimeout(fetchQuestions, 2000); },
    );
    const loadTowers = () => {
      asStudent<Tower[]>(sessionId, "st_towers")
        .then(t => { if (t && aliveRef.current) setTowers(t); }, () => {}); // the next ping or poll tries again
    };
    fetchQuestions();
    loadTowers();
    // A null roster means this player was removed; Game.tsx handles that.
    const stop = watchRoom(sessionId, {
      session: s => setSession(s),
      roster: r => { if (r) setStudents(r.students); },
      towers: loadTowers,
    });
    return () => {
      aliveRef.current = false;
      clearTimeout(retry);
      stop();
      window.removeEventListener("pointerdown", onFirstTouch);
    };
  }, [sessionId]);

  // Joined after the start (or the host's assignment missed us): get a tower.
  useEffect(() => {
    if (session?.status !== "running" || !me || me.lf_tower || assignedRef.current) return;
    assignedRef.current = true;
    tellServer(sessionId, "st_tower_assign");
  }, [session?.status, me?.lf_tower]);

  // ── phase from the session ─────────────────────────────────────────────────
  useEffect(() => {
    if (!session) return;
    if (session.status === "lobby") setPhase("waiting");
    else if (session.status === "running") setPhase(p => (p === "waiting" ? "question" : p));
    else if (session.status === "finished") { setPhase("done"); playGameOver(); }
    else if (session.status === "cancelled") {
      toast.error(ar ? "أغلق المعلّم الردهة" : "The teacher closed the lobby");
      navigate("/join");
    }
  }, [session?.status]);

  // ── questions: a shuffled deck, so nothing repeats until all have been seen ─
  const nextQuestion = () => {
    if (!questions.length || statusRef.current !== "running") return;
    if (!deckRef.current.length) deckRef.current = [...questions].sort(() => Math.random() - 0.5);
    setQ(deckRef.current.pop()!);
    setPicked(null);
    setTimedOut(false);
    pickedRef.current = null;
    attemptRef.current = newAttempt();
    qStartRef.current = Date.now();
    setPhase("question");
  };
  useEffect(() => { if (phase === "question" && !q) nextQuestion(); }, [phase, questions.length]);

  const timerOn = typeof settings.timePerQ === "number" && settings.timePerQ > 0;
  useEffect(() => {
    if (!timerOn || phase !== "question" || !q) return;
    const t = setInterval(() => {
      const left = Math.max(0, Math.ceil(settings.timePerQ - (Date.now() - qStartRef.current) / 1000));
      setTimeLeft(left);
      if (left <= 0 && pickedRef.current === null) { clearInterval(t); answerRef.current(-1); }
    }, 200);
    return () => clearInterval(t);
  }, [phase, q, timerOn]);

  // The server marks the pick and lays the brick; nothing is revealed until it replies.
  const answer = async (idx: number) => {
    if (!q || !me || pickedRef.current !== null) return;
    pickedRef.current = idx;
    setPicked(idx);
    playSelect();

    const question = q;
    const attempt = attemptRef.current;
    const r = await sendAnswer(sessionId, question.id, idx, attempt, Date.now() - qStartRef.current);
    if (!aliveRef.current) return;
    if (r) setStudents(list => list.map(s => (s.id === r.me.id ? r.me : s)));
    if (attemptRef.current !== attempt || statusRef.current !== "running") return;

    if (!r) {
      if (idx < 0) { nextQuestion(); return; }
      pickedRef.current = null;
      setPicked(null);
      qStartRef.current = Date.now(); // a fresh countdown for the retry
      toast.error(ar ? "ما وصلت إجابتك، جرّب مرة ثانية" : "Your answer didn't go through, try again");
      return;
    }

    setQ({ ...question, correct_index: r.correct_index });
    if (r.correct) {
      playCorrect(); playBrick();
      navigator.vibrate?.(30);
      setPhase("correct");
      setTimeout(nextQuestion, 650);
    } else {
      playWrong();
      setTimedOut(idx < 0);
      setPhase("wrong");   // straight to the red screen; it moves on by itself
    }
  };
  answerRef.current = answer;

  const modeInfo = LF_MODES.find(m => m.id === mode)!;
  const font = { fontFamily: "'Outfit', 'Almarai', system-ui, sans-serif" };

  // ── waiting ────────────────────────────────────────────────────────────────
  if (phase === "waiting") {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-5 px-6 text-center" style={{ ...font, background: C.bg, color: C.text }} dir={ar ? "rtl" : "ltr"}>
        <div className="text-sm tracking-widest opacity-60">{ar ? "الأرضية حمم" : "The floor is lava"}</div>
        <div className="text-3xl font-black">{me?.name ?? ""}</div>
        <div className="rounded-2xl px-5 py-4 max-w-sm" style={{ background: C.card, border: `2px solid ${C.line}` }}>
          <div className="font-bold" style={{ color: C.lime }}>{ar ? modeInfo.nameAr : modeInfo.nameEn}</div>
          <div className="text-sm mt-1.5 leading-relaxed" style={{ color: C.dim }}>{ar ? modeInfo.descAr : modeInfo.descEn}</div>
        </div>
        <div className="text-sm" style={{ color: C.dim }}>
          {ar ? `${students.length} في الغرفة · ننتظر المعلم` : `${students.length} in the room · waiting for the teacher`}
        </div>
      </div>
    );
  }

  // ── done ───────────────────────────────────────────────────────────────────
  if (phase === "done") {
    return (
      <div className="fixed inset-0 overflow-y-auto" style={{ ...font, background: C.bg, color: C.text }} dir={ar ? "rtl" : "ltr"}>
        <div className="max-w-md mx-auto px-5 py-10 flex flex-col items-center gap-5 text-center">
          <div className="text-sm opacity-60">{ar ? "انتهى الوقت" : "Time's up"}</div>
          <div className="text-4xl font-black" style={{ color: C.lime }}>
            {ar ? `وضعت ${me?.crypto ?? 0} مكعب` : `You laid ${me?.crypto ?? 0} bricks`}
          </div>
          {myTower && (
            <div className="text-sm" style={{ color: C.dim }}>
              {mode === "solo" ? "" : `${towerName(mode, myTower, ar)} · `}{ar ? `بنى ${builtHeight(myTower)} م` : `built ${builtHeight(myTower)} m`}
            </div>
          )}
          <MissedReview sessionId={sessionId} studentId={studentId} ar={ar} tone="dark" className="mx-auto mt-2" />
          <button onClick={() => navigate("/join")} className="mt-2 rounded-full px-8 py-3 font-bold" style={{ background: C.text, color: C.bg }}>
            {ar ? "خروج" : "Exit"}
          </button>
        </div>
      </div>
    );
  }

  // ── playing ────────────────────────────────────────────────────────────────
  return (
    <div className="fixed inset-0 flex flex-col" dir={ar ? "rtl" : "ltr"}>
      <LavaBackdrop />
      {q && (
        <LavaQuestionView q={q} picked={picked} correct={phase === "correct"} onAnswer={answer} ar={ar} bricks={me ? me.crypto ?? 0 : null}
          note={myTower && isOut(myTower)
            ? (ar ? "خرجتم من السباق، كل إجابة صحيحة الحين ترفع الحمم على الباقين" : "You're out of the race. Every right answer now raises the lava on the others")
            : undefined}
          timerFrac={timerOn && phase === "question" ? timeLeft / settings.timePerQ : null} />
      )}
      {phase === "wrong" && q?.correct_index != null && (
        <LavaWrongScreen ar={ar} answer={q.options[q.correct_index]} timedOut={timedOut} onDone={nextQuestion} />
      )}
    </div>
  );
};

export default LavaFloorGame;
