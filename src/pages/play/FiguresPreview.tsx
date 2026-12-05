// DEV only: /join/figures-preview — try it: describe a quiz, generate it with
// figures (generate-quiz-lab, Gemini 2.5 Flash then 3.6 Flash) and see every
// question as it would come out, nothing saved. Below: every figure type.
// (?lab=1) the figure test results from /figure-lab.json, per model.
import { useEffect, useState } from "react";
import { QuestionFigure } from "@/components/QuestionFigure";
import { cleanFigure, parseFigure } from "@/lib/figures";
import { supabase } from "@/integrations/supabase/client";

const SAMPLES: { q: string; figure: unknown }[] = [
  { q: "ما قيمة الدالة عندما x = 2؟", figure: { type: "function", functions: [{ expr: "x^2 - 1" }], xMin: -3, xMax: 3, points: [{ x: 1, y: 0, label: "A" }] } },
  { q: "عند أي نقطة يتقاطع المستقيمان؟", figure: { type: "function", functions: [{ expr: "2x + 1", label: "y = 2x + 1" }, { expr: "-x + 4", label: "y = -x + 4" }], xMin: -2, xMax: 4 } },
  { q: "ما سعة الدالة؟", figure: { type: "function", functions: [{ expr: "3*sin(x)" }], xMin: -6.3, xMax: 6.3 } },
  { q: "ما خط التقارب الرأسي؟", figure: { type: "function", functions: [{ expr: "1/(x-1)" }], xMin: -4, xMax: 5, yMin: -6, yMax: 6 } },
  { q: "في أي يوم قرأ الطلاب أكثر؟", figure: { type: "chart", kind: "bar", categories: ["السبت", "الأحد", "الاثنين", "الثلاثاء"], series: [{ values: [12, 18, 9, 15] }], yLabel: "الصفحات" } },
  { q: "كيف تغيّرت درجة الحرارة؟", figure: { type: "chart", kind: "line", categories: ["6", "9", "12", "15", "18"], series: [{ label: "الرياض", values: [24, 31, 38, 40, 33] }, { label: "أبها", values: [14, 19, 24, 25, 20] }] } },
  { q: "3 + 4 = ؟", figure: { type: "numberline", min: 0, max: 10, step: 1, marks: [{ value: 3 }], jumps: [{ from: 3, to: 7 }] } },
  { q: "كم الساعة؟", figure: { type: "clock", hour: 4, minute: 30 } },
  { q: "ما الكسر المظلل؟", figure: { type: "fraction", numerator: 3, denominator: 4, shape: "circle" } },
  { q: "ما الكسر المظلل؟", figure: { type: "fraction", numerator: 7, denominator: 5, shape: "bar" } },
  { q: "أي جملة ضرب تمثل النقاط؟", figure: { type: "array", rows: 3, cols: 5 } },
  { q: "ما مساحة المستطيل؟", figure: { type: "shape", shape: "rectangle", labels: { width: "8 سم", height: "5 سم" } } },
  { q: "ما طول الوتر؟", figure: { type: "shape", shape: "right_triangle", labels: { a: "3", b: "4", c: "?" } } },
  { q: "ما مساحة المثلث؟", figure: { type: "shape", shape: "triangle", labels: { base: "10 م", height: "6 م" } } },
  { q: "ما محيط الدائرة؟", figure: { type: "shape", shape: "circle", labels: { radius: "7 سم" } } },
  { q: "ما مساحة شبه المنحرف؟", figure: { type: "shape", shape: "trapezoid", labels: { top: "6", base: "10", height: "4" } } },
  { q: "ما قياس الزاوية الثالثة؟", figure: { type: "shape", shape: "triangle", angles: ["50°", "70°", "?"] } },
  { q: "لماذا لا يضيء المصباح؟", figure: { type: "circuit", layout: "series", parts: [{ kind: "battery" }, { kind: "bulb", label: "L1" }, { kind: "switch_open" }] } },
  { q: "ماذا يحدث إذا احترق المصباح L1؟", figure: { type: "circuit", layout: "parallel", parts: [{ kind: "battery" }, { kind: "bulb", label: "L1" }, { kind: "bulb", label: "L2" }] } },
  { q: "ما اسم هذا المركب؟", figure: { type: "molecule", smiles: "CCO" } },
  { q: "كم ذرة أكسجين في الجزيء؟", figure: { type: "molecule", smiles: "O=C=O", name: "CO2" } },
  { q: "ما متوسط الدرجات؟", figure: { type: "table", headers: ["الطالب", "الدرجة"], rows: [["سارة", 18], ["نورة", 15], ["ريم", 20]] } },
];

type LabQ = { model: string; topic: string; text: string; options: string[]; correct_index: number; figure?: unknown; verdict?: string };

const Card = ({ q, figure, note }: { q: string; figure: unknown; note?: React.ReactNode }) => (
  <div className="break-inside-avoid mb-5">
    {note}
    <div dir="auto" className="font-black text-[15px] mb-2 whitespace-pre-line">{q}</div>
    {figure ? (parseFigure(figure) ? <QuestionFigure figure={figure} />
      : <pre dir="ltr" className="text-[11px] bg-red-50 text-red-700 p-2 rounded-lg whitespace-pre-wrap">INVALID {JSON.stringify(figure)}</pre>)
      : <div className="text-xs text-black/40">no figure</div>}
  </div>
);

