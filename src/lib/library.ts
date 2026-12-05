// ── The library ─────────────────────────────────────────────────────────────
// Ready-made quizzes organized grade -> subject -> unit -> lesson, so a teacher
// can play a lesson without writing a single question. JSON in src/data/library,
// one file per grade and subject (drafted by a model from the Saudi curriculum's
// units and lessons, not yet reviewed by teachers), plus a Nafs practice track
// built from the official performance levels (one lesson per level).
//
// Playing a lesson copies it into the teacher's own quizzes (like the sample
// quiz) and opens the host screen, so every existing game mode works on it.

import { supabase } from "@/integrations/supabase/client";
import type { BuddyShape } from "@/components/site/buddyShapes";

export type LibQuestion = { text: string; options: string[]; correct_index: number; difficulty: "easy" | "medium" | "hard" };
export type LibLesson = { titleAr: string; titleEn: string; level?: string; skillsAr?: string[]; questions: LibQuestion[] };
export type LibUnit = { titleAr: string; titleEn: string; lessons: LibLesson[] };
export type LibSubject = { id: string; nameAr: string; nameEn: string; units: LibUnit[]; grade?: number };

// One JSON file per grade and subject, g<grade>-<subject>.json. Each grade is
// loaded only when a teacher opens it, so the questions never weigh down the
// rest of the app.
const FILES = import.meta.glob<{ default: LibSubject }>("../data/library/g*-*.json");
const fileGrade = (path: string) => Number(path.match(/\/g(\d+)-[^/]+\.json$/)?.[1]);

// Nafs practice is its own category, not scattered through the grades.
const isNafsFile = (path: string) => /-nafs\.json$/.test(path);
const gradesOf = (paths: string[]) => [...new Set(paths.map(fileGrade))].filter(Boolean).sort((a, b) => a - b);
export const GRADES: number[] = gradesOf(Object.keys(FILES).filter(p => !isNafsFile(p)));
export const NAFS_GRADES: number[] = gradesOf(Object.keys(FILES).filter(isNafsFile));

const ORDER = ["nafs", "arabic", "math", "science", "english", "islamic", "social", "digital", "critical",
  "physics", "chemistry", "biology", "earth"];
const rank = (id: string) => (ORDER.indexOf(id) + 1 || ORDER.length + 1);

const cache = new Map<number, Promise<LibSubject[]>>();
export const loadGrade = (grade: number): Promise<LibSubject[]> => {
  if (!cache.has(grade)) {
    const paths = Object.keys(FILES).filter(p => fileGrade(p) === grade && !isNafsFile(p));
    cache.set(grade, Promise.all(paths.map(p => FILES[p]().then(m => m.default)))
      .then(list => list.sort((a, b) => rank(a.id) - rank(b.id))));
  }
  return cache.get(grade)!;
};

/** The Nafs tracks, one per tested grade (3, 6, 9), each with its subjects as units. */
let nafsCache: Promise<LibSubject[]> | null = null;
export const loadNafs = (): Promise<LibSubject[]> =>
  (nafsCache ??= Promise.all(Object.keys(FILES).filter(isNafsFile).sort((a, b) => fileGrade(a) - fileGrade(b))
    .map(p => FILES[p]().then(m => {
      const g = fileGrade(p);
      return { ...m.default, id: `nafs-${g}`, nameAr: gradeName(g, true), nameEn: gradeName(g, false), grade: g };
    }))));

const ORDINAL_AR = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
/** "الصف الأول" .. "الصف السادس", then the intermediate and secondary years the way Saudi schools say them. */
export const gradeName = (g: number, ar: boolean) => {
  if (!ar) return `Grade ${g}`;
  if (g <= 6) return `الصف ${ORDINAL_AR[g]}`;
  if (g <= 9) return `${ORDINAL_AR[g - 6]} متوسط`;
  return `${ORDINAL_AR[g - 9]} ثانوي`;
};
export const gradeShort = (g: number, ar: boolean) =>
  !ar ? String(g) : g <= 6 ? String(g) : g <= 9 ? `${g - 6} م` : `${g - 9} ث`;

/** The subjects shown on the dashboard's library panel (no data needed to draw them). */
export const SHELF: { id: string; nameAr: string; nameEn: string }[] = [
  { id: "nafs", nameAr: "نافس", nameEn: "Nafs" },
  { id: "math", nameAr: "الرياضيات", nameEn: "Math" },
  { id: "science", nameAr: "العلوم", nameEn: "Science" },
  { id: "arabic", nameAr: "لغتي", nameEn: "Arabic" },
  { id: "english", nameAr: "الإنجليزية", nameEn: "English" },
  { id: "social", nameAr: "الاجتماعيات", nameEn: "Social studies" },
  { id: "islamic", nameAr: "الإسلامية", nameEn: "Islamic studies" },
  { id: "digital", nameAr: "المهارات الرقمية", nameEn: "Digital skills" },
];

