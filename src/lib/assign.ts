// ── Assign (play at home) ───────────────────────────────────────────────────
// A teacher either Hosts a game (live, room code, projector) or Assigns it (a
// link, played at home before a due date). An assignment is an ordinary game
// session of one of the modes below with `settings.assign = true`, created
// already `running` so the link works the moment it is shared.
//
// There is no shared clock: every student gets their own `settings.minutes`,
// counted from the moment they joined (`game_students.joined_at`). Closing the
// tab doesn't stop it, so a student gets one go, not one go per reload. The
// class leaderboard fills in over the days as students play.
//
// Only modes a student can play alone qualify: Don't Look Down is a solo climb
// and Classic a solo score race. The rest need a projector (Lava Floor) or
// classmates playing at the same moment (Crypto Rush, Pass It, Paint Fight,
// Humans vs Zombies), so they stay Host only.

export const ASSIGNABLE_MODES = ["dontlookdown", "classic"] as const;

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

/** When this student's own play time runs out. */
export const personalEndsAt = (student: { joined_at?: string | null } | null, settings: any) => {
  if (!student?.joined_at) return null;
  const mins = Number(settings?.minutes) || 5;
  return new Date(student.joined_at).getTime() + mins * 60_000;
};

/** The number a mode is won on, and how to say it. */
export const assignScore = (student: any, mode: string) =>
  mode === "dontlookdown" ? Math.round(student?.height_reached ?? 0) : (student?.crypto ?? 0);

export const assignScoreLabel = (mode: string, ar: boolean) =>
  mode === "dontlookdown" ? (ar ? "م" : "m") : (ar ? "نقطة" : "pts");

export const rankAssignment = <T,>(students: T[], mode: string) =>
  [...students].sort((a, b) => assignScore(b, mode) - assignScore(a, mode));
