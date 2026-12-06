import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Square, Maximize } from "lucide-react";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { Avatar } from "@/components/Avatar";
import { Buddy, ShapeField } from "@/components/site/Buddy";
import { PaperSheet } from "@/components/site/PaperSheet";
import { ClassicPodium } from "@/components/game/ClassicPodium";

const fmt = (n: number) => n.toLocaleString();

const CREAM = "#F3E7C9";
const SLATE = "#2B3F45";
const TEAL = "#0E7C7B";
const LIME = "#A9CB1E";
const CORAL = "#E8794A";
const HAND = "'ArslanWessam', 'Almarai', sans-serif";

// DEV preview (sessionId "preview", see /join/classic-board-preview): a made-up class
const MOCK = ["Sara", "Omar", "Lina", "Yousef", "Noura", "Faisal", "Reem", "Khalid", "Huda", "Saad", "Maha", "Turki"]
  .map((name, i) => ({ id: `m${i}`, name, crypto: Math.max(0, 8200 - i * 640 - (i % 3) * 110), correct_answers: 9 - (i % 6), total_answers: 10 }));

interface Props { session: any; sessionId: string; }

/* The projector during a Classic game, in the site's look: cream paper, the
   top three on cut-paper blocks, everyone else in two columns of hairline
   rows with a bar of how close they are to the leader. */
