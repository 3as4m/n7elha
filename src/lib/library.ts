// ── The library ─────────────────────────────────────────────────────────────
// Ready-made quizzes organized grade -> subject -> unit -> lesson, so a teacher
// can play a lesson without writing a single question. A first look: Grade 6
// only, bundled as JSON in src/data/library (drafted by a model, not yet
// reviewed by teachers), plus a Nafs practice track built from the official
// grade 6 performance levels (reading, math, science; one lesson per level).
//
// Playing a lesson copies it into the teacher's own quizzes (like the sample
// quiz) and opens the host screen, so every existing game mode works on it.

import { supabase } from "@/integrations/supabase/client";
import type { BuddyShape } from "@/components/site/buddyShapes";
import nafs from "@/data/library/g6-nafs.json";
import math from "@/data/library/g6-math.json";
import science from "@/data/library/g6-science.json";
import arabic from "@/data/library/g6-arabic.json";
import english from "@/data/library/g6-english.json";
import social from "@/data/library/g6-social.json";
import islamic from "@/data/library/g6-islamic.json";
import digital from "@/data/library/g6-digital.json";

export type LibQuestion = { text: string; options: string[]; correct_index: number; difficulty: "easy" | "medium" | "hard" };
export type LibLesson = { titleAr: string; titleEn: string; level?: string; skillsAr?: string[]; questions: LibQuestion[] };
export type LibUnit = { titleAr: string; titleEn: string; lessons: LibLesson[] };
export type LibSubject = { id: string; nameAr: string; nameEn: string; units: LibUnit[] };

export const GRADE6: LibSubject[] = [nafs, math, science, arabic, english, social, islamic, digital] as LibSubject[];

/** Each subject drawn as a buddy, in the library and on the dashboard. */
export const LOOK: Record<string, { shape: BuddyShape; color: string }> = {
  nafs:    { shape: "splash",   color: "#E07A5F" },
  math:    { shape: "blob",     color: "#0E7C7B" },
  science: { shape: "sprout",   color: "#A9CB1E" },
  arabic:  { shape: "tulips",   color: "#E3CC98" },
  english: { shape: "pinwheel", color: "#7FA7C9" },
  social:  { shape: "hill",     color: "#C9A66B" },
  islamic: { shape: "bows",     color: "#5E8A1E" },
  digital: { shape: "stack",    color: "#9C89B8" },
};

export const lessonCount = (s: LibSubject) => s.units.reduce((n, u) => n + u.lessons.length, 0);

/** Copy a lesson into the teacher's quizzes and return the new quiz id. */
export const copyLesson = async (userId: string, subject: LibSubject, lesson: LibLesson, ar: boolean): Promise<string> => {
  const title = `${ar ? subject.nameAr : subject.nameEn}: ${ar ? lesson.titleAr : lesson.titleEn}`;
  const { data: quiz, error } = await supabase.from("quizzes")
    .insert({ created_by: userId, title, subject: ar ? subject.nameAr : subject.nameEn, grade_level: "6", source: "manual" })
    .select("id").single();
  if (error) throw error;
  const rows = lesson.questions.map((q, i) => ({
    quiz_id: quiz.id, position: i, text: q.text, options: q.options,
    correct_index: q.correct_index, difficulty: q.difficulty,
  }));
  const { error: qErr } = await supabase.from("questions").insert(rows);
  if (qErr) throw qErr;
  return quiz.id;
};
