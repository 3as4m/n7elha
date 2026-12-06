// ── Library ─────────────────────────────────────────────────────────────────
// Grade -> subject -> unit -> lesson, each lesson a ready quiz (src/lib/library.ts).
// Laid out like the other teacher pages: subjects as a list down the side,
// each unit as one white panel of lesson rows, play as the main action.

import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown, Loader2, Play } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { useAuth } from "@/lib/auth";
import { Buddy } from "@/components/site/Buddy";
import { GRADES, NAFS_GRADES, copyLesson, copyNafsUnit, gradeName, gradeShort, lessonCount, loadGrade, loadNafs, look as lookOf, type LibLesson, type LibSubject, type LibUnit } from "@/lib/library";
import { cn } from "@/lib/utils";

const INK = "#14282D";
const SLATE = "#2B3F45";
const DISPLAY = "'ArslanWessam', 'Almarai', sans-serif";
const NB = "border-2 border-[hsl(var(--nb-border))] shadow-[3px_3px_0_0_hsl(var(--nb-border))]";
const LEVELS = ["very_low", "low", "mid", "high"];

// four steps, filled up to the lesson's level
const LevelMeter = ({ level, color }: { level: string; color: string }) => {
  const n = LEVELS.indexOf(level) + 1;
  return (
    <span className="inline-flex items-end gap-0.5" aria-hidden>
      {[1, 2, 3, 4].map(i => (
        <span key={i} className="w-1.5 rounded-sm" style={{ height: 6 + i * 3, background: i <= n ? color : "rgba(0,0,0,.12)" }} />
      ))}
    </span>
  );
};

