// The class on the Nafs performance levels, for a game whose questions carry
// their level (Library "play all levels"). Used by the results page and the
// homework monitor. Rules in src/lib/nafs.ts.
import { NAFS_LEVELS, PASS, classSummary, isNafsLevel, nafsLevelName, placeStudent, type NafsLevel } from "@/lib/nafs";

export const NafsPanel = ({ questions, responses, students, ar }: { questions: any[]; responses: any[]; students: any[]; ar: boolean }) => {
  const levelOf = new Map(questions.filter(q => isNafsLevel(q.nafs_level)).map(q => [q.id, q.nafs_level as NafsLevel]));
  const byStudent = students.map(st => responses
    .filter(r => r.student_id === st.id && levelOf.has(r.question_id))
    .map(r => ({ level: levelOf.get(r.question_id)!, correct: !!r.is_correct })));
  const sum = classSummary(byStudent);
  if (!sum.placed) return null;
  const rows: (NafsLevel | "below")[] = [...[...NAFS_LEVELS].reverse(), "below"];
  const top = Math.max(1, ...Object.values(sum.counts));
  const pct = (x: number | null) => (x === null ? "-" : `${Math.round(x * 100)}%`);
  return (
    <div className="rounded-xl border-2 border-[hsl(var(--nb-border))] bg-white p-5 shadow-[4px_4px_0_0_rgba(0,0,0,0.35)]">
      <h2 className="text-lg font-black text-primary">{ar ? "نتيجة الفصل في نافس" : "The class on Nafs"}</h2>
      <div className="mt-3 flex flex-wrap gap-x-10 gap-y-3">
        <div>
          <div className="text-xs font-bold text-primary/55">{ar ? "متوسط الفصل" : "Class average"}</div>
          <div className="text-[34px] font-black leading-none tabular-nums text-primary" dir="ltr">{pct(sum.overall)}</div>
        </div>
        {sum.median && (
          <div>
            <div className="text-xs font-bold text-primary/55">{ar ? "مستوى الفصل" : "Class level"}</div>
            <div className="text-[22px] font-black leading-tight text-primary mt-1">{nafsLevelName(sum.median, ar)}</div>
          </div>
        )}
        <div>
          <div className="text-xs font-bold text-primary/55">{ar ? "طلاب" : "Students"}</div>
          <div className="text-[34px] font-black leading-none tabular-nums text-primary">{sum.placed}</div>
        </div>
      </div>
      <div className="mt-4 space-y-2">
        {rows.map(l => (
          <div key={l} className="flex items-center gap-3">
            <span className="w-44 shrink-0 text-sm font-bold text-primary">{nafsLevelName(l, ar)}</span>
            <div className="h-6 flex-1 rounded-md bg-primary/10 overflow-hidden">
              <div className="h-full rounded-md bg-[#E8765C]" style={{ width: `${(sum.counts[l] / top) * 100}%` }} />
            </div>
            <span className="w-16 shrink-0 text-end text-sm font-black tabular-nums text-primary">
              {sum.counts[l]} {ar ? "طالب" : sum.counts[l] === 1 ? "student" : "students"}
            </span>
            <span className="w-24 shrink-0 text-end text-xs font-bold text-primary/55">
              {l === "below" ? null : <>{ar ? "صح" : "right"} <span dir="ltr">{pct(sum.accuracy[l as NafsLevel])}</span></>}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {students.map((st, i) => byStudent[i].length ? (
          <span key={st.id} className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
            <span dir="auto">{st.name}</span><span className="opacity-60">·</span>{nafsLevelName(placeStudent(byStudent[i]), ar)}
          </span>
        ) : null)}
      </div>
      <p className="mt-4 text-xs text-primary/55 leading-relaxed">
        {ar
          ? `يصل الطالب لمستوى إذا جاوب صح على ${Math.round(PASS * 100)}% من أسئلته على الأقل وعلى كل المستويات اللي تحته. تقدير تدريبي مبني على وصف المستويات الرسمي، وليس نتيجة نافس الرسمية.`
          : `A student reaches a level by answering at least ${Math.round(PASS * 100)}% of its questions right, and every level below it. A practice estimate from the official level descriptions, not an official Nafs result.`}
      </p>
    </div>
  );
};
