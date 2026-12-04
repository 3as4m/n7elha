// ── Quiz editor ─────────────────────────────────────────────────────────────
// Built like a slide editor: the questions as a list down the side, the one
// being edited on a white stage, and its four answers as the same solid
// colored tiles students see in the game, so the teacher writes the question
// the way it will look on the phones. Tap a tile's circle to mark it right.

import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Plus, Trash2, Upload, Save, Check, Image as ImageIcon, X, Wand2, ArrowLeft, ArrowUp, ArrowDown, Copy } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

type Q = { id?: string; text: string; options: string[]; correct_index: number; difficulty: "easy" | "medium" | "hard"; image_url?: string | null };

const INK = "#14282D";
const SLATE = "#2B3F45";
const CREAM = "#F3E7C9";
const LIME = "#A9CB1E";
const CORAL = "#E07A5F";
const NB = "border-2 border-[hsl(var(--nb-border))] shadow-[3px_3px_0_0_hsl(var(--nb-border))]";
// the answer colors of the Classic game
const TILE = ["#3a9e6e", "#3F5A63", "#C8783A", "#8B4A3A"];

const blank = (): Q => ({ text: "", options: ["", "", "", ""], correct_index: 0, difficulty: "medium", image_url: null });
// Latin text reads left to right; numbers and Arabic follow the interface.
const dirFor = (s: string, ar: boolean) => (/[A-Za-z]/.test(s) && !/[\u0600-\u06FF]/.test(s)) ? "ltr" : (ar ? "rtl" : "ltr");
const complete = (q: Q) => !!q.text.trim() && q.options.every(o => o.trim());