const Library = () => {
  const { i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const { user } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  // a grade, or the Nafs shelf; from the link, else the last one opened, else grade 6
  const [grade, setGrade] = useState<number | "nafs">(() => {
    const raw = params.get("g") || localStorage.getItem("nehelha_lib_grade") || "6";
    if (raw === "nafs" && NAFS_GRADES.length) return "nafs";
    const g = Number(raw);
    return GRADES.includes(g) ? g : GRADES.includes(6) ? 6 : GRADES[0];
  });
  const [subjects, setSubjects] = useState<LibSubject[] | null>(null);
  const [subjectId, setSubjectId] = useState(() => params.get("s") || "");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setSubjects(null);
    localStorage.setItem("nehelha_lib_grade", String(grade));
    (grade === "nafs" ? loadNafs() : loadGrade(grade)).then(list => { if (live) setSubjects(list); });
    return () => { live = false; };
  }, [grade]);

  const pickGrade = (g: number | "nafs") => {
    setGrade(g); setOpen(null);
    setParams(p => { p.set("g", String(g)); return p; }, { replace: true });
  };
  const pickSubject = (id: string) => {
    setSubjectId(id); setOpen(null);
    setParams(p => { p.set("s", id); return p; }, { replace: true });
  };

  const subject = subjects?.find(s => s.id === subjectId) ?? subjects?.[0];
  const look = lookOf(subject?.id ?? "");
  const isNafs = grade === "nafs";

  const play = async (lesson: LibLesson, key: string, unit: LibUnit) => {
    if (!user) { toast.error(ar ? "سجّل دخولك أولاً" : "Sign in first"); return; }
    setBusy(key);
    try {
      nav(`/app/host/${await copyLesson(user.id, grade === "nafs" ? subject!.grade ?? 0 : grade, subject!, lesson, ar, unit)}`);
    } catch (e: any) {
      toast.error(e.message || "Error");
      setBusy(null);
    }
  };

  const playAll = async (unit: LibUnit, key: string) => {
    if (!user) { toast.error(ar ? "سجّل دخولك أولاً" : "Sign in first"); return; }
    setBusy(key);
    try {
      nav(`/app/host/${await copyNafsUnit(user.id, subject!, unit, ar)}`);
    } catch (e: any) {
      toast.error(e.message || "Error");
      setBusy(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto pb-16" style={{ color: INK }}>
      {/* header */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[34px] sm:text-[40px] leading-tight" style={{ fontFamily: DISPLAY, color: SLATE }}>{ar ? "المكتبة" : "Library"}</h1>
          <p className="text-sm font-semibold text-black/50">{ar ? "دروس جاهزة للعب، مرتبة حسب المنهج" : "Lessons ready to play, laid out by the curriculum"}</p>
        </div>
      </div>

      {/* grades */}
      <div className="mt-5 flex flex-wrap items-center gap-1.5">
        {/* all twelve, so there's never a gap; grades with no lessons yet are greyed out */}
        {Array.from({ length: 12 }, (_, i) => i + 1).map(g => {
          const on = g === grade;
          const ready = GRADES.includes(g);
          return (
            <button key={g} onClick={() => ready && pickGrade(g)} disabled={!ready}
              title={ready ? gradeName(g, ar) : `${gradeName(g, ar)} · ${ar ? "قريبًا" : "Coming soon"}`}
              className={cn("h-10 min-w-10 px-3 rounded-xl text-sm font-black tabular-nums border-2 transition-colors",
                !ready ? "border-dashed border-black/20 text-black/25 cursor-not-allowed"
                  : on ? "text-white border-[hsl(var(--nb-border))]" : "bg-white hover:bg-black/[0.04] border-[hsl(var(--nb-border))]")}
              style={on ? { background: SLATE } : undefined}>
              {gradeShort(g, ar)}
            </button>
          );
        })}
        {/* Nafs is its own shelf, apart from the grades */}
        {NAFS_GRADES.length > 0 && (
          <>
            <span className="mx-1.5 h-6 w-0.5 rounded bg-black/15" aria-hidden />
            <button onClick={() => pickGrade("nafs")}
              className={cn("h-10 px-4 rounded-xl text-sm font-black border-2 border-[hsl(var(--nb-border))] transition-colors",
                grade === "nafs" ? "text-white" : "bg-white hover:bg-black/[0.04]")}
              style={grade === "nafs" ? { background: lookOf("nafs").color } : undefined}>
              {ar ? "نافس" : "Nafs"}
            </button>
          </>
        )}
        <span className="ms-2 text-sm font-black" style={{ color: SLATE }}>{grade === "nafs" ? (ar ? "تدريب نافس" : "Nafs practice") : gradeName(grade, ar)}</span>
      </div>

      <div className="mt-6 flex flex-col md:flex-row gap-5 md:gap-6 items-start">
        {/* subjects */}
        <nav className="w-full md:w-56 shrink-0 md:sticky md:top-4">
          <ul className="flex md:flex-col gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {(subjects ?? []).map(s => {
              const on = s.id === subject?.id;
              return (
                <li key={s.id} className="shrink-0">
                  <button onClick={() => pickSubject(s.id)}
                    className={cn("w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-start transition-colors",
                      on ? "text-white" : "hover:bg-black/5")}
                    style={on ? { background: SLATE } : undefined}>
                    <Buddy shape={lookOf(s.id).shape} color={lookOf(s.id).color} mood={on ? "grin" : "smile"} className="w-8 shrink-0" />
                    <span className="flex-1 min-w-0 whitespace-nowrap md:whitespace-normal text-[14px] font-bold leading-tight">{ar ? s.nameAr : s.nameEn}</span>
                    <span className={cn("hidden md:block text-xs font-bold tabular-nums", on ? "text-white/60" : "text-black/35")}>{lessonCount(s)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* the subject */}
        {!subject ? <div className="flex-1 py-10 text-center text-black/40">...</div> : (
        <main className="flex-1 min-w-0 w-full">
          <div className="flex items-center gap-4">
            <Buddy shape={look.shape} color={look.color} mood="grin" className="w-14 shrink-0" />
            <div>
              <h2 className="text-[26px] font-black leading-tight">{ar ? subject.nameAr : subject.nameEn}</h2>
              <p className="text-sm font-semibold text-black/50">
                {ar ? `${subject.units.length} وحدات · ${lessonCount(subject)} درسًا` : `${subject.units.length} units · ${lessonCount(subject)} lessons`}
              </p>
            </div>
          </div>
          {isNafs && (
            <p className="mt-3 text-[15px] leading-relaxed text-black/65">
              {ar
                ? `تدريب على الاختبار الوطني (نافس) لـ${subject.nameAr} حسب مستويات الأداء الرسمية. لكل مادة أربعة مستويات: ابدأ بالأول وارتقِ مع فصلك.`
                : `Practice for the national Nafs test, ${subject.nameEn}, by the official performance levels. Four levels per subject: start with the first and climb with your class.`}
            </p>
          )}

          <div className="mt-6 space-y-6">
            {subject.units.map((u, ui) => (
              <section key={ui} className={`rounded-2xl bg-white overflow-hidden ${NB}`}>
                <header className="flex items-center gap-3 px-4 sm:px-5 py-3 border-b-2 border-[hsl(var(--nb-border))]" style={{ background: look.color + "22" }}>
                  <span className="h-8 w-8 shrink-0 grid place-items-center rounded-lg text-sm font-black text-white" style={{ background: look.color }}>{ui + 1}</span>
                  <h3 className="flex-1 text-[17px] font-black">{ar ? u.titleAr : u.titleEn}</h3>
                  {isNafs ? (
                    <button type="button" onClick={() => playAll(u, `all-${ui}`)} disabled={busy !== null}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-[13px] font-black border-2 border-[hsl(var(--nb-border))] shadow-[2px_2px_0_0_hsl(var(--nb-border))] disabled:opacity-50">
                      {busy === `all-${ui}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                      {ar ? "العب كل المستويات" : "Play all levels"}
                    </button>
                  ) : (
                    <span className="text-xs font-bold text-black/45">{ar ? `${u.lessons.length} دروس` : `${u.lessons.length} lessons`}</span>
                  )}
                </header>
                <ul className="divide-y-2 divide-black/[0.06]">
                  {u.lessons.map((l, li) => {
                    const key = `${grade}-${subject.id}-${ui}-${li}`;
                    const expanded = open === key;
                    return (
                      <li key={key}>
                        <div className="flex items-center gap-3 px-4 sm:px-5 py-3">
                          <button onClick={() => setOpen(expanded ? null : key)} className="flex-1 min-w-0 flex items-center gap-3 text-start">
                            {l.level && <LevelMeter level={l.level} color={look.color} />}
                            <span className="min-w-0">
                              <span className="block font-black text-[15px] sm:text-[16px] leading-snug">{ar ? l.titleAr : l.titleEn}</span>
                              <span className="flex items-center gap-1 text-[13px] font-semibold text-black/45">
                                {ar ? `${l.questions.length} أسئلة` : `${l.questions.length} questions`}
                                <span className="mx-1">·</span>
                                {expanded ? (ar ? "إخفاء الأسئلة" : "Hide questions") : (ar ? "عرض الأسئلة" : "See questions")}
                                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")} />
                              </span>
                            </span>
                          </button>
                          <button onClick={() => play(l, key, u)} disabled={busy !== null}
                            className="shrink-0 h-10 px-4 rounded-xl flex items-center gap-1.5 text-sm font-black text-white border-2 border-[hsl(var(--nb-border))] disabled:opacity-60"
                            style={{ background: SLATE }}>
                            <Play className="h-4 w-4 fill-current" />{busy === key ? "..." : (ar ? "العب" : "Play")}
                          </button>
                        </div>

                        {expanded && (
                          <div className="px-4 sm:px-5 pb-5 pt-1 space-y-4" style={{ background: "rgba(0,0,0,.02)" }}>
                            {l.skillsAr && l.skillsAr.length > 0 && (
                              <div className="text-sm">
                                <div className="font-black mb-1">{ar ? "المهارات في هذا المستوى" : "Skills at this level"}</div>
                                <ul className="list-disc ps-5 space-y-0.5 text-black/65" dir="rtl">{l.skillsAr.map((s, i) => <li key={i}>{s}</li>)}</ul>
                              </div>
                            )}
                            <ol className="space-y-3.5">
                              {l.questions.map((q, qi) => (
                                <li key={qi}>
                                  <div dir="auto" className="text-[15px] font-bold whitespace-pre-line">{qi + 1}. {q.text}</div>
                                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {q.options.map((o, oi) => (
                                      <span key={oi} dir="auto"
                                        className={cn("px-2.5 py-1 rounded-lg text-[13px] font-semibold", oi === q.correct_index ? "text-white" : "bg-black/[0.05] text-black/60")}
                                        style={oi === q.correct_index ? { background: "#3a9e6e" } : undefined}>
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

          <p className="mt-8 text-xs text-black/40">
            {ar ? "نسخة أولى: الأسئلة مسودة وتحتاج مراجعة معلم قبل الاعتماد." : "First draft: the questions still need a teacher's review."}
          </p>
        </main>
        )}
      </div>
    </div>
  );
};

export default Library;