const ClassicMonitor = ({ session, sessionId }: Props) => {
  const nav = useNavigate();
  const { i18n } = useTranslation();
  const ar = (session?.settings?.lang ?? i18n.language) === "ar";
  const { confirm, ConfirmDialog } = useConfirmDialog();
  const preview = sessionId === "preview";
  const [students, setStudents] = useState<any[]>(preview ? MOCK : []);
  const [now, setNow] = useState(Date.now());
  const [ending, setEnding] = useState(false);
  const sessionRef = useRef<any>(session);
  sessionRef.current = session;

  useEffect(() => {
    if (!sessionId || preview) return;
    const refresh = async () => {
      const { data: ss } = await supabase.from("game_students").select("*").eq("session_id", sessionId).order("crypto", { ascending: false });
      setStudents(ss ?? []);
    };
    refresh();
    const ch = supabase.channel(`classic-monitor-${sessionId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_students", filter: `session_id=eq.${sessionId}` }, refresh)
      .subscribe();
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => { supabase.removeChannel(ch); clearInterval(tick); };
  }, [sessionId]);

  const settings = session?.settings || {};
  const minutes: number | null = settings.minutes ?? null;
  const startedAt = session?.started_at ? new Date(session.started_at).getTime() : 0;
  const elapsed = startedAt ? Math.floor((now - startedAt) / 1000) : 0;
  const totalSecs = minutes ? minutes * 60 : 0;
  const left = minutes ? Math.max(0, totalSecs - elapsed) : null;
  const answered = students.reduce((a, s) => a + (s.total_answers || 0), 0);
  const right = students.reduce((a, s) => a + (s.correct_answers || 0), 0);

  useEffect(() => {
    const sess = sessionRef.current;
    if (!sess || sess.status !== "running" || preview) return;
    if (minutes != null && left === 0 && !ending) {
      setEnding(true);
      supabase.from("game_sessions").update({ status: "finished", ended_at: new Date().toISOString() }).eq("id", sess.id);
    }
  }, [left, ending, minutes]);

  useEffect(() => {
    if (session?.status === "finished" && !preview) nav(`/app/games/${session.id}/results`, { replace: true, state: { justEnded: true } });
  }, [session?.status]);

  const endNow = async () => {
    if (!(await confirm(ar ? "إنهاء اللعبة الآن؟" : "End the game now?"))) return;
    if (preview) return;
    await supabase.from("game_sessions").update({ status: "finished", ended_at: new Date().toISOString() }).eq("id", sessionId);
    nav(`/app/games/${sessionId}/results`, { state: { justEnded: true } });
  };

  const goFullscreen = () => {
    const el = document.documentElement as any;
    (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
  };

  const mm = left != null ? String(Math.floor(left / 60)).padStart(2, "0") : null;
  const ss = left != null ? String(left % 60).padStart(2, "0") : null;
  const NB = "border-2 border-[hsl(var(--nb-border))]";
  const ranked = [...students].sort((a, b) => (b.crypto ?? 0) - (a.crypto ?? 0));
  const top = Math.max(1, ranked[0]?.crypto ?? 1);
  const rest = ranked.slice(3);
  const lowTime = left != null && left <= 30;

  return (
    <div className="fixed inset-0 isolate overflow-hidden flex flex-col" style={{ background: CREAM, color: SLATE }}>
      {ConfirmDialog}
      <ShapeField color="#E8D6AE" />

      <header className="shrink-0 grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-8 pt-6 pb-2">
        <div className="min-w-0">
          <div className="text-[13px] font-black tracking-wide" style={{ color: TEAL }}>
            {ar ? "كلاسيكي" : "Classic"} <span className="mx-1 opacity-50">·</span> <span dir="ltr">#{session?.code}</span>
          </div>
          <div dir="auto" className="mt-1 text-[30px] leading-tight truncate" style={{ fontFamily: HAND }}>
            {session?.quizzes?.title ?? (ar ? "اختبار" : "Quiz")}
          </div>
        </div>

        {mm != null ? (
          <PaperSheet color={lowTime ? CORAL : "#FFFDF6"} tilt={-1.5}>
            <div dir="ltr" className="px-8 py-2 text-[44px] font-black tabular-nums leading-none" style={{ color: SLATE }}>{mm}:{ss}</div>
          </PaperSheet>
        ) : <span />}

        <div className="flex items-center justify-end gap-2">
          <button onClick={goFullscreen} aria-label={ar ? "ملء الشاشة" : "Fullscreen"}
            className="grid h-10 w-10 place-items-center rounded-full hover:bg-black/5 transition-colors">
            <Maximize className="h-4 w-4" />
          </button>
          <button onClick={endNow}
            className={cn("inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-extrabold text-white transition-all", NB,
              "shadow-[3px_3px_0_0_hsl(var(--nb-border))] hover:translate-x-px hover:translate-y-px hover:shadow-[2px_2px_0_0_hsl(var(--nb-border))]")}
            style={{ background: SLATE }}>
            <Square className="h-3.5 w-3.5" />{ar ? "إنهاء" : "End"}
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto px-8 pb-6">
        {students.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-5">
            <div className="flex items-end gap-3" dir="ltr">
              <Buddy shape="splash" color={LIME} mood="grin" className="w-20 animate-bounce" style={{ animationDuration: "1.5s" }} />
              <Buddy shape="pebble" color={TEAL} mood="happy" faceColor={CREAM} className="w-16 animate-bounce" style={{ animationDuration: "1.5s", animationDelay: "200ms" }} />
              <Buddy shape="heart" color={CORAL} mood="oh" className="w-[72px] animate-bounce" style={{ animationDuration: "1.5s", animationDelay: "400ms" }} />
            </div>
            <span className="text-[32px]" style={{ fontFamily: HAND }}>{ar ? "بانتظار اللاعبين..." : "Waiting for players..."}</span>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto">
            <div className="pt-6"><ClassicPodium ranked={ranked} big ar={ar} /></div>

            {rest.length > 0 && (
              <ol className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-x-12">
                {rest.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-4 py-3 border-b border-black/10"
                    style={{ animation: `fade-up 0.3s cubic-bezier(0.16,1,0.3,1) ${Math.min(i * 35, 500)}ms both` }}>
                    <span className="w-8 text-center text-[18px] font-black tabular-nums opacity-45">{i + 4}</span>
                    <Avatar name={s.name} colorIndex={s.avatar_color} faceIndex={s.avatar_face} size={44} />
                    <div className="flex-1 min-w-0">
                      <div dir="auto" className="truncate text-[19px] font-extrabold">{s.name}</div>
                      <div className="mt-1.5 h-2 rounded-full overflow-hidden" style={{ background: "rgba(43,63,69,0.1)" }}>
                        <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.max(3, ((s.crypto ?? 0) / top) * 100)}%`, background: TEAL }} />
                      </div>
                    </div>
                    <span className="text-[20px] font-black tabular-nums">{fmt(s.crypto ?? 0)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </main>

      <footer className="shrink-0 px-8 py-4 flex items-center justify-center gap-8 text-[15px] font-bold" style={{ color: "rgba(43,63,69,0.65)" }}>
        <span>{ar ? `${students.length} لاعب` : `${students.length} players`}</span>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: LIME }} />
        <span>{ar ? `${fmt(answered)} إجابة` : `${fmt(answered)} answers`}</span>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: TEAL }} />
        <span><span dir="ltr">{answered ? Math.round((right / answered) * 100) : 0}%</span> {ar ? "صح" : "right"}</span>
      </footer>
    </div>
  );
};

export default ClassicMonitor;
