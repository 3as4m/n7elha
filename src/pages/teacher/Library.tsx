// ── Library ─────────────────────────────────────────────────────────────────
// Grade -> subject -> unit -> lesson, each lesson a ready quiz (src/lib/library.ts).
// Pick a subject buddy, scan its units, peek at a lesson's questions, play it.

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown, Play } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { useAuth } from "@/lib/auth";
import { Buddy } from "@/components/site/Buddy";
import type { BuddyShape } from "@/components/site/buddyShapes";
import { GRADE6, copyLesson, lessonCount, type LibLesson, type LibSubject } from "@/lib/library";
import { cn } from "@/lib/utils";

const SLATE = "#2B3F45";
const DISPLAY = "'ArslanWessam', 'Almarai', sans-serif";
const NB = "border-2 border-[hsl(var(--nb-border))] shadow-[3px_3px_0_0_hsl(var(--nb-border))]";

const LOOK: Record<string, { shape: BuddyShape; color: string }> = {
  nafs:    { shape: "splash",   color: "#E07A5F" },
  math:    { shape: "blob",     color: "#0E7C7B" },
  science: { shape: "sprout",   color: "#A9CB1E" },
  arabic:  { shape: "tulips",   color: "#E3CC98" },
  english: { shape: "pinwheel", color: "#7FA7C9" },
  social:  { shape: "hill",     color: "#C9A66B" },
  islamic: { shape: "bows",     color: "#5E8A1E" },
  digital: { shape: "stack",    color: "#9C89B8" },
};

const LEVEL: Record<string, { bg: string; fg: string }> = {
  very_low: { bg: "#F6D3C8", fg: SLATE },
  low:      { bg: "#EAD7B0", fg: SLATE },
  mid:      { bg: "#CFE38A", fg: SLATE },
  high:     { bg: "#0E7C7B", fg: "white" },
};

