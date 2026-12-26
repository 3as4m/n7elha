// DEV-ONLY: Who Is It with a made-up quiz and class, no server.
// /join/who-preview (?lang=en, ?mates=8 classmates who already played, ?q=10 questions, ?keep=1 to survive a reload,
// ?cards=rise,hush to fix the first draws,
// ?img=1 for questions with a graph, a wide and a tall picture)

import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import GuessWhoGame, { type WhoIO } from "@/pages/play/GuessWhoGame";
import { winPoints, type Card } from "@/lib/guessWho";
import type { PhoneQuestion } from "@/lib/studentApi";

export const QUIZ: [string, string[], number][] = [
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
const svg = (w: number, h: number, body: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="sans-serif" font-size="20" fill="#14282D"><rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`)}`;
export const PICS: [string, string, string[], number][] = [
  ["كم طالبًا اختار كرة القدم؟", svg(640, 460, [["السباحة", 8], ["كرة القدم", 14], ["الجري", 6], ["السلة", 10]].map(([n, v], i) => `<rect x="${95 + i * 135}" y="${400 - Number(v) * 24}" width="85" height="${Number(v) * 24}" fill="#2F8F8A"/><text x="${137 + i * 135}" y="432" text-anchor="middle">${n}</text>`).join("") + [0, 4, 8, 12, 16].map(v => `<path d="M70 ${400 - v * 24}H620" stroke="#14282D" stroke-opacity=".25"/><text x="50" y="${407 - v * 24}" text-anchor="middle">${v}</text>`).join("")), ["٨", "١٤", "١٠", "١٦"], 1],
  ["أي نقطة على خط الأعداد تمثل العدد ٣؟", svg(900, 200, `<path d="M40 110H860" stroke="#14282D" stroke-width="4"/>${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${90 + i * 144} 95v30" stroke="#14282D" stroke-width="4"/>`).join("")}<text x="85" y="160">0</text><text x="230" y="75">A</text><text x="374" y="75">B</text><text x="518" y="75">C</text><text x="662" y="75">D</text>`), ["A", "B", "C", "D"], 2],
  ["ما درجة الحرارة التي يشير إليها الميزان؟", svg(300, 700, `<rect x="120" y="40" width="50" height="540" rx="25" fill="none" stroke="#14282D" stroke-width="5"/><circle cx="145" cy="610" r="50" fill="#D9532C"/><rect x="133" y="280" width="24" height="320" fill="#D9532C"/>${[0, 10, 20, 30, 40, 50].map(v => `<path d="M170 ${560 - v * 9.33}h25" stroke="#14282D" stroke-width="4"/><text x="205" y="${567 - v * 9.33}">${v}</text>`).join("")}`), ["١٠", "٢٠", "٣٠", "٤٠"], 2],
];
export const NAMES = ["محمد العتيبي", "سارة القحطاني", "محمد الشهري", "ليان", "عبدالعزيز الدوسري", "جنى", "يوسف", "ريما الحربي", "فيصل", "وتين", "أنس", "تالا"];

const WhoPreview = () => {
  const [sp] = useSearchParams();
  const [done, setDone] = useState(false);
  const id = useMemo(() => (sp.get("keep") ? "keep" : Math.random().toString(36).slice(2)), [sp]);
  const io = useMemo<WhoIO>(() => {
    const me = { id: "me", name: "أسامة", crypto: 0, correct_answers: 0, total_answers: 0 };
    const n = Number(sp.get("q") ?? 10);
    const pics = !!sp.get("img");
    const quiz: PhoneQuestion[] = Array.from({ length: n }, (_, i) => pics
      ? { id: `q${i}`, position: i, text: PICS[i % 3][0], image_url: PICS[i % 3][1], options: PICS[i % 3][2] }
      : { id: `q${i}`, position: i, text: QUIZ[i % 10][0], options: QUIZ[i % 10][1] });
    const cards = (sp.get("cards")?.split(",") ?? []) as Card[];
    return {
      nextCard: () => cards.shift(),
      load: async () => ({
        ar: sp.get("lang") !== "en", me, questions: quiz, answered: [],
        mates: NAMES.slice(0, Number(sp.get("mates") ?? 0)).map((name, i) => ({ id: `m${i}`, name, avatar_color: i % 7, correct_answers: 7, total_answers: 10 })),
      }),
      answer: async (q, pick) => {
        const k = Number(q.slice(1)), right = pics ? PICS[k % 3][3] : QUIZ[k % 10][2];
        if (pick === right) me.crypto += 100;
        return { correct: pick === right, correct_index: right, me: { ...me } };
      },
      win: async (_, left) => { me.crypto += winPoints(left); return { ...me }; },
    };
  }, [sp]);
  return done ? <div className="p-10 text-center">done</div> : <GuessWhoGame sessionId="preview" studentId={id} io={io} onDone={() => setDone(true)} />;
};
export default WhoPreview;