const QuizEditor = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const { user } = useAuth();

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [questions, setQuestions] = useState<Q[]>([blank()]);
  const [cur, setCur] = useState(0);
  const [saving, setSaving] = useState(false);
  const [source, setSource] = useState<"manual" | "ai">("manual");
  const [imgBusy, setImgBusy] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!id) return;
    (async () => {
      const { data: quiz } = await supabase.from("quizzes").select("*").eq("id", id).maybeSingle();
      if (!quiz) return;
      setTitle(quiz.title); setSubject(quiz.subject ?? ""); setGrade(quiz.grade_level ?? "");
      setSource(quiz.source as any);
      const { data: qs } = await supabase.from("questions").select("*").eq("quiz_id", id).order("position");
      if (qs?.length) {
        setQuestions(qs.map((q: any) => ({
          id: q.id, text: q.text, options: q.options as string[],
          correct_index: q.correct_index, difficulty: q.difficulty as any,
          image_url: q.image_url ?? null,
        })));
      }
    })();
  }, [id]);

  const q = questions[Math.min(cur, questions.length - 1)];
  const letters = ar ? ["أ", "ب", "ج", "د"] : ["A", "B", "C", "D"];

  const patch = (p: Partial<Q>) => setQuestions(qs => qs.map((x, i) => i === cur ? { ...x, ...p } : x));
  const setOpt = (oi: number, v: string) => patch({ options: q.options.map((o, j) => j === oi ? v : o) });

  const go = (i: number) => { setCur(i); setTimeout(() => textRef.current?.focus(), 30); };
  const add = () => { setQuestions(qs => [...qs, blank()]); go(questions.length); };
  const duplicate = () => { setQuestions(qs => [...qs.slice(0, cur + 1), { ...qs[cur], id: undefined }, ...qs.slice(cur + 1)]); setCur(cur + 1); };
  const remove = () => {
    if (questions.length === 1) { setQuestions([blank()]); return; }
    setQuestions(qs => qs.filter((_, i) => i !== cur));
    setCur(c => Math.max(0, c - 1));
  };
  const move = (d: -1 | 1) => {
    const j = cur + d;
    if (j < 0 || j >= questions.length) return;
    setQuestions(qs => { const n = [...qs]; [n[cur], n[j]] = [n[j], n[cur]]; return n; });
    setCur(j);
  };

  const storeImage = async (blob: Blob, ext: string) => {
    const path = `${user?.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from("question-images").upload(path, blob, { contentType: blob.type || "image/png" });
    if (error) throw error;
    return supabase.storage.from("question-images").getPublicUrl(path).data.publicUrl;
  };
  const uploadImage = async (file: File) => {
    setImgBusy(true);
    try { patch({ image_url: await storeImage(file, file.name.split(".").pop() || "png") }); }
    catch (e: any) { toast.error(e.message || "Error"); }
    finally { setImgBusy(false); }
  };
  const generateImage = async () => {
    if (!q.text.trim()) { toast.error(ar ? "اكتب السؤال أولاً" : "Write the question first"); return; }
    setImgBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-question-image", { body: { prompt: q.text } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const blob = await (await fetch(data.image)).blob();
      patch({ image_url: await storeImage(blob, "png") });
    } catch (e: any) { toast.error(e.message || "Error"); }
    finally { setImgBusy(false); }
  };

  const save = async () => {
    if (!user) return;
    if (!title.trim()) { toast.error(ar ? "اكتب عنوان الاختبار" : "Give the quiz a title"); return; }
    const bad = questions.findIndex(x => !complete(x));
    if (bad >= 0) {
      toast.error(ar ? `السؤال ${bad + 1} ناقص` : `Question ${bad + 1} is incomplete`);
      setCur(bad);
      return;
    }
    setSaving(true);
    try {
      let quizId = id;
      if (quizId) {
        await supabase.from("quizzes").update({ title, subject, grade_level: grade, source }).eq("id", quizId);
        await supabase.from("questions").delete().eq("quiz_id", quizId);
      } else {
        const { data, error } = await supabase.from("quizzes")
          .insert({ created_by: user.id, title, subject, grade_level: grade, source }).select().single();
        if (error) throw error;
        quizId = data.id;
      }
      const rows = questions.map((x, i) => ({
        quiz_id: quizId!, position: i, text: x.text, options: x.options,
        correct_index: x.correct_index, difficulty: x.difficulty, image_url: x.image_url ?? null,
      }));
      const { error } = await supabase.from("questions").insert(rows);
      if (error) throw error;
      navigate(`/app/quizzes`);
    } catch (e: any) {
      toast.error(e.message || "Error");
    } finally {
      setSaving(false);
    }
  };

  const done = questions.filter(complete).length;

  return (
    <div className="-m-4 md:-m-8 min-h-screen flex flex-col" style={{ background: CREAM, color: INK }}>
      {/* ── top bar ── */}
      <header className="sticky top-0 z-30 flex items-center gap-3 px-4 sm:px-6 h-16 bg-white border-b-2 border-[hsl(var(--nb-border))]">
        <button onClick={() => navigate("/app/quizzes")} aria-label={ar ? "رجوع" : "Back"}
          className="h-10 w-10 shrink-0 grid place-items-center rounded-full hover:bg-black/5">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} dir={dirFor(title, ar)}
          placeholder={ar ? "اكتب عنوان الاختبار" : "Quiz title"}
          className="flex-1 min-w-0 bg-transparent text-[18px] sm:text-[20px] font-black outline-none placeholder:font-semibold placeholder:text-black/30" />
        <span className="hidden sm:block text-sm font-bold tabular-nums text-black/50">
          {ar ? `${done} من ${questions.length} جاهزة` : `${done} of ${questions.length} ready`}
        </span>
        <button onClick={save} disabled={saving}
          className={`shrink-0 flex items-center gap-2 rounded-xl px-4 sm:px-5 h-11 text-sm font-black text-white ${NB} transition-all hover:translate-x-px hover:translate-y-px disabled:opacity-60`}
          style={{ background: SLATE }}>
          <Save className="h-4 w-4" />{saving ? "..." : t("save_quiz")}
        </button>
      </header>

      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* ── question list ── */}
        <aside className="md:w-64 shrink-0 md:border-e-2 border-b-2 md:border-b-0 border-[hsl(var(--nb-border))] bg-white/60">
          <ol className="flex md:flex-col gap-1.5 p-3 overflow-x-auto md:overflow-x-visible md:overflow-y-auto md:max-h-[calc(100vh-4rem)] md:sticky md:top-16">
            {questions.map((x, i) => {
              const on = i === cur;
              const ok = complete(x);
              return (
                <li key={i} className="shrink-0">
                  <button onClick={() => go(i)}
                    className={cn("w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-start transition-colors",
                      on ? "text-white" : "hover:bg-black/5")}
                    style={on ? { background: SLATE } : undefined}>
                    <span className={cn("h-7 w-7 shrink-0 grid place-items-center rounded-full text-[13px] font-black tabular-nums",
                      on ? "bg-white text-[#2B3F45]" : "bg-black/[0.07]")}>{i + 1}</span>
                    <span dir="auto" className={cn("hidden md:block flex-1 min-w-0 truncate text-[13px] font-semibold", !x.text.trim() && (on ? "text-white/60" : "text-black/35"))}>
                      {x.text.trim() || (ar ? "سؤال جديد" : "New question")}
                    </span>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: ok ? LIME : CORAL }}
                      title={ok ? (ar ? "جاهز" : "Ready") : (ar ? "ناقص" : "Incomplete")} />
                  </button>
                </li>
              );
            })}
            <li className="shrink-0">
              <button onClick={add}
                className="w-full h-11 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-black/25 px-3 text-[13px] font-bold hover:border-black/50 hover:bg-white">
                <Plus className="h-4 w-4" /><span className="hidden md:inline">{t("add_question")}</span>
              </button>
            </li>
          </ol>
        </aside>

        {/* ── the stage ── */}
        <main className="flex-1 min-w-0 px-4 sm:px-8 py-6">
          <div className="max-w-3xl mx-auto">
            {/* toolbar */}
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <span className="text-[15px] font-black me-1">{ar ? `السؤال ${cur + 1}` : `Question ${cur + 1}`}</span>
              <div className="flex rounded-xl bg-white p-1 border-2 border-[hsl(var(--nb-border))]">
                {(["easy", "medium", "hard"] as const).map(d => (
                  <button key={d} onClick={() => patch({ difficulty: d })}
                    className={cn("px-3 h-8 rounded-lg text-[13px] font-bold transition-colors", q.difficulty === d ? "text-white" : "text-black/55 hover:text-black")}
                    style={q.difficulty === d ? { background: SLATE } : undefined}>
                    {t(d)}
                  </button>
                ))}
              </div>
              <div className="ms-auto flex items-center gap-1">
                <Tool label={ar ? "تحريك لأعلى" : "Move up"} onClick={() => move(-1)} disabled={cur === 0}><ArrowUp className="h-4 w-4" /></Tool>
                <Tool label={ar ? "تحريك لأسفل" : "Move down"} onClick={() => move(1)} disabled={cur === questions.length - 1}><ArrowDown className="h-4 w-4" /></Tool>
                <Tool label={ar ? "تكرار" : "Duplicate"} onClick={duplicate}><Copy className="h-4 w-4" /></Tool>
                <Tool label={ar ? "حذف" : "Delete"} onClick={remove} danger><Trash2 className="h-4 w-4" /></Tool>
              </div>
            </div>

            {/* question */}
            <div className="rounded-2xl bg-white border-2 border-[hsl(var(--nb-border))] shadow-[5px_5px_0_0_hsl(var(--nb-border))]">
              <textarea ref={textRef} value={q.text} onChange={e => patch({ text: e.target.value })} dir="auto"
                placeholder={ar ? "اكتب السؤال هنا" : "Type the question here"} maxLength={500} rows={3}
                className="block w-full resize-none bg-transparent px-5 pt-5 pb-3 text-center text-[20px] sm:text-[24px] font-black leading-snug outline-none placeholder:text-black/25" />
              <div className="flex flex-wrap items-center justify-center gap-2 px-4 pb-4">
                {q.image_url ? (
                  <div className="relative">
                    <img src={q.image_url} alt="" className="max-h-56 rounded-xl" />
                    <div className="absolute top-2 end-2 flex gap-1">
                      <label className="h-8 px-3 rounded-full bg-white text-xs font-bold cursor-pointer inline-flex items-center gap-1 border-2 border-[hsl(var(--nb-border))]">
                        <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) uploadImage(f); e.currentTarget.value = ""; }} />
                        <Upload className="h-3 w-3" />{ar ? "استبدال" : "Replace"}
                      </label>
                      <button onClick={() => patch({ image_url: null })} aria-label={ar ? "إزالة الصورة" : "Remove image"}
                        className="h-8 w-8 rounded-full bg-white grid place-items-center border-2 border-[hsl(var(--nb-border))]">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <label className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-black/[0.06] hover:bg-black/10 cursor-pointer text-[13px] font-bold">
                      <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) uploadImage(f); e.currentTarget.value = ""; }} />
                      <ImageIcon className="h-4 w-4" />{imgBusy ? "..." : (ar ? "إضافة صورة" : "Add image")}
                    </label>
                    <button onClick={generateImage} disabled={imgBusy}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-black/[0.06] hover:bg-black/10 text-[13px] font-bold disabled:opacity-50">
                      <Wand2 className="h-4 w-4" />{imgBusy ? "..." : (ar ? "توليد صورة" : "Generate image")}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* answers */}
            <p className="mt-6 mb-2 text-[13px] font-bold text-black/55">
              {ar ? "الإجابات: اضغط الدائرة على الإجابة الصحيحة" : "Answers: tap the circle on the right one"}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {q.options.map((opt, oi) => {
                const right = q.correct_index === oi;
                return (
                  <div key={oi}
                    className={cn("relative flex items-center gap-3 rounded-2xl px-3 min-h-[76px] border-2 border-[hsl(var(--nb-border))] transition-all",
                      right ? "shadow-[5px_5px_0_0_hsl(var(--nb-border))] -translate-y-0.5" : "shadow-[3px_3px_0_0_hsl(var(--nb-border))]")}
                    style={{ background: TILE[oi] }}>
                    <button onClick={() => patch({ correct_index: oi })} aria-pressed={right}
                      aria-label={ar ? `اجعل ${letters[oi]} الإجابة الصحيحة` : `Make ${letters[oi]} the right answer`}
                      className={cn("h-10 w-10 shrink-0 grid place-items-center rounded-full text-[15px] font-black transition-all",
                        right ? "bg-white" : "border-2 border-white/70 text-white hover:bg-white/15")}
                      style={right ? { color: TILE[oi] } : undefined}>
                      {right ? <Check className="h-6 w-6" strokeWidth={3.5} /> : letters[oi]}
                    </button>
                    <input value={opt} onChange={e => setOpt(oi, e.target.value)} dir={dirFor(opt, ar)} maxLength={200}
                      placeholder={`${ar ? "الإجابة" : "Answer"} ${letters[oi]}`}
                      className="flex-1 min-w-0 bg-transparent h-12 text-[17px] font-bold text-white outline-none placeholder:text-white/55" />
                    {right && (
                      <span className="absolute -top-3 end-3 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-black border-2 border-[hsl(var(--nb-border))]">
                        {ar ? "الصحيحة" : "Correct"}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* next */}
            <div className="mt-8 flex items-center justify-between">
              <button onClick={() => go(cur - 1)} disabled={cur === 0}
                className="h-10 px-4 rounded-xl text-sm font-bold hover:bg-black/5 disabled:opacity-30">
                {ar ? "السابق" : "Previous"}
              </button>
              {cur < questions.length - 1 ? (
                <button onClick={() => go(cur + 1)} className={`h-11 px-5 rounded-xl text-sm font-black bg-white ${NB}`}>
                  {ar ? "السؤال التالي" : "Next question"}
                </button>
              ) : (
                <button onClick={add} className={`h-11 px-5 rounded-xl text-sm font-black ${NB} flex items-center gap-2`} style={{ background: LIME }}>
                  <Plus className="h-4 w-4" />{t("add_question")}
                </button>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

const Tool = ({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) => (
  <button onClick={onClick} disabled={disabled} aria-label={label} title={label}
    className={cn("h-9 w-9 grid place-items-center rounded-xl bg-white border-2 border-[hsl(var(--nb-border))] disabled:opacity-30",
      danger ? "text-red-600 hover:bg-red-50" : "hover:bg-black/5")}>
    {children}
  </button>
);

export default QuizEditor;
