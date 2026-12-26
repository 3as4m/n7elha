// Everything a student's phone does with the database goes through here.
//
// Students have no login. Joining a game gives the phone a secret key, kept in
// localStorage next to the student id, and every st_* function on the server
// takes that key and works only on that student and that game. Phones never
// touch the tables: they can't (see the 20261226* migrations).
//
// Three rules for a game component:
//   1. Questions arrive WITHOUT the right answer. Mark the tapped option as
//      picked at once, call sendAnswer(), and show right/wrong when it returns
//      (`correct`, `correct_index`). Never work out `correct` or points here.
//   2. Points come from the server. Use `result.me` as the new row.
//   3. Live updates come from watchRoom(). The server only sends an empty
//      "something changed" ping; watchRoom re-reads and hands over the data.

import { supabase } from "@/integrations/supabase/client";

const idKey = (sessionId: string) => `hash_student_${sessionId}`;
const secretKey = (sessionId: string) => `hash_key_${sessionId}`;

/** A question as a phone knows it. `correct_index` is only filled in after answering. */
export type PhoneQuestion = {
  id: string; text: string; options: string[]; position: number;
  image_url?: string; difficulty?: string; nafs_level?: string | null;
  correct_index?: number;
};

export type AnswerResult = {
  correct: boolean; correct_index: number;
  /** What this answer earned (Classic, Pass It, Humans vs Zombies, Don't Look Down). */
  points: number;
  /** The student's row after the answer. */
  me: any;
  /** Crypto Rush: the three cards to pick from after a right answer. */
  deck?: any[] | null;
};

/** Calls a server function. Throws on a network or server error. */
const call = async <T = any>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await (supabase.rpc as any)(fn, args);
  if (error) throw error;
  return data as T;
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const newId = () => crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c =>
    (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));

// ── who this phone is ───────────────────────────────────────────────────────

export const savedStudentId = (sessionId: string) => localStorage.getItem(idKey(sessionId));

export const forgetStudent = (sessionId: string) => {
  localStorage.removeItem(idKey(sessionId));
  localStorage.removeItem(secretKey(sessionId));
};

const claims = new Map<string, Promise<string | null>>();
/** This phone's key. A phone that joined before keys existed is given one, once. */
const keyFor = async (sessionId: string): Promise<string | null> => {
  const key = localStorage.getItem(secretKey(sessionId));
  if (key) return key;
  const id = savedStudentId(sessionId);
  if (!id) return null;
  if (!claims.has(sessionId)) {
    claims.set(sessionId, call<string | null>("st_claim", { p_session: sessionId, p_student: id })
      .then(k => { if (k) localStorage.setItem(secretKey(sessionId), k); return k; })
      .finally(() => claims.delete(sessionId)));
  }
  return claims.get(sessionId)!;
};

/** Calls an st_* function as this phone's student. Throws on a network error. */
export const asStudent = async <T = any>(sessionId: string, fn: string, args: Record<string, unknown> = {}): Promise<T | null> => {
  const key = await keyFor(sessionId);
  return key ? call<T>(fn, { p_key: key, ...args }) : null;
};

/** For writes the game must never wait on: sent in the background, tried again if the network drops. */
export const tellServer = async (sessionId: string, fn: string, args: Record<string, unknown> = {}) => {
  for (const wait of [800, 2500, 6000, 0]) {
    try { await asStudent(sessionId, fn, args); return; } catch { if (wait) await sleep(wait); }
  }
};

// ── joining ─────────────────────────────────────────────────────────────────

export const findSession = (code: string) => call<any | null>("st_find", { p_code: code });
export const loadSession = (sessionId: string) => call<any | null>("st_session", { p_session: sessionId });

export type JoinError = "name" | "closed" | "taken" | "active" | "full";
export const joinGame = async (sessionId: string, p: { name: string; password?: string; color?: number | null; face?: number | null }):
  Promise<{ student?: any; back?: boolean; error?: JoinError }> => {
  const r = await call<any>("st_join", {
    p_session: sessionId, p_name: p.name, p_password: p.password || null, p_color: p.color ?? null, p_face: p.face ?? null,
  });
  if (!r.error) {
    localStorage.setItem(idKey(sessionId), r.student.id);
    localStorage.setItem(secretKey(sessionId), r.key);
  }
  return r;
};

// ── reading ─────────────────────────────────────────────────────────────────

/** This student's row and the class. Null when they're no longer in the game. */
export const loadRoster = (sessionId: string) => asStudent<{ me: any; students: any[] }>(sessionId, "st_load");

export const loadQuestions = async (sessionId: string): Promise<PhoneQuestion[]> => {
  const qs = await asStudent<any[]>(sessionId, "st_questions");
  return (qs ?? []).map(q => ({ ...q, options: Array.isArray(q.options) ? q.options : [] }));
};

/** What this student has answered; `questions` holds the ones they got wrong, with the right answer. */
export const loadReview = async (sessionId: string) =>
  (await asStudent<{
    rows: { question_id: string; answer_index: number; is_correct: boolean }[];
    questions: (PhoneQuestion & { correct_index: number })[];
  }>(sessionId, "st_review")) ?? { rows: [], questions: [] };

