// DEV-ONLY: Who Is It with a made-up quiz and class, no server.
// /join/who-preview (?lang=en, ?mates=8 classmates who already played, ?q=10 questions, ?keep=1 to survive a reload,
// ?cards=rise,hush to fix the first draws)

import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import GuessWhoGame, { type WhoIO } from "@/pages/play/GuessWhoGame";
import { winPoints, type Card } from "@/lib/guessWho";
import type { PhoneQuestion } from "@/lib/studentApi";

const QUIZ: [string, string[], number][] = [
  ["أي كوكب يُعرف بالكوكب الأحمر؟", ["الزهرة", "المريخ", "المشتري", "زحل"], 1],
  ["كم يساوي ٧ × ٨؟", ["٥٤", "٤٨", "٥٦", "٦٣"], 2],
  ["ما عاصمة المملكة العربية السعودية؟", ["الرياض", "جدة", "الدمام", "أبها"], 0],
  ["ما الغاز الذي تحتاجه النباتات لعملية البناء الضوئي؟", ["الأكسجين", "النيتروجين", "الهيدروجين", "ثاني أكسيد الكربون"], 3],
  ["كم عدد أضلاع المسدس؟", ["خمسة", "ستة", "سبعة", "ثمانية"], 1],
  ["ما جمع كلمة «كتاب»؟", ["كُتّاب", "مكاتب", "كُتُب", "مكتبات"], 2],
  ["ما أكبر عضو في جسم الإنسان؟", ["الجلد", "الكبد", "الرئة", "القلب"], 0],
  ["في أي حالة تكون جزيئات المادة متباعدة جدًا وتتحرك بحرية؟", ["الصلبة", "السائلة", "المتجمدة", "الغازية"], 3],
  ["ما ناتج ١٤٤ ÷ ١٢؟", ["١٠", "١٢", "١٤", "١٦"], 1],
  ["ما الحيوان الملقب بسفينة الصحراء؟", ["الحصان", "الغزال", "الجمل", "الذئب"], 2],
];
const NAMES = ["محمد العتيبي", "سارة القحطاني", "محمد الشهري", "ليان", "عبدالعزيز الدوسري", "جنى", "يوسف", "ريما الحربي", "فيصل", "وتين", "أنس", "تالا"];

const WhoPreview = () => {
  const [sp] = useSearchParams();
  const [done, setDone] = useState(false);
  const id = useMemo(() => (sp.get("keep") ? "keep" : Math.random().toString(36).slice(2)), [sp]);
  const io = useMemo<WhoIO>(() => {
    const me = { id: "me", name: "أسامة", crypto: 0, correct_answers: 0, total_answers: 0 };
    const n = Number(sp.get("q") ?? 10);
    const quiz: PhoneQuestion[] = Array.from({ length: n }, (_, i) => ({ id: `q${i}`, position: i, text: QUIZ[i % 10][0], options: QUIZ[i % 10][1] }));
    const cards = (sp.get("cards")?.split(",") ?? []) as Card[];
    return {
      nextCard: () => cards.shift(),
      load: async () => ({
        ar: sp.get("lang") !== "en", me, questions: quiz, answered: [],
        mates: NAMES.slice(0, Number(sp.get("mates") ?? 0)).map((name, i) => ({ id: `m${i}`, name, avatar_color: i % 7, correct_answers: 7, total_answers: 10 })),
      }),
      answer: async (q, pick) => {
        const right = QUIZ[Number(q.slice(1)) % 10][2];
        if (pick === right) me.crypto += 100;
        return { correct: pick === right, correct_index: right, me: { ...me } };
      },
      win: async (_, left) => { me.crypto += winPoints(left); return { ...me }; },
    };
  }, [sp]);
  return done ? <div className="p-10 text-center">done</div> : <GuessWhoGame sessionId="preview" studentId={id} io={io} onDone={() => setDone(true)} />;
};
export default WhoPreview;
