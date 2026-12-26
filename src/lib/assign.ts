// ── Assign (play at home) ───────────────────────────────────────────────────
// A teacher either Hosts a game (live, room code, projector) or Assigns it (a
// link, played at home before a due date). An assignment is an ordinary game
// session of one of the modes below with `settings.assign = true`, created
// already `running` so the link works the moment it is shared.
//
// There is no shared clock. Classic homework has no clock at all: each student
// answers every question of the quiz once (a reload carries on where they
// stopped) and is done. Don't Look Down keeps one, since its climb is sized to
// the play time: every student gets their own `settings.minutes`, counted from
// the moment they joined (`game_students.joined_at`), and closing the tab
// doesn't stop it. Either way a student gets one go. The class leaderboard
// fills in over the days as students play.
//
// Only modes a student can play alone qualify: Don't Look Down is a solo climb,
// Classic a solo score race, Who Is It a match against a bot sitting in for a
// classmate, Ghost Race a race against classmates' recorded runs. The rest need a projector (Lava Floor) or
// classmates playing at the same moment (Crypto Rush, Pass It, Paint Fight,
// Humans vs Zombies), so they stay Host only.

import { clock } from "@/lib/ghostRace";

export const ASSIGNABLE_MODES = ["ghostrace", "guesswho", "dontlookdown", "classic"] as const;

/** Games made for home: they never show under Host. */
export const HOME_ONLY_MODES = ["ghostrace", "guesswho"] as const;
export const isHomeOnly = (mode: string) => (HOME_ONLY_MODES as readonly string[]).includes(mode);

/** Games that say themselves when the student is done: Who Is It asks missed
 *  questions again and finishes its last round after the final one, Ghost Race too. */
export const endsItself = (mode: string | null | undefined) => mode === "guesswho" || mode === "ghostrace";

export const isAssignable = (mode: string | null | undefined) =>
  !!mode && (ASSIGNABLE_MODES as readonly string[]).includes(mode);

export const isAssignment = (settings: any) => !!settings?.assign;

/** The due date has passed, or the teacher closed it. */
export const assignmentClosed = (session: any, now = Date.now()) => {
  if (!session) return false;
  if (session.status === "finished" || session.status === "cancelled") return true;
  const due = session.settings?.dueAt;
  return !!due && now > new Date(due).getTime();
};

/** Whether an assignment of this mode runs on a play-time clock (else: every question once). */
export const assignTimed = (mode: string | null | undefined) => mode === "dontlookdown";

/** When this student's own play time runs out (null: no clock). */
export const personalEndsAt = (student: { joined_at?: string | null } | null, settings: any) => {
  if (!student?.joined_at || !assignTimed(settings?.mode)) return null;
  const mins = Number(settings?.minutes) || 5;
  return new Date(student.joined_at).getTime() + mins * 60_000;
};

/** The number a mode is won on, and how to say it. */
export const assignScore = (student: any, mode: string) =>
  mode === "dontlookdown" ? Math.round(student?.height_reached ?? 0) : (student?.crypto ?? 0);

/** The score as shown. Ghost Race is won on time, so there it's the race time. */
export const assignScoreText = (student: any, mode: string): string =>
  mode !== "ghostrace" ? String(assignScore(student, mode)) : student?.race_ms ? clock(student.race_ms) : "–";

export const assignScoreLabel = (mode: string, ar: boolean) =>
  mode === "ghostrace" ? "" : mode === "dontlookdown" ? (ar ? "م" : "m") : (ar ? "نقطة" : "pts");

export const rankAssignment = <T,>(students: T[], mode: string) =>
  [...students].sort((a: any, b: any) => mode === "ghostrace"
    // fastest first, then whoever is still on the road by how much they got right
    ? (a.race_ms ?? Infinity) - (b.race_ms ?? Infinity) || assignScore(b, mode) - assignScore(a, mode)
    : assignScore(b, mode) - assignScore(a, mode));