// ── answering ───────────────────────────────────────────────────────────────

/** One id per question SHOWN. Make it when the question goes up, not when it's tapped. */
export const newAttempt = newId;

/**
 * Sends the pick (-1 when the time ran out) and returns what was right. Safe on
 * bad Wi-Fi: it retries with the same attempt id, which the server counts once.
 * Null means it never got through, or the game is over: put the question back
 * so it can be tapped again.
 */
export const sendAnswer = async (sessionId: string, questionId: string, pick: number, attempt: string, ms = 0): Promise<AnswerResult | null> => {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await Promise.race([
        asStudent<any>(sessionId, "st_answer", { p_question: questionId, p_pick: pick, p_id: attempt, p_ms: Math.max(0, Math.round(ms)) }),
        sleep(5000).then(() => { throw new Error("timeout"); }),
      ]);
      if (!r) return null;
      if (!r.error) return r as AnswerResult;
      if (r.error !== "fast") return null;
    } catch { /* try again */ }
    await sleep(350 + i * 400);
  }
  return null;
};

// ── live updates ────────────────────────────────────────────────────────────

type Roster = { me: any; students: any[] } | null;
type Watcher = {
  session?: (session: any) => void;
  /** Null: this student is no longer in the game. */
  roster?: (roster: Roster) => void;
  towers?: () => void;
  /** Crypto Rush: somebody was hacked. */
  hack?: (targetId: string) => void;
};

type Room = { watchers: Set<Watcher>; session?: any; roster?: Roster; close: () => void; refresh: () => void };
const rooms = new Map<string, Room>();

const POLL_MS = 12_000;      // catches anything a dropped ping missed, and tells the server we're still here
const MIN_GAP_MS = 700;      // a class answering at once is one re-read, not thirty

const openRoom = (sessionId: string): Room => {
  const watchers = new Set<Watcher>();
  const room: Room = { watchers, close: () => {}, refresh: () => {} };

  /** Runs `read` now, or once more shortly if one just ran: never two at a time. */
  const paced = (read: () => Promise<void>) => {
    let last = 0, busy = false, again = false, timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      timer = undefined;
      if (busy) { again = true; return; }
      busy = true; last = Date.now();
      try { await read(); } catch { /* the poll tries again */ }
      busy = false;
      if (again) { again = false; go(); }
    };
    const go = () => { if (!timer) timer = setTimeout(run, Math.max(0, last + MIN_GAP_MS - Date.now())); };
    return { go, stop: () => clearTimeout(timer) };
  };

  const session = paced(async () => {
    const s = await loadSession(sessionId);
    if (!s) return;
    room.session = s;
    watchers.forEach(w => w.session?.(s));
  });
  const roster = paced(async () => {
    if (!savedStudentId(sessionId)) return;
    const r = await loadRoster(sessionId);
    room.roster = r;
    watchers.forEach(w => w.roster?.(r));
  });
  const all = () => { session.go(); roster.go(); };

  const ch = supabase.channel(`room-${sessionId}`)
    .on("broadcast", { event: "session" }, () => session.go())
    .on("broadcast", { event: "students" }, () => roster.go())
    .on("broadcast", { event: "towers" }, () => watchers.forEach(w => w.towers?.()))
    .on("broadcast", { event: "hack" }, ({ payload }: any) => { roster.go(); watchers.forEach(w => w.hack?.(payload?.target_id)); })
    .subscribe();
  const poll = setInterval(() => { if (document.visibilityState === "visible") { all(); watchers.forEach(w => w.towers?.()); } }, POLL_MS);
  // A phone that slept or lost Wi-Fi missed pings: catch up when it's back.
  const wake = () => { if (document.visibilityState === "visible") all(); };
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("online", wake);

  room.refresh = all;
  room.close = () => {
    clearInterval(poll); session.stop(); roster.stop();
    document.removeEventListener("visibilitychange", wake);
    window.removeEventListener("online", wake);
    supabase.removeChannel(ch);
  };
  all();
  return room;
};

/**
 * Follow a game: `session` and `roster` fire with what's known now and again on
 * every change. Any number of components can watch the same game; they share one
 * connection. Returns the unsubscribe function, so it can be an effect's return.
 */
export const watchRoom = (sessionId: string, w: Watcher) => {
  let room = rooms.get(sessionId);
  if (!room) { room = openRoom(sessionId); rooms.set(sessionId, room); }
  const r = room;
  r.watchers.add(w);
  if (r.session) w.session?.(r.session);
  if (r.roster !== undefined) w.roster?.(r.roster);
  return () => {
    r.watchers.delete(w);
    // a moment's grace, so swapping one screen for another keeps the connection
    setTimeout(() => {
      if (r.watchers.size || rooms.get(sessionId) !== r) return;
      rooms.delete(sessionId);
      r.close();
    }, 500);
  };
};
