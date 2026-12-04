// ── My quizzes ──────────────────────────────────────────────────────────────
// One list, not a grid of boxes: a teacher scans titles, so each quiz is a row
// with its title first, the details on one line under it, and play as the one
// big action. Search narrows the list as you type.

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { TryGameButton } from "@/components/TryGameButton";
import { Plus, Trash2, Pencil, Play, Search, Library as LibraryIcon } from "lucide-react";

type Quiz = {
  id: string; title: string; subject: string | null; grade_level: string | null;
  source: string; created_at: string;
};

const INK = "#14282D";
const SLATE = "#2B3F45";
const LIME = "#A9CB1E";
const NB = "border-2 border-[hsl(var(--nb-border))] shadow-[3px_3px_0_0_hsl(var(--nb-border))]";
const DISPLAY = "'ArslanWessam', 'Almarai', sans-serif";
const SWATCH = ["#0E7C7B", "#E07A5F", "#5E8A1E", "#C8783A", "#7FA7C9", "#9C89B8", "#C9A66B", "#3F5A63"];

// a quiz's color comes from its subject (or title), so a subject keeps one color
const swatch = (key: string) => {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) & 0xffffffff;
  return SWATCH[Math.abs(h) % SWATCH.length];
};

const Quizzes = () => {
  const { t, i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const { user } = useAuth();
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  const load = async () => {
    if (!user) return;
    setLoading(true);
    const { data } = await supabase.from("quizzes").select("*").eq("created_by", user.id).order("created_at", { ascending: false });
    setQuizzes(data ?? []);
    if (data?.length) {
      const { data: qs } = await supabase.from("questions").select("quiz_id").in("quiz_id", data.map(q => q.id));
      const c: Record<string, number> = {};
      qs?.forEach((r: any) => { c[r.quiz_id] = (c[r.quiz_id] ?? 0) + 1; });
      setCounts(c);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = async (q: Quiz) => {
    if (!confirm(ar ? `حذف «${q.title}» نهائياً؟` : `Delete "${q.title}" permanently?`)) return;
    await supabase.from("quizzes").delete().eq("id", q.id);
    load();
  };

  const shown = useMemo(() => {
    const s = query.trim().toLowerCase();
    return s ? quizzes.filter(q => `${q.title} ${q.subject ?? ""}`.toLowerCase().includes(s)) : quizzes;
  }, [quizzes, query]);

  const date = (iso: string) => new Date(iso).toLocaleDateString(ar ? "ar" : "en-GB", { day: "numeric", month: "short" });

  return (
    <div className="max-w-4xl mx-auto pb-16" style={{ color: INK }}>
      {/* header */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[34px] sm:text-[40px] leading-tight" style={{ fontFamily: DISPLAY, color: SLATE }}>{t("my_quizzes")}</h1>
          {!loading && quizzes.length > 0 && (
            <p className="text-sm font-semibold text-black/50">{ar ? `${quizzes.length} اختبار` : `${quizzes.length} quizzes`}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Link to="/app/library" className="h-11 px-4 rounded-xl flex items-center gap-2 text-sm font-bold bg-white border-2 border-[hsl(var(--nb-border))] hover:bg-black/[0.03]">
            <LibraryIcon className="h-4 w-4" />{ar ? "المكتبة" : "Library"}
          </Link>
          <Link to="/app" className={`h-11 px-4 rounded-xl flex items-center gap-2 text-sm font-black ${NB} transition-all hover:translate-x-px hover:translate-y-px`} style={{ background: LIME, color: SLATE }}>
            <Plus className="h-4 w-4" />{t("create_quiz")}
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="mt-10 text-black/40">...</div>
      ) : quizzes.length === 0 ? (
        <div className="mt-16 flex flex-col items-center text-center">
          <h3 className="font-bold text-lg">{t("no_quizzes")}</h3>
          <p className="text-black/55 mb-5">{t("start_first")}</p>
          <TryGameButton />
        </div>
      ) : (
        <>
          {/* search */}
          <div className="mt-6 relative">
            <Search className="absolute top-1/2 -translate-y-1/2 start-4 h-4 w-4 text-black/40" />
            <input value={query} onChange={e => setQuery(e.target.value)} dir="auto"
              placeholder={ar ? "ابحث في اختباراتك" : "Search your quizzes"}
              className="w-full h-12 rounded-xl bg-white ps-11 pe-4 text-[15px] font-semibold outline-none border-2 border-[hsl(var(--nb-border))] focus:shadow-[3px_3px_0_0_hsl(var(--nb-border))] transition-shadow placeholder:text-black/35" />
          </div>

          {/* the list */}
          <ul className={`mt-5 rounded-2xl bg-white overflow-hidden divide-y-2 divide-black/[0.06] ${NB}`}>
            {shown.map(q => {
              const color = swatch(q.subject || q.title);
              const n = counts[q.id] ?? 0;
              return (
                <li key={q.id} className="group flex items-center gap-3 sm:gap-4 px-3 sm:px-5 py-3.5 hover:bg-black/[0.02]">
                  <span className="h-12 w-12 shrink-0 rounded-xl grid place-items-center text-white text-[18px] font-black tabular-nums" style={{ background: color }}>
                    {n}
                  </span>
                  <Link to={`/app/quizzes/${q.id}/edit`} className="flex-1 min-w-0">
                    <div dir="auto" className="font-black text-[16px] sm:text-[17px] leading-snug line-clamp-2 sm:truncate">{q.title}</div>
                    <div className="mt-0.5 text-[13px] text-black/50 truncate">
                      {[q.subject, q.grade_level && (ar ? `الصف ${q.grade_level}` : `Grade ${q.grade_level}`), ar ? `${n} أسئلة` : `${n} questions`, date(q.created_at)].filter(Boolean).join(" · ")}
                    </div>
                  </Link>
                  <div className="shrink-0 flex items-center gap-1.5">
                    <button onClick={() => remove(q)} aria-label={ar ? "حذف" : "Delete"} title={ar ? "حذف" : "Delete"}
                      className="h-10 w-10 hidden sm:grid place-items-center rounded-xl text-black/35 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity">
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <Link to={`/app/quizzes/${q.id}/edit`} aria-label={t("edit")} title={t("edit")}
                      className="h-10 w-10 grid place-items-center rounded-xl border-2 border-[hsl(var(--nb-border))] hover:bg-black/[0.04]">
                      <Pencil className="h-4 w-4" />
                    </Link>
                    <Link to={`/app/host/${q.id}`}
                      className="h-10 px-4 rounded-xl flex items-center gap-1.5 text-sm font-black text-white border-2 border-[hsl(var(--nb-border))]"
                      style={{ background: SLATE }}>
                      <Play className="h-4 w-4 fill-current" />{ar ? "العب" : "Play"}
                    </Link>
                  </div>
                </li>
              );
            })}
            {shown.length === 0 && (
              <li className="px-5 py-10 text-center text-sm text-black/45">{ar ? "ما في اختبار بهذا الاسم" : "No quiz matches that"}</li>
            )}
          </ul>
        </>
      )}
    </div>
  );
};

export default Quizzes;
