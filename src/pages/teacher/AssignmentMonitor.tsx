// ── Assignment monitor ──────────────────────────────────────────────────────
// The teacher's view of a game assigned for home (src/lib/assign.ts). Not a
// projector screen: it lives in the app shell and reads like a worksheet. The
// share link at the top, then the class board, ranked the way the game is won
// and filling in as students play over the week.

import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/components/ui/sonner";
import { Copy, Check, Square, Users, Percent, Clock } from "lucide-react";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { Avatar } from "@/components/Avatar";
import { modeName } from "@/lib/modeLabels";
import { NafsPanel } from "@/components/teacher/NafsPanel";
import { assignmentClosed, assignScoreLabel, assignScoreText, assignTimed, personalEndsAt, rankAssignment } from "@/lib/assign";

const SLATE = "#3F5A63";
const NB = "border-2 border-[hsl(var(--nb-border))] shadow-[3px_3px_0_0_hsl(var(--nb-border))]";

const AssignmentMonitor = () => {
  const { sessionId } = useParams();
  const { i18n } = useTranslation();
  const { confirm, ConfirmDialog } = useConfirmDialog();
  const [session, setSession] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [qCount, setQCount] = useState(0); // an untimed (Classic) homework is one pass through the quiz
  const [nafsQs, setNafsQs] = useState<any[]>([]); // questions tagged with a Nafs level, if any
  const [responses, setResponses] = useState<any[]>([]);

  useEffect(() => {
    if (!sessionId) return;
    const loadSession = () => supabase.from("game_sessions").select("*, quizzes(title)").eq("id", sessionId).maybeSingle()
      .then(({ data }) => {
        setSession(data);
        if (data?.quiz_id) supabase.from("questions").select("id, nafs_level").eq("quiz_id", data.quiz_id)
          .then(({ data: qs }) => { setQCount(qs?.length ?? 0); setNafsQs((qs ?? []).filter(q => q.nafs_level)); });
      });
    const loadStudents = () => {
      supabase.from("game_students").select("*").eq("session_id", sessionId).then(({ data }) => setStudents(data ?? []));
      supabase.from("question_responses").select("student_id, question_id, is_correct").eq("session_id", sessionId)
        .then(({ data }) => setResponses(data ?? []));
    };
    loadSession(); loadStudents();
    const ch = supabase.channel(`assign-${sessionId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_sessions", filter: `id=eq.${sessionId}` }, loadSession)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_students", filter: `session_id=eq.${sessionId}` }, loadStudents)
      .subscribe();
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => { supabase.removeChannel(ch); clearInterval(t); };
  }, [sessionId]);

  const ar = (session?.settings?.lang ?? i18n.language) === "ar";
  const mode: string = session?.settings?.mode ?? "classic";
  const link = `${window.location.origin}/hw/${sessionId}`;
  const closed = assignmentClosed(session, now);
  const ranked = useMemo(() => rankAssignment(students, mode), [students, mode]);
  const unit = assignScoreLabel(mode, ar);

  const timed = assignTimed(mode);
  const playing = (s: any) => {
    if (closed) return false;
    if (!timed) return qCount > 0 && (s.total_answers ?? 0) < qCount;
    const end = personalEndsAt(s, session?.settings);
    return end !== null && now < end;
  };
  const accuracy = (s: any) => (s.total_answers ? Math.round(((s.correct_answers ?? 0) / s.total_answers) * 100) : null);
  const avgAcc = useMemo(() => {
    const xs = students.map(accuracy).filter((x): x is number => x !== null);
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  }, [students]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(ar ? "تعذّر النسخ" : "Could not copy");
    }
  };

  const closeNow = async () => {
    const ok = await confirm(ar
      ? "إغلاق الواجب؟ ما راح يقدر أحد يدخل الرابط بعدها."
      : "Close this assignment? Nobody will be able to open the link after this.");
    if (!ok) return;
    await supabase.from("game_sessions").update({ status: "finished", ended_at: new Date().toISOString() }).eq("id", sessionId);
    toast.success(ar ? "تم إغلاق الواجب" : "Assignment closed");
  };

  if (!session) return null;

  const dueAt: string | null = session.settings?.dueAt ?? null;
  const dueLabel = dueAt
    ? new Date(dueAt).toLocaleString(ar ? "ar" : "en-GB", { weekday: "long", day: "numeric", month: "short" })
    : null;

  return (
    <div className="min-h-full p-6 md:p-10" style={{ background: "hsl(var(--background))" }}>
      {ConfirmDialog}
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <p className="text-[12px] font-semibold text-[#8FC44A] mb-2">
            {ar ? "واجب في البيت" : "ASSIGNED FOR HOME"} · {modeName(mode, ar)}
          </p>
          <h1 className="text-[28px] sm:text-[34px] font-bold leading-tight" style={{ color: SLATE, fontFamily: "'ArslanWessam', 'Almarai', sans-serif" }}>
            {session.quizzes?.title ?? ""}
          </h1>
          <p className="mt-1 text-sm text-black/50">
            {closed
              ? (ar ? "مقفل" : "Closed")
              : dueLabel
                ? (ar ? `مفتوح حتى نهاية ${dueLabel}` : `Open until the end of ${dueLabel}`)
                : (ar ? "مفتوح حتى تقفله" : "Open until you close it")}
            {" · "}
            {timed
              ? (ar ? `وقت كل طالب ${session.settings?.minutes ?? 5} د` : `${session.settings?.minutes ?? 5} minutes per student`)
              : (ar ? `كل طالب يجاوب على ${qCount} ${qCount >= 3 && qCount <= 10 ? "أسئلة" : "سؤالًا"}` : `Each student answers all ${qCount} questions`)}
          </p>
        </div>

        {/* share link */}
        {!closed && (
          <div className="flex flex-col sm:flex-row gap-3">
            <div className={`flex-1 min-w-0 rounded-xl bg-white px-4 py-3 font-mono text-sm truncate ${NB}`} dir="ltr" style={{ color: SLATE }}>
              {link}
            </div>
            <button onClick={copy}
              className={`shrink-0 flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold ${NB} transition-all hover:translate-x-px hover:translate-y-px`}
              style={copied ? { background: SLATE, color: "white" } : { background: "#8FC44A", color: SLATE }}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? (ar ? "تم النسخ" : "Copied") : (ar ? "انسخ الرابط" : "Copy link")}
            </button>
          </div>
        )}

        {/* numbers */}
        <div className="flex flex-wrap gap-x-10 gap-y-3 border-y-2 border-[hsl(var(--nb-border))] py-4" style={{ color: SLATE }}>
          <span className="flex items-center gap-2"><Users className="h-4 w-4 opacity-50" /><b className="text-xl tabular-nums">{students.length}</b><span className="text-sm text-black/50">{ar ? "لعبوا" : "played"}</span></span>
          <span className="flex items-center gap-2"><Clock className="h-4 w-4 opacity-50" /><b className="text-xl tabular-nums">{students.filter(playing).length}</b><span className="text-sm text-black/50">{timed ? (ar ? "يلعبون الحين" : "playing now") : (ar ? "لسه ما خلّصوا" : "not finished yet")}</span></span>
          {avgAcc !== null && (
            <span className="flex items-center gap-2"><Percent className="h-4 w-4 opacity-50" /><b className="text-xl tabular-nums">{avgAcc}%</b><span className="text-sm text-black/50">{ar ? "متوسط الإجابات الصحيحة" : "average correct"}</span></span>
          )}
        </div>

        {nafsQs.length > 0 && (
          <div className="mb-6"><NafsPanel questions={nafsQs} responses={responses} students={students} ar={ar} /></div>
        )}

        {/* class board */}
        {ranked.length === 0 ? (
          <p className="py-12 text-center text-sm text-black/40">
            {ar ? "ما أحد لعب للحين. أرسل الرابط لطلابك." : "Nobody has played yet. Send the link to your students."}
          </p>
        ) : (
          <ol className="divide-y divide-black/[0.07]">
            {ranked.map((s, i) => {
              const acc = accuracy(s);
              return (
                <li key={s.id} className="flex items-center gap-3 py-3">
                  <span className="w-6 text-center text-sm font-black text-black/35 tabular-nums">{i + 1}</span>
                  <Avatar name={s.name} colorIndex={s.avatar_color} faceIndex={s.avatar_face} size={38} />
                  <div className="flex-1 min-w-0">
                    <div dir="auto" className="font-bold truncate" style={{ color: SLATE }}>{s.name}</div>
                    <div className="text-xs text-black/45">
                      {playing(s)
                        ? <span className="font-bold text-[#5E8A1E]">{timed ? (ar ? "يلعب الحين" : "Playing now")
                            : (ar ? `جاوب ${s.total_answers ?? 0} من ${qCount}` : `${s.total_answers ?? 0} of ${qCount} answered`)}</span>
                        : (acc !== null ? (ar ? `${s.correct_answers ?? 0} من ${s.total_answers} صح (${acc}%)` : `${s.correct_answers ?? 0} of ${s.total_answers} right (${acc}%)`) : (ar ? "ما جاوب" : "No answers"))}
                    </div>
                  </div>
                  <span className="text-lg font-black tabular-nums" dir="ltr" style={{ color: SLATE }}>
                    {assignScoreText(s, mode)}<span className="ms-0.5 text-xs text-black/40">{unit}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        {!closed && (
          <button onClick={closeNow}
            className="flex items-center gap-2 rounded-xl border-2 border-[hsl(var(--nb-border))] bg-white px-4 py-2.5 text-sm font-semibold text-red-500 shadow-[3px_3px_0_0_hsl(var(--nb-border))] hover:translate-x-px hover:translate-y-px hover:shadow-[2px_2px_0_0_hsl(var(--nb-border))] transition-all">
            <Square className="h-4 w-4" />
            {ar ? "أقفل الواجب الحين" : "Close it now"}
          </button>
        )}
      </div>
    </div>
  );
};

export default AssignmentMonitor;
