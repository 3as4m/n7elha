// DEV-ONLY: Ghost Race with a made-up quiz and class, no server.
// /join/race-preview (?lang=en, ?mates=8 classmates who already raced, ?q=10 questions, ?img=1 questions with
// pictures, ?long=1 answers too long for the gates, ?keep=1 to survive a reload)

import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import GhostRaceGame, { type RaceIO } from "@/pages/play/GhostRaceGame";
import { NAMES, PICS, QUIZ } from "@/pages/play/WhoPreview";
import { inventRun } from "@/lib/ghostRace";
import { seeded } from "@/lib/guessWho";

const LONG: [string, string[], number] = ["لماذا يبدو القمر بأشكال مختلفة خلال الشهر الواحد عند النظر إليه من الأرض؟",
  ["لأن الأرض تحجب ضوء الشمس عنه كل ليلة", "لأننا نرى أجزاء مختلفة من نصفه المضيء", "لأن حجمه يتغير", "لأن الغيوم تغطيه"], 1];

const RacePreview = () => {
  const [sp] = useSearchParams();
  const [done, setDone] = useState(false);
  const id = useMemo(() => (sp.get("keep") ? "keep" : Math.random().toString(36).slice(2)), [sp]);
  const io = useMemo<RaceIO>(() => {
    const n = Number(sp.get("q") ?? 10), rnd = seeded("class");
    const quiz = Array.from({ length: n }, (_, i) => sp.get("img") ? PICS[i % 3] : sp.get("long") ? LONG : [QUIZ[i % 10][0], "", QUIZ[i % 10][1], QUIZ[i % 10][2]] as const)
      .map(x => x.length === 3 ? { text: x[0], img: "", options: x[1] as string[], right: x[2] as number } : { text: x[0], img: x[1], options: x[2] as string[], right: x[3] as number });
    const me: any = { id: "me", name: "أسامة", crypto: 0, race_run: null };
    const saved = JSON.parse(localStorage.getItem(`race_preview_${id}`) ?? "null");
    return {
      load: async () => ({
        ar: sp.get("lang") !== "en", me, answered: saved ? quiz.map((_, i) => `q${i}`).filter(q => !saved.queue.includes(q)) : [],
        questions: quiz.map((q, i) => ({ id: `q${i}`, position: i, text: q.text, options: q.options, image_url: q.img || undefined })),
        mates: NAMES.slice(0, Number(sp.get("mates") ?? 0)).map((name, i) => ({ id: `m${i}`, name, avatar_color: i % 7, race_run: inventRun(n, 0.6 + (i % 4) * 0.12, 3500 + (i % 5) * 700, rnd) })),
      }),
      answer: async (q, pick) => { await new Promise(r => setTimeout(r, 120)); const right = quiz[Number(q.slice(1))].right; return { correct: pick === right, correct_index: right }; },
      finish: async run => ({ ...me, race_run: run }),
    };
  }, [sp, id]);
  return done ? <div className="p-10 text-center">done</div> : <GhostRaceGame sessionId="preview" studentId={id} io={io} onDone={() => setDone(true)} />;
};
export default RacePreview;