const Library = () => {
  const { i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const { user } = useAuth();
  const nav = useNavigate();
  const [subjectId, setSubjectId] = useState(GRADE6[0].id);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const subject = GRADE6.find(s => s.id === subjectId)!;
  const isNafs = subject.id === "nafs";

  const play = async (lesson: LibLesson, key: string) => {
    if (!user) { toast.error(ar ? "سجّل دخولك أولاً" : "Sign in first"); return; }
    setBusy(key);
    try {
      const id = await copyLesson(user.id, subject, lesson, ar);
      nav(`/app/host/${id}`);
    } catch (e: any) {
      toast.error(e.message || "Error");
      setBusy(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 pb-24" style={{ color: SLATE }}>
      <h1 className="text-[34px] sm:text-[42px] leading-tight" style={{ fontFamily: DISPLAY }}>
        {ar ? "المكتبة" : "Library"}
      </h1>
      <p className="mt-1 text-[15px] text-black/50">
        {ar ? "دروس جاهزة للعب، مرتبة حسب المنهج. اختر درسًا وابدأ." : "Lessons ready to play, laid out by the curriculum. Pick one and start."}
      </p>

      {/* grades: only 6 for now */}
      <div className="mt-6 flex flex-wrap gap-2" dir="ltr">
        {Array.from({ length: 12 }, (_, i) => i + 1).map(g => (
          <span key={g} title={g === 6 ? undefined : (ar ? "قريبًا" : "Coming soon")}
            className={cn("h-10 min-w-10 px-3 grid place-items-center rounded-full text-sm font-black tabular-nums",
              g === 6 ? `${NB} bg-[#A9CB1E]` : "bg-black/[0.04] text-black/25")}>
            {g}
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs text-black/40">{ar ? "الصف السادس متاح الآن، وبقية الصفوف قريبًا." : "Grade 6 is ready, the other grades are on the way."}</p>

      {/* subjects as buddies */}
      <div className="mt-8 grid grid-cols-4 sm:grid-cols-8 gap-x-2 gap-y-5">
        {GRADE6.map(s => {
          const on = s.id === subjectId;
          return (
            <button key={s.id} onClick={() => { setSubjectId(s.id); setOpen(null); }}
              className="group flex flex-col items-center gap-2 text-center">
              <Buddy shape={LOOK[s.id].shape} color={LOOK[s.id].color} mood={on ? "grin" : "smile"}
                className={cn("w-14 sm:w-16 transition-transform", on ? "-translate-y-1 scale-110" : "opacity-70 group-hover:opacity-100 group-hover:-translate-y-0.5")} />
              <span className={cn("text-[13px] leading-tight", on ? "font-black" : "font-semibold text-black/50")}>{ar ? s.nameAr : s.nameEn}</span>
              <span className={cn("h-1 w-8 rounded-full", on ? "" : "opacity-0")} style={{ background: LOOK[s.id].color }} />
            </button>
          );
        })}
      </div>

      {/* the subject */}
      <div className="mt-10 flex items-baseline gap-3 flex-wrap">
        <h2 className="text-[28px]" style={{ fontFamily: DISPLAY }}>{ar ? subject.nameAr : subject.nameEn}</h2>
        <span className="text-sm text-black/45">
          {ar ? `${subject.units.length} وحدات · ${lessonCount(subject)} درس` : `${subject.units.length} units · ${lessonCount(subject)} lessons`}
        </span>
      </div>
      {isNafs && (
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-black/60">
          {ar
            ? "تدريب على الاختبارات الوطنية (نافس) للصف السادس، مبني على مستويات الأداء الرسمية: لكل مادة أربعة مستويات، من المنخفض جدًا إلى المرتفع. ابدأ بالمستوى الأول وارتقِ مع الفصل."
            : "Practice for the national Nafs test, grade 6, built on the official performance levels: four levels per subject, from very low to high. Start at the first and climb with the class."}
        </p>
      )}

      <div className="mt-6 space-y-10">
        {subject.units.map((u, ui) => (
          <section key={ui}>
            <div className="flex items-center gap-3 pb-2 border-b-2 border-[hsl(var(--nb-border))]">
              <span className="h-8 w-8 grid place-items-center rounded-full text-sm font-black text-white" style={{ background: LOOK[subject.id].color }}>{ui + 1}</span>
              <h3 className="text-[19px] font-bold">{ar ? u.titleAr : u.titleEn}</h3>
            </div>
            <ul className="divide-y divide-black/[0.07]">
              {u.lessons.map((l, li) => {
                const key = `${subject.id}-${ui}-${li}`;
                const expanded = open === key;
                return (
                  <li key={key} className="py-3">
                    <div className="flex items-center gap-3">
                      <button onClick={() => setOpen(expanded ? null : key)} className="flex-1 min-w-0 flex items-center gap-3 text-start">
                        <ChevronDown className={cn("h-4 w-4 shrink-0 text-black/35 transition-transform", expanded && "rotate-180")} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 flex-wrap">
                            {l.level && (
                              <span className="h-6 px-2.5 rounded-full text-[11px] font-black grid place-items-center" style={{ background: LEVEL[l.level]?.bg, color: LEVEL[l.level]?.fg }}>
                                {li + 1}
                              </span>
                            )}
                            <span className="font-bold text-[16px]">{ar ? l.titleAr : l.titleEn}</span>
                          </span>
                          <span className="block text-xs text-black/45">{ar ? `${l.questions.length} أسئلة` : `${l.questions.length} questions`}</span>
                        </span>
                      </button>
                      <button onClick={() => play(l, key)} disabled={busy !== null}
                        className={`shrink-0 flex items-center gap-1.5 rounded-xl px-4 h-10 text-sm font-bold ${NB} transition-all hover:translate-x-px hover:translate-y-px disabled:opacity-60`}
                        style={{ background: "#A9CB1E", color: SLATE }}>
                        <Play className="h-4 w-4 fill-current" />{busy === key ? "..." : (ar ? "العب" : "Play")}
                      </button>
                    </div>

                    {expanded && (
                      <div className="mt-3 ms-7 space-y-4">
                        {l.skillsAr && l.skillsAr.length > 0 && (
                          <div className="text-sm text-black/60">
                            <div className="font-bold text-black/70 mb-1">{ar ? "المهارات في هذا المستوى" : "Skills at this level"}</div>
                            <ul className="list-disc ps-5 space-y-0.5" dir="rtl">{l.skillsAr.map((s, i) => <li key={i}>{s}</li>)}</ul>
                          </div>
                        )}
                        <ol className="space-y-3">
                          {l.questions.map((q, qi) => (
                            <li key={qi}>
                              <div dir="auto" className="text-[15px] font-semibold whitespace-pre-line">{qi + 1}. {q.text}</div>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {q.options.map((o, oi) => (
                                  <span key={oi} dir="auto" className="px-2.5 py-1 rounded-lg text-[13px]"
                                    style={oi === q.correct_index ? { background: "#E4F0B8", fontWeight: 700 } : { background: "rgba(0,0,0,.04)", color: "rgba(0,0,0,.55)" }}>
                                    {o}
                                  </span>
                                ))}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <p className="mt-12 text-xs text-black/35">
        {ar ? "نسخة أولى: الأسئلة مسودة وتحتاج مراجعة معلم قبل الاعتماد." : "First draft: the questions still need a teacher's review."}
      </p>
    </div>
  );
};

export default Library;