type GenQ = { text: string; options: string[]; correct_index: number; figure?: unknown };

const TryIt = () => {
  const [topic, setTopic] = useState("");
  const [n, setN] = useState(8);
  const [figs, setFigs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ model: string; sec: number; qs: GenQ[] } | null>(null);
  const [err, setErr] = useState("");
  const go = async () => {
    if (!topic.trim() || busy) return;
    setBusy(true); setErr(""); setOut(null);
    for (const model of ["gemini-2.5-flash", "gemini-3.6-flash"]) {
      const { data, error } = await supabase.functions.invoke("generate-quiz-lab", { body: { model, topics: topic, numQuestions: n, figures: figs } });
      const qs = (data?.parsed?.questions ?? []) as GenQ[];
      if (!error && qs.length) {
        setOut({ model, sec: Math.round((data.ms ?? 0) / 100) / 10, qs: qs.map(q => ({ ...q, figure: q.figure ? cleanFigure(q.figure, q) ?? undefined : undefined })) });
        setBusy(false); return;
      }
      setErr(String(error?.message ?? data?.error ?? data?.parseError ?? "no questions"));
    }
    setBusy(false);
  };
  const withFig = out?.qs.filter(q => q.figure).length ?? 0;
  return (
    <div className="max-w-3xl mx-auto mb-12">
      <div className="font-black text-2xl mb-3">جرّب الأشكال</div>
      <textarea value={topic} onChange={e => setTopic(e.target.value)} rows={3}
        placeholder="اكتب ما تريد كما يكتبه المعلم، مثلًا: الدوال التربيعية لأول ثانوي، أو قراءة الساعة للصف الثاني"
        className="w-full rounded-xl border-2 border-[#14282D] p-3 text-[15px] bg-white" />
      <div className="flex items-center gap-3 mt-3">
        <button onClick={go} disabled={busy} className="rounded-xl bg-[#14282D] text-white font-black px-5 py-2 disabled:opacity-50">
          {busy ? "جارٍ التوليد..." : "ولّد الاختبار"}
        </button>
        <label className="text-sm font-bold">عدد الأسئلة
          <input type="number" min={3} max={20} value={n} onChange={e => setN(Number(e.target.value))} className="w-16 ms-2 rounded-lg border-2 border-[#14282D] px-2 py-1" />
        </label>
        <button type="button" onClick={() => setFigs(v => !v)} aria-pressed={figs}
          className={`rounded-xl border-2 border-[#14282D] font-black px-4 py-2 text-sm flex items-center gap-2 ${figs ? "bg-[#14282D] text-white" : "bg-white"}`}>
          <span className={`w-4 h-4 rounded border-2 ${figs ? "bg-white border-white" : "border-[#14282D]"}`} />
          أضف رسومًا وأشكالًا
        </button>
        {out && <span dir="ltr" className="text-xs font-bold text-black/50">{out.model} · {out.sec}s · {withFig}/{out.qs.length} with a figure</span>}
      </div>
      {err && !out && <div dir="ltr" className="text-sm text-red-700 mt-2">{err}</div>}
      {out && (
        <div className="mt-6 space-y-8">
          {out.qs.map((q, i) => (
            <div key={i}>
              <div dir="auto" className="font-black text-[16px] mb-2">{i + 1}. {q.text}</div>
              {q.figure ? <div className="max-w-md mb-2"><QuestionFigure figure={q.figure} /></div> : null}
              <div className="grid grid-cols-2 gap-2">
                {q.options.map((o, j) => (
                  <div key={j} dir="auto" className={`rounded-lg px-3 py-2 text-[14px] font-bold ${j === q.correct_index ? "bg-[#14282D] text-white" : "bg-white/70"}`}>{o}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const FiguresPreview = () => {
  const lab = new URLSearchParams(location.search).get("lab");
  const [rows, setRows] = useState<LabQ[] | null>(null);
  useEffect(() => { if (lab) fetch("/figure-lab.json").then(r => r.json()).then(setRows); }, [lab]);
  const models = rows ? [...new Set(rows.map(r => r.model))] : [];
  const pick = new URLSearchParams(location.search).get("model");
  return (
    <div className="min-h-screen bg-[#F3E7C9] p-6" dir="rtl" style={{ color: "#14282D" }}>
      {!lab ? (<>
        <TryIt />
        <div className="font-black text-lg mb-3 opacity-60">كل أنواع الأشكال</div>
        <div className="columns-1 md:columns-2 xl:columns-3 gap-6">
          {SAMPLES.map((s, i) => <Card key={i} q={s.q} figure={s.figure} />)}
        </div>
      </>) : !rows ? "..." : (
        <div className="columns-1 md:columns-2 xl:columns-3 gap-6">
          {rows.filter(r => !pick || r.model === pick).filter(r => r.figure).map((r, i) => (
            <Card key={i} q={r.text} figure={r.figure}
              note={<div dir="ltr" className="text-[11px] font-bold text-black/50 mb-1">{r.model} · {r.topic} · answer: {r.options[r.correct_index]}{r.verdict ? ` · ${r.verdict}` : ""}</div>} />
          ))}
          <div className="text-xs">{models.join(" / ")}</div>
        </div>
      )}
    </div>
  );
};

export default FiguresPreview;
