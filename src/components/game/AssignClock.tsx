// The frame around a game played at home (see src/lib/assign.ts). For a timed
// mode it runs the student's own clock as a small chip over the game; Classic
// has no clock and is over once every question is answered. When it's over (or
// the teacher closes the assignment, or the due date passes) it takes the game
// off the screen and shows where they landed in the class.

import { useEffect, useRef, useState } from "react";
import { Timer } from "lucide-react";
import { loadQuestions, loadRoster, watchRoom } from "@/lib/studentApi";
import { Avatar } from "@/components/Avatar";
import { ShapeField } from "@/components/site/Buddy";
import { endsItself, assignmentClosed, assignScoreText, assignTimed, assignScoreLabel, personalEndsAt, rankAssignment } from "@/lib/assign";
import { playGameOver } from "@/lib/sound";
import { cn } from "@/lib/utils";

const CREAM = "#F3E7C9";
const SLATE = "#2B3F45";
const NB = "border-2 border-[hsl(var(--nb-border))] shadow-[3px_3px_0_0_hsl(var(--nb-border))]";

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export const AssignClock = ({ session, studentId, children }: {
  session: any; studentId: string;
  /** A game that ends itself (see endsItself) gets the function to call when it does. */
  children: React.ReactNode | ((finish: () => void) => React.ReactNode);
}) => {
  const ar = session.settings?.lang === "ar";
  const mode: string = session.settings?.mode;
  const [me, setMe] = useState<any>(null);
  const [now, setNow] = useState(Date.now());
  const [finished, setFinished] = useState(false);
  const [board, setBoard] = useState<any[] | null>(null);
  const timed = assignTimed(mode);
  const roster = useRef<any[]>([]);
  const [total, setTotal] = useState(0); // questions in the quiz, for an untimed run

  useEffect(() => {
    if (!timed) loadQuestions(session.id).then(qs => setTotal(qs.length), () => {});
    // follow our own row: the run is over when its answer count reaches the quiz length
    return watchRoom(session.id, { roster: r => { if (r) { setMe(r.me); roster.current = r.students; } } });
  }, [studentId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const endsAt = personalEndsAt(me, session.settings);
  const allAnswered = endsItself(mode) ? finished : !timed && total > 0 && (me?.total_answers ?? 0) >= total;
  const over = assignmentClosed(session, now) || (endsAt !== null && now >= endsAt) || allAnswered;

  // Once over, read the class back for the leaderboard. A short wait first so
  // the game's last write (a height, a score) lands before we read it.
  useEffect(() => {
    if (!over) return;
    playGameOver();
    const t = setTimeout(async () => {
      const r = await loadRoster(session.id).catch(() => null);
      setBoard(rankAssignment(r?.students ?? roster.current, mode));
    }, 1200);
    return () => clearTimeout(t);
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!me) return null;

  if (!over) {
    const game = typeof children === "function" ? children(() => setFinished(true)) : children;
    if (endsAt === null) return <>{game}</>;
    const left = endsAt - now;
    return (
      <>
        {game}
        <div className="pointer-events-none fixed top-2 left-1/2 -translate-x-1/2 z-[60]">
          <div className={cn("flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm font-black tabular-nums", NB,
            left < 30_000 && "bg-[#FFD9CC]")} style={{ color: SLATE }} dir="ltr">
            <Timer className="h-4 w-4" />
            {mmss(left)}
          </div>
        </div>
      </>
    );
  }

  const unit = assignScoreLabel(mode, ar);
  const myRank = board ? board.findIndex(s => s.id === studentId) + 1 : 0;
  const mine = board?.find(s => s.id === studentId) ?? me;

  return (
    <div className="fixed inset-0 isolate overflow-y-auto" style={{ background: CREAM, color: SLATE }}>
      <ShapeField />
      <div className="relative z-10 mx-auto flex min-h-full w-full max-w-sm flex-col items-center px-6 py-10 text-center">
        <Avatar name={me.name} colorIndex={me.avatar_color} faceIndex={me.avatar_face} size={96} />
        <h1 className="mt-4 text-[30px] leading-tight" style={{ fontFamily: "'ArslanWessam', 'Almarai', sans-serif" }}>
          {allAnswered ? (ar ? "خلّصت!" : "All done!") : (ar ? "خلص وقتك!" : "Time's up!")}
        </h1>
        <div className="mt-2 text-[56px] font-extrabold leading-none tabular-nums" dir="ltr" style={{ fontFamily: "'Outfit', system-ui, sans-serif" }}>
          {assignScoreText(mine, mode)}<span className="ms-1 text-[22px] opacity-50">{unit}</span>
        </div>
        {myRank > 0 && board && (
          <p className="mt-2 text-[15px] font-bold opacity-70">
            {ar ? `المركز ${myRank} من ${board.length} في الفصل` : `#${myRank} of ${board.length} in your class`}
          </p>
        )}

        {board && (
          <ol className="mt-8 w-full space-y-2 text-start">
            {board.slice(0, 5).map((s, i) => (
              <li key={s.id} className={cn("flex items-center gap-3 rounded-2xl bg-white px-3 py-2", s.id === studentId && "bg-[#A9CB1E]")}>
                <span className="w-5 text-center text-sm font-black opacity-50 tabular-nums">{i + 1}</span>
                <Avatar name={s.name} colorIndex={s.avatar_color} faceIndex={s.avatar_face} size={34} />
                <span dir="auto" className="flex-1 truncate font-bold">{s.name}</span>
                <span className="font-black tabular-nums" dir="ltr">{assignScoreText(s, mode)}<span className="ms-0.5 text-xs opacity-50">{unit}</span></span>
              </li>
            ))}
          </ol>
        )}

        <p className="mt-8 text-sm opacity-60">
          {ar ? "نتيجتك وصلت لمعلّمك. اللوحة تكبر كل ما لعب زملاؤك." : "Your result is with your teacher. The board fills up as your classmates play."}
        </p>
      </div>
    </div>
  );
};