/** Each subject drawn as a buddy, in the library and on the dashboard. */
const LOOKS: Record<string, { shape: BuddyShape; color: string }> = {
  nafs:      { shape: "splash",   color: "#E07A5F" },
  math:      { shape: "blob",     color: "#0E7C7B" },
  science:   { shape: "sprout",   color: "#A9CB1E" },
  arabic:    { shape: "tulips",   color: "#E3CC98" },
  english:   { shape: "pinwheel", color: "#7FA7C9" },
  social:    { shape: "hill",     color: "#C9A66B" },
  islamic:   { shape: "bows",     color: "#5E8A1E" },
  digital:   { shape: "stack",    color: "#9C89B8" },
  critical:  { shape: "coral",    color: "#D98E73" },
  physics:   { shape: "pinwheel", color: "#3F5A63" },
  chemistry: { shape: "pebble",   color: "#C8783A" },
  biology:   { shape: "maple",    color: "#3a9e6e" },
  earth:     { shape: "bush",     color: "#8B6F47" },
};
const SPARE: BuddyShape[] = ["heart", "spool", "cross", "buddy"];
export const look = (id: string) => LOOKS[id.startsWith("nafs") ? "nafs" : id] ?? {
  shape: SPARE[[...id].reduce((h, c) => h + c.charCodeAt(0), 0) % SPARE.length], color: "#7C8B8F",
};

export const lessonCount = (s: LibSubject) => s.units.reduce((n, u) => n + u.lessons.length, 0);

/** Copy a lesson into the teacher's quizzes and return the new quiz id. */
export const copyLesson = async (userId: string, grade: number, subject: LibSubject, lesson: LibLesson, ar: boolean, unit?: LibUnit): Promise<string> => {
  const nafs = subject.id.startsWith("nafs");
  const lessonName = ar ? lesson.titleAr : lesson.titleEn;
  // a Nafs lesson is named by its level, so its title needs the subject (the unit) too
  const title = nafs && unit
    ? `${ar ? "نافس" : "Nafs"} ${ar ? subject.nameAr : subject.nameEn}: ${ar ? unit.titleAr : unit.titleEn} - ${lessonName}`
    : `${ar ? subject.nameAr : subject.nameEn}: ${lessonName}`;
  const { data: quiz, error } = await supabase.from("quizzes")
    .insert({ created_by: userId, title, subject: nafs ? (ar ? "نافس" : "Nafs") : ar ? subject.nameAr : subject.nameEn,
      grade_level: String(subject.grade ?? grade), source: "manual" })
    .select("id").single();
  if (error) throw error;
  const rows = lesson.questions.map((q, i) => ({
    quiz_id: quiz.id, position: i, text: q.text, options: q.options,
    correct_index: q.correct_index, difficulty: q.difficulty, nafs_level: nafs ? lesson.level ?? null : null,
  }));
  const { error: qErr } = await supabase.from("questions").insert(rows);
  if (qErr) throw qErr;
  return quiz.id;
};

/** A whole Nafs subject (all four levels) as one quiz: every question keeps its
 *  level, so the results can place each student on a level (src/lib/nafs.ts). */
export const copyNafsUnit = async (userId: string, subject: LibSubject, unit: LibUnit, ar: boolean): Promise<string> => {
  const title = `${ar ? "نافس" : "Nafs"} ${ar ? subject.nameAr : subject.nameEn}: ${ar ? unit.titleAr : unit.titleEn} - ${ar ? "كل المستويات" : "all levels"}`;
  const { data: quiz, error } = await supabase.from("quizzes")
    .insert({ created_by: userId, title, subject: ar ? "نافس" : "Nafs", grade_level: String(subject.grade ?? ""), source: "manual" })
    .select("id").single();
  if (error) throw error;
  const rows = unit.lessons.flatMap(l => l.questions.map(q => ({ q, level: l.level ?? null })))
    .map(({ q, level }, i) => ({
      quiz_id: quiz.id, position: i, text: q.text, options: q.options,
      correct_index: q.correct_index, difficulty: q.difficulty, nafs_level: level,
    }));
  const { error: qErr } = await supabase.from("questions").insert(rows);
  if (qErr) throw qErr;
  return quiz.id;
};
