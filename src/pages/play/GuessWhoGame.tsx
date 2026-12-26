// ── Who Is It? (مين هو؟) ─────────────────────────────────────────────────────
// The table: a rival across from you behind their own board, your board in front
// of you, your secret card at your elbow. Rules in src/lib/guessWho.ts.
//
// A turn: a quiz question slides up. Right: you draw one of three cards. Most are
// a question about their person (or a chance to name them), and everyone it rules
// out falls; the rest do something to one of the boards. Wrong: the right answer is
// shown, the question comes back later, and the turn is lost. Then the rival
// takes theirs. When the questions run out mid-round you get
// two free questions, then one last guess.
//
// The game reaches the server only through `io`, so /join/who-preview can play it
// with a made-up quiz. Where the student is (the round, the questions still to
// come) lives in localStorage: homework gets closed and picked up again.

import { type CSSProperties, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Star, Volume2, VolumeX } from "lucide-react";
import QuestionImage from "@/components/game/QuestionImage";
import { asStudent, loadQuestions, loadReview, loadRoster, loadSession, newAttempt, sendAnswer, type PhoneQuestion } from "@/lib/studentApi";
import {
  afterMiss, askId, COLORS, dealRound, disguise, drawCard, fits, FREE, getUp, glimpse, missedCards, PROPS, rivalAsk, ruledOut, shortenRound, shuffle, standing, takeCard, useful, winPoints,
  type Ask, type Card, type Hat, type Person, type Round,
} from "@/lib/guessWho";
import { CIRCLE_COLORS } from "@/lib/avatarIdentity";
import { CAST_FACES, INK, WhoBuddy, WhoDefs, WhoFigure, type Face } from "@/components/game/WhoBuddy";
import { CARD_INFO, WhoCard } from "@/components/game/WhoCards";
import { GainChip } from "@/components/game/GameFeedback";
import { BUDDY_SHAPES, type BuddyShape } from "@/components/site/buddyShapes";
import { isMuted, playClack, playCorrect, playCrystal, playGameOver, playSelect, playWrong, primeAudio, setMuted } from "@/lib/sound";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import "@/components/game/guessWho.css";

const CREAM = "#FFF8E6", CORAL = "#E8794A", LIME = "#A9CB1E", TEAL = "#0E7C7B", SLATE = "#2B3F45", SUN = "#F5C64E";
const HAND = "var(--who-hand)";
// The brand's hand lettering is Arabic only; its Latin is a thin serif, so English gets the heavy sans.
const HAND_AR = "'ArslanWessam', 'Almarai', sans-serif", HAND_EN = "'Outfit', system-ui, sans-serif";
const NB = "border-[2.5px] border-[#14282D]";
const PRESS = "shadow-[4px_4px_0_0_#14282D] active:translate-x-[3px] active:translate-y-[3px] active:shadow-[1px_1px_0_0_#14282D] transition-transform";

const ANSWERS: { bg: string; fg: string; shape: BuddyShape }[] = [
  { bg: TEAL, fg: "#FFFFFF", shape: "splash" },
  { bg: CORAL, fg: INK, shape: "heart" },
  { bg: LIME, fg: INK, shape: "pinwheel" },
  { bg: SLATE, fg: "#FFFFFF", shape: "bows" },
];

// ── words ───────────────────────────────────────────────────────────────────
// The hidden person may be anyone, so questions are about "شخصيتك": no gender to get wrong.

const HATS: Record<Hat, { ar: string; en: string }> = {
  shemagh: { ar: "شماغ", en: "a shemagh" }, cap: { ar: "كاب", en: "a cap" },
  beanie: { ar: "طاقية صوف", en: "a beanie" }, flower: { ar: "وردة", en: "a flower" },
};
const COLOR_NAMES = {
  ar: ["أخضر", "أزرق", "وردي", "أصفر", "نعناعي", "بنفسجي", "برتقالي"],
  en: ["green", "blue", "pink", "yellow", "mint", "purple", "orange"],
};
const askText = (a: Ask, ar: boolean) => {
  if (a.k === "color") return ar ? `لونها ${COLOR_NAMES.ar[a.v]}؟` : `Are they ${COLOR_NAMES.en[a.v]}?`;
  if (a.k === "hat") return ar ? `عليها ${HATS[a.v].ar}؟` : `Wearing ${HATS[a.v].en}?`;
  if (a.k === "glasses") return ar ? "عليها نظارة؟" : "Wearing glasses?";
  if (a.k === "sun") return ar ? "نظارتها شمسية؟" : "Wearing sunglasses?";
  if (a.k === "mustache") return ar ? "عندها شنب؟" : "Got a mustache?";
  return ar ? "عليها فيونكة؟" : "Wearing a bow?";
};

// ── the server ──────────────────────────────────────────────────────────────

type Checked = { correct: boolean; correct_index: number; me?: any };
export type WhoIO = {
  load: () => Promise<{ ar: boolean; me: any; mates: any[]; questions: PhoneQuestion[]; answered: string[] }>;
  answer: (questionId: string, pick: number, attempt: string) => Promise<Checked | null>;
  /** A round won, with `left` people still standing on the rival's board. Returns the new row. */
  win: (round: number, left: number) => Promise<any>;
  /** Preview only: decides the next draw. */
  nextCard?: () => Card | undefined;
};
const serverIO = (sessionId: string): WhoIO => ({
  load: async () => {
    const [s, r, questions, review] = await Promise.all([loadSession(sessionId), loadRoster(sessionId), loadQuestions(sessionId), loadReview(sessionId)]);
    if (!s || !r) throw new Error("not in the game");
    return { ar: s.settings?.lang !== "en", me: r.me, mates: r.students.filter((x: any) => x.id !== r.me.id), questions, answered: review.rows.map(x => x.question_id) };
  },
  answer: (q, pick, attempt) => sendAnswer(sessionId, q, pick, attempt),
  win: async (round, left) => (await asStudent<any>(sessionId, "st_who_win", { p_round: round, p_left: left }))?.me,
});

/** What survives a reload. `card`: a right answer not yet spent ("draw": the card isn't picked yet). `dry`: draws since the last free question, mine and theirs. */
type Save = { queue: string[]; tries: Record<string, number>; faced: string[]; round: Round | null; card: Card | "draw" | null; dry: [number, number]; /** Free questions left for the end. */ free: number; begun: boolean };
type Phase = "load" | "choose" | "intro" | "question" | "draw" | "ask" | "said" | "rival" | "last" | "end";
type Pick = { ask: Ask } | { person: number } | null;

// ── the drawing ─────────────────────────────────────────────────────────────
// One svg, 390 x 545, with the table and wall drawn far past its edges so any
// screen shape is filled.

const ROWS = [{ y: 192, w: 292, h: 74 }, { y: 268, w: 314, h: 79 }, { y: 349, w: 338, h: 84 }, { y: 435, w: 364, h: 90 }];
const place = (i: number) => {
  const r = ROWS[Math.floor(i / 5)], cw = r.w / 5;
  return { x: 195 - r.w / 2 + (i % 5) * cw + 2.5, y: r.y, w: cw - 5, h: r.h };
};
const ink = (w: number) => ({ stroke: INK, strokeWidth: w, strokeLinejoin: "round" as const, strokeLinecap: "round" as const });

const Tile = memo(({ i, p, up, state, delay, onTap }: {
  i: number; p: Person; up: boolean; state: "" | "lift" | "dim" | "deal"; delay: number; onTap: (i: number) => void;
}) => {
  const { x, y, w, h } = place(i);
  const cls = up ? state : "fall";
  const at = { animationDelay: `${delay}ms` };
  return (
    <g transform={`translate(${x} ${y})`} className={cn("who-tile", cls)} onClick={up ? () => onTap(i) : undefined} style={up ? { cursor: "pointer" } : undefined}
      role={up ? "button" : undefined} aria-label={up ? p.name : undefined}>
      <path d={`M2 ${h - 4}H${w + 1}V${h + 4}H2Z`} fill="#8F3D1D" />
      <g className="who-flap" style={{ ...at, animationDelay: `${delay + 290}ms`, opacity: up ? 0 : undefined }}>
        <path d={`M4 ${h - 17}H${w - 4}L${w} ${h}H0Z`} fill="#C9602F" {...ink(2.4)} />
      </g>
      <g className="who-card" style={{ ...at, pointerEvents: up ? undefined : "none" }}>
        <rect width={w} height={h} rx="7" fill={state === "lift" ? "#fff" : CREAM} {...ink(state === "lift" ? 3.2 : 2.5)} />
        <g transform={`translate(${w / 2} ${h * 0.44 + 2}) scale(${w * 0.36})`}>
          <WhoFigure shape={p.shape} look={p.look} face={CAST_FACES[p.mood]} />
        </g>
        <text x={w / 2} y={h - 6} textAnchor="middle" fontSize={p.name.length > 9 ? 9.5 : p.name.length > 7 ? 10.5 : /\s/.test(p.name) ? 11.5 : 13.5} fontWeight="800" fill={INK}>{p.name}</text>
      </g>
    </g>
  );
});
Tile.displayName = "Tile";

const Frame = ({ x, y, s, r, color, shape }: { x: number; y: number; s: number; r: number; color: string; shape: BuddyShape }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`}>
    <rect x={-s} y={-s * 1.15} width={s * 2} height={s * 2.3} rx="3" fill="#7A4A26" {...ink(2.5)} />
    <rect x={-s * 0.76} y={-s * 0.9} width={s * 1.52} height={s * 1.8} fill="#E8D6AE" {...ink(1.6)} />
    <path d={BUDDY_SHAPES[shape].d} transform={`scale(${s * 0.55})`} fill={color} />
  </g>
);

const Room = memo(() => (
  <g>
    <rect x="-1500" y="-900" width="3400" height="1060" fill="#1C3036" />
    {Array.from({ length: 34 }, (_, i) => <path key={i} d={`M${-1500 + i * 100} -900V160`} stroke="#22393F" strokeWidth="26" />)}
    <Frame x={42} y={62} s={23} r={-4} color={CORAL} shape="tulips" />
    <Frame x={352} y={50} s={19} r={5} color={LIME} shape="maple" />
    <Frame x={-70} y={40} s={28} r={3} color={SUN} shape="heart" />
    <Frame x={462} y={58} s={26} r={-3} color="#7FB3C4" shape="pinwheel" />
    <path d="M-1500 132H-200Q195 104 590 132H1900V2400H-1500Z" fill={TEAL} {...ink(5)} />
    <ellipse cx="195" cy="380" rx="340" ry="236" fill="#1B9490" opacity=".55" />
    {([["bush", -40, 300, 50, 0], ["splash", 440, 260, 42, 31], ["maple", -90, 480, 46, 62], ["cross", 470, 450, 58, 93], ["pinwheel", 190, 690, 44, 124], ["coral", 20, 640, 46, 155], ["heart", 372, 640, 44, 186], ["stack", 620, 340, 60, 20], ["tulips", -240, 360, 60, 40], ["bows", 760, 520, 60, 70], ["hill", -400, 520, 60, 0]] as [BuddyShape, number, number, number, number][])
      .map(([s, x, y, k, a]) => <path key={s} d={BUDDY_SHAPES[s].d} transform={`translate(${x} ${y}) scale(${k}) rotate(${a})`} fill="#0B6A69" opacity=".7" />)}
  </g>
));
Room.displayName = "Room";

const RivalBoard = memo(({ up, order, risen }: { up: boolean[]; order: Map<number, number>; risen: Map<number, number> }) => (
  <g>
    <path d="M84 128H306L318 176H72Z" fill={INK} transform="translate(4 6)" />
    <path d="M84 128H306L318 176H72Z" fill={LIME} {...ink(3.5)} />
    {up.map((u, k) => {
      const r = Math.floor(k / 10), i = k % 10;
      const x = 87 - r * 4 + i * (21.8 + r * 0.8), y = r ? 147 : 123;
      const at = { animationDelay: `${u ? (risen.get(k) ?? 0) * 130 : (order.get(k) ?? 0) * 80}ms` };
      return (
        <g key={k} transform={`translate(${x} ${y})`} className={cn("who-tile", !u ? "fall" : risen.has(k) && "deal")}>
          <g className="who-flap" style={{ ...at, opacity: u ? 0 : undefined }}><rect x="1" y="19" width="18" height="5" rx="1.5" fill="#7E9914" {...ink(1.6)} /></g>
          <g className="who-card" style={at}>
            <rect y="-2" width="20" height="25" rx="3" fill="#C4E23E" {...ink(2)} />
            <path d={BUDDY_SHAPES.splash.d} transform="translate(10 10.5) scale(6)" fill="#8FAE18" />
          </g>
        </g>
      );
    })}
  </g>
));
RivalBoard.displayName = "RivalBoard";

// ── the game ────────────────────────────────────────────────────────────────

const NOBODY: Map<number, number> = new Map();
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const TROPHY_SHAPES: BuddyShape[] = ["heart", "splash", "pinwheel", "cross", "bows", "coral", "tulips", "maple"];

export const GuessWhoGame = ({ sessionId, studentId, onDone, io: givenIO }: {
  sessionId: string; studentId: string; onDone: () => void; io?: WhoIO;
}) => {
  const io = useMemo(() => givenIO ?? serverIO(sessionId), [givenIO, sessionId]);
  const saveKey = `who_${sessionId}_${studentId}`;

  const [ar, setAr] = useState(true);
  const [me, setMe] = useState<any>(null);
  const [phase, setPhase] = useState<Phase>("load");
  const [, redraw] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [choice, setChoice] = useState<Pick>(null);
  const [said, setSaid] = useState<{ who: "rival" | "me"; text: string } | null>(null);
  const [face, setFace] = useState<Face | null>(null);       // a passing reaction; otherwise it follows the score
  const [move, setMove] = useState<"" | "think" | "slump">("");
  const [fallen, setFallen] = useState<Map<number, number>>(new Map());      // who just fell on my board, in order
  const [hisFallen, setHisFallen] = useState<Map<number, number>>(new Map());
  const [risen, setRisen] = useState(NOBODY);                // who is getting back up right now, on my board and theirs
  const [hisRisen, setHisRisen] = useState(NOBODY);
  const [drawn, setDrawn] = useState<{ at: number; cards: Card[] } | null>(null);
  const [dealing, setDealing] = useState(false);             // a new board is standing up
  const [won, setWon] = useState(0);                         // points for the round just won
  const [mute, setMute] = useState(isMuted);
  const [loadTry, setLoadTry] = useState(0);

  const g = useRef<Save>({ queue: [], tries: {}, faced: [], round: null, card: null, dry: [0, 0], free: FREE, begun: false });
  const data = useRef<{ mates: any[]; questions: Map<string, PhoneQuestion> }>({ mates: [], questions: new Map() });
  const attempt = useRef("");
  const alive = useRef(true);
  const busy = useRef(false);

  const keep = useCallback(() => {
    try { localStorage.setItem(saveKey, JSON.stringify(g.current)); } catch { /* private mode: play on */ }
    redraw(n => n + 1);
  }, [saveKey]);
  /** Waits; throws once the game has left the screen, which ends the turn in progress. */
  const pause = useCallback(async (ms: number) => { await sleep(ms); if (!alive.current) throw new Error("left"); }, []);
  /** Runs one step of the game at a time. */
  const run = useCallback((step: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    step().catch(e => { if (e?.message !== "left") console.error(e); }).finally(() => { busy.current = false; });
  }, []);

  // ── opening ───────────────────────────────────────────────────────────────

  const deal = useCallback(() => {
    const s = g.current;
    const no = (s.round?.no ?? 0) + 1;
    const r = dealRound({ seed: `${sessionId}|${studentId}`, no, mates: data.current.mates, faced: s.faced, ar: arRef.current });
    s.round = r;
    s.faced = [...s.faced, data.current.mates.find(m => r.rival.mate && m.name.trim().split(/\s+/)[0] === r.rival.name)?.name ?? r.rival.name];
    s.begun = false; s.card = null; s.dry = [0, 0]; s.free = FREE;
    setFallen(new Map()); setHisFallen(new Map()); setRisen(NOBODY); setHisRisen(NOBODY); setSaid(null); setFace(null); setMove(""); setChoice(null);
    keep();
    setDealing(true);
    setTimeout(() => alive.current && setDealing(false), 1250);
    setPhase("choose");
  }, [keep, sessionId, studentId]);
  const arRef = useRef(true);

  useEffect(() => {
    alive.current = true;
    const touch = () => primeAudio();
    window.addEventListener("pointerdown", touch, { once: true });
    let gone = false;
    (async () => {
      const d = await io.load();
      if (gone) return;
      arRef.current = d.ar; setAr(d.ar); setMe(d.me);
      data.current = { mates: d.mates, questions: new Map(d.questions.map(q => [q.id, q])) };
      let old: Save | null = null;
      try { old = JSON.parse(localStorage.getItem(saveKey) ?? "null"); } catch { /* start over */ }
      const left = d.questions.map(q => q.id).filter(id => !d.answered.includes(id));
      if (old) {
        const queue = old.queue.filter(id => data.current.questions.has(id));
        // answered on the server but the phone never heard back, or added to the quiz since
        g.current = { ...old, queue: [...queue, ...left.filter(id => !queue.includes(id))] };
      } else g.current = { ...g.current, queue: shuffle(left, Math.random) };
      const s = g.current;
      if (s.round && !s.round.over) { redraw(n => n + 1); setPhase(s.begun ? "intro" : "choose"); }
      else if (s.queue.length) deal();
      else onDone();
    })().catch(() => { if (!gone) setTimeout(() => setLoadTry(n => n + 1), 2000); });
    return () => { gone = true; alive.current = false; window.removeEventListener("pointerdown", touch); };
  }, [io, loadTry]); // eslint-disable-line react-hooks/exhaustive-deps

  const round = g.current.round;

  // ── turns ─────────────────────────────────────────────────────────────────

  const myTurn = () => {
    setSaid(null); setMove(""); setFace(null); setChoice(null); setPicked(null); setChecked(null); setLeaving(false);
    setDrawn(null);
    const { card } = g.current;
    if (card === "draw") { setPhase("draw"); return; }
    if (card) { setPhase("ask"); return; }
    if (!g.current.queue.length) {
      if (!g.current.free) { setPhase("last"); return; }
      g.current.free--; g.current.card = "ask";
      keep();
      setPhase("ask");
      return;
    }
    attempt.current = newAttempt();
    setPhase("question");
  };

  /** I'll be this one. In a short homework some people sit the round out: they fall now. */
  const choose = (i: number) => run(async () => {
    const s = g.current;
    playCrystal();
    setChoice(null);
    const r = takeCard(s.round!, i), played = shortenRound(r, s.queue.length);
    s.begun = true;
    s.round = { ...r, hisUp: played.hisUp };
    setPhase("said");
    keep();
    await pause(500);
    await topple(true, r.up.map((u, k) => (u && !played.up[k] ? k : -1)).filter(k => k >= 0));
    await pause(300);
    myTurn();
  });

  const resume = () => { playSelect(); myTurn(); };

  const answer = (i: number) => run(async () => {
    const s = g.current, id = s.queue[0];
    if (picked !== null || !id) return;
    playSelect();
    setPicked(i);
    const r = await io.answer(id, i, attempt.current);
    await pause(0);
    if (!r) {
      toast.error(ar ? "ما وصلت إجابتك، جرّب مرة ثانية" : "Your answer didn't go through, try again");
      setPicked(null);
      return;
    }
    setChecked(r);
    if (r.me) setMe(r.me);
    if (r.correct) {
      playCorrect();
      setFace("worry");
      s.queue = s.queue.slice(1); s.card = "draw";
      await pause(850);
      setLeaving(true);
      await pause(260);
      keep();
      myTurn();
    } else {
      playWrong();
      setFace("smug");
      const tries = (s.tries[id] ?? 0) + 1;
      await pause(2300);
      setLeaving(true);
      await pause(260);
      s.tries[id] = tries; s.queue = afterMiss(s.queue, tries);
      keep();
      await rivalTurn();
    }
  });

  /** Knocks people over in a wave, one clack each. */
  const topple = async (mine: boolean, out: number[]) => {
    const r = g.current.round!;
    const order = new Map(out.map((i, n) => [i, n]));
    if (mine) setFallen(order); else setHisFallen(order);
    const next = (mine ? r.up : r.hisUp).map((u, i) => u && !order.has(i));
    g.current.round = mine ? { ...r, up: next } : { ...r, hisUp: next };
    keep();
    out.forEach((_, n) => setTimeout(() => alive.current && playClack(n), 280 + n * 80));
    await pause(420 + out.length * 80);
  };

  /** Stands people back up, one after the other. The boards are already updated. */
  const raise = async (mine: boolean, who: number[]) => {
    const order = new Map(who.map((i, n) => [i, n]));
    (mine ? setRisen : setHisRisen)(order);
    keep();
    who.forEach((_, n) => setTimeout(() => alive.current && playClack(4 - n), n * 130));
    await pause(560 + who.length * 130);
    (mine ? setRisen : setHisRisen)(NOBODY);
  };

  const draw = (at: number) => run(async () => {
    const s = g.current, r = s.round!;
    if (drawn || s.card !== "draw") return;
    const card = io.nextCard?.() ?? drawCard(r, "me", s.dry[0]);
    const cards = missedCards(card);
    cards.splice(at, 0, card);
    s.dry[0] = card === "ask" ? 0 : s.dry[0] + 1;
    s.card = card === "ask" || card === "color" ? card : null;
    playSelect();
    setDrawn({ at, cards });
    setTimeout(() => alive.current && playCrystal(), 260);

    // time to read it; then it happens
    let rise: number[] = [], out: number[] = [];
    if (card === "drop") out = glimpse(r.up, r.his);
    if (card === "rise") rise = getUp(r.hisUp, r.his);
    await pause(card === "ask" ? 1300 : 2100);
    if (s.card) return myTurn();

    setPhase("said"); setDrawn(null); setMove("");
    if (card === "drop") {
      setFace("oh");
      await topple(true, out);
      await pause(300);
    } else if (card === "hush") {
      setFace("flat"); setMove("slump");
      setSaid({ who: "rival", text: "..." });
      keep();
      await pause(1500);
      return myTurn();
    } else {
      if (card === "disguise") { const d = disguise(r); s.round = d.round; rise = d.rise; }
      else s.round = { ...r, hisUp: r.hisUp.map((u, i) => u || rise.includes(i)) };
      setFace("worry"); setMove("slump");
      await raise(false, rise);
      await pause(500);
    }
    await rivalTurn();
  });

  const confirm = () => {
    if (!choice) return;
    if ("person" in choice) name(choice.person); else ask(choice.ask);
  };

  const ask = (a: Ask) => run(async () => {
    const r = g.current.round!;
    const yes = fits(r.cast[r.his], a);
    g.current.card = null;
    playSelect();
    setPhase("said"); setChoice(null);
    setSaid({ who: "me", text: askText(a, ar) });
    setFace("flat"); setMove("think");
    await pause(1000);
    const out = ruledOut(r.cast, r.up, a, yes);
    setSaid({ who: "rival", text: yes ? (ar ? "إيه!" : "Yes!") : (ar ? "لا!" : "Nope!") });
    setMove(""); setFace(out.length > 5 ? "oh" : "grin");
    await pause(500);
    await topple(true, out);
    if (standing(g.current.round!.up) === 1) { await pause(500); return finish(true); }
    await pause(350);
    await rivalTurn();
  });

  /** Naming somebody outright: right wins on the spot, wrong costs the turn (or the round, on the last guess). */
  const name = (i: number) => run(async () => {
    const r = g.current.round!, last = phase === "last";
    g.current.card = null;
    playSelect();
    setPhase("said"); setChoice(null);
    setSaid({ who: "me", text: ar ? `شخصيتك ${r.cast[i].name}!` : `It's ${r.cast[i].name}!` });
    setFace("oh"); setMove("think");
    await pause(1400);
    if (i === r.his) return finish(true);
    setSaid({ who: "rival", text: ar ? "لا لا لا!" : "No, no, no!" });
    setFace("grin"); setMove("");
    playWrong();
    await pause(600);
    await topple(true, [i]);
    if (last) { await pause(500); return finish(false); }
    if (standing(g.current.round!.up) === 1) { await pause(400); return finish(true); }
    await rivalTurn();
  });

  const rivalTurn = async () => {
    if (!g.current.queue.length) return myTurn(); // the quiz is over for both: only my free questions are left
    setPhase("rival"); setChecked(null); setPicked(null);
    setSaid(null); setFace(null); setMove("think");
    await pause(1100);
    const r = g.current.round!;
    const card = Math.random() < r.rival.skill ? drawCard(r, "him", g.current.dry[1]) : null;
    if (card) g.current.dry[1] = card === "ask" ? 0 : g.current.dry[1] + 1;
    if (card === "drop") {
      setMove(""); setFace("grin");
      setSaid({ who: "rival", text: ar ? "لمحت اثنين!" : "Spotted two!" });
      await pause(1000);
      await topple(false, glimpse(r.hisUp, r.mine));
      await pause(450);
      return myTurn();
    }
    if (card === "rise") {
      const back = getUp(r.up, r.mine);
      setMove(""); setFace("smug");
      setSaid({ who: "rival", text: ar ? "قوموا كلكم!" : "Up you get!" });
      await pause(1000);
      g.current.round = { ...r, up: r.up.map((u, i) => u || back.includes(i)) };
      await raise(true, back);
      await pause(500);
      return myTurn();
    }
    const a = card && rivalAsk(r.cast, r.hisUp, Math.random, card === "color");
    if (!a) {
      setSaid({ who: "rival", text: ar ? "أووه، ما عرفت الجواب" : "Argh, I got mine wrong" });
      setMove("slump"); setFace("worry");
      await pause(1500);
      return myTurn();
    }
    const yes = fits(r.cast[r.mine], a);
    setMove(""); setFace("smile");
    setSaid({ who: "rival", text: askText(a, ar) });
    await pause(1500);
    setSaid({ who: "me", text: yes ? (ar ? "إيه" : "Yes") : (ar ? "لا" : "No") });
    await pause(500);
    const out = ruledOut(r.cast, r.hisUp, a, yes);
    if (out.length > 4) { setFace("grin"); setMove(""); }
    await topple(false, out);
    if (standing(g.current.round!.hisUp) === 1) { await pause(500); return finish(false); }
    await pause(450);
    myTurn();
  };

  const finish = async (victory: boolean) => {
    const r = g.current.round!;
    g.current.round = { ...r, over: victory ? "won" : "lost" };
    const left = standing(r.hisUp);
    keep();
    setSaid(null); setMove(victory ? "slump" : ""); setFace(victory ? "worry" : "grin");
    setWon(victory ? winPoints(left) : 0);
    setPhase("end");
    if (victory) {
      playCrystal();
      for (const wait of [0, 1200, 4000]) {
        await sleep(wait);
        try { const row = await io.win(r.no, left); if (row && alive.current) setMe(row); return; } catch { /* again */ }
      }
    } else playGameOver();
  };

  // ── drawing it ────────────────────────────────────────────────────────────

  const canPick = phase === "ask" || phase === "last" || phase === "choose";
  const tap = useCallback((i: number) => { playSelect(); setChoice(c => (c && "person" in c && c.person === i ? null : { person: i })); }, []);
  const noTap = useCallback(() => {}, []);

  if (!round || phase === "load") return (
    <div className="fixed inset-0 grid place-items-center" style={{ background: TEAL }}>
      <svg viewBox="-1.1 -1.1 2.2 2.2" className="w-16 animate-pulse"><path d={BUDDY_SHAPES.splash.d} fill={LIME} stroke={INK} strokeWidth=".08" /></svg>
    </div>
  );

  const q = phase === "question" || (phase === "rival" && leaving) ? data.current.questions.get(g.current.queue[0]) : undefined;
  const left = standing(round.up), hisLeft = standing(round.hisUp);
  const mine = round.cast[round.mine], his = round.cast[round.his];
  const mood: Face = face ?? (left <= 4 && left <= hisLeft ? "worry" : hisLeft <= 5 && hisLeft < left ? "smug" : "smile");
  const chosen = choice && "ask" in choice ? choice.ask : null;
  const matching = chosen ? round.cast.filter((p, i) => round.up[i] && fits(p, chosen)).length : 0;

  return (
    <div className="who-game fixed inset-0 isolate flex select-none flex-col overflow-hidden" lang={ar ? "ar" : "en"}
      style={{ background: TEAL, color: INK, touchAction: "manipulation", "--who-hand": ar ? HAND_AR : HAND_EN } as CSSProperties} dir="ltr">
      <WhoDefs />

      {/* the table */}
      <div className="relative min-h-0 flex-1">
        <svg viewBox="0 0 390 545" preserveAspectRatio="xMidYMax meet" className="absolute inset-0 h-full w-full" style={{ overflow: "visible", fontFamily: "'Almarai', sans-serif" }}>
          <Room />
          <g transform="translate(195 88) scale(62)"><g className={cn("who-rival", move)}>
            <WhoFigure shape={round.rival.shape} look={round.rival.look} face={mood} gaze={phase === "rival" ? 0.2 : 0} blink />
          </g></g>
          <RivalBoard up={round.hisUp} order={hisFallen} risen={hisRisen} />

          <path d="M43 212H347L386 532H4Z" fill={INK} transform="translate(5 9)" />
          <path d="M43 212H347L386 532H4Z" fill={CORAL} {...ink(3.5)} />
          <path d="M4 532H386V545H4Z" fill="#B9522A" {...ink(3.5)} />
          {round.cast.map((p, i) => (
            <Tile key={`${round.no}-${i}`} i={i} p={p} up={phase === "choose" || round.up[i]} onTap={canPick ? tap : noTap}
              delay={phase === "choose" || round.up[i] ? (dealing ? i * 35 : (risen.get(i) ?? 0) * 130) : (fallen.get(i) ?? -20) * 80}
              state={dealing || risen.has(i) ? "deal" : !choice ? "" : ("person" in choice ? choice.person === i : fits(p, choice.ask)) ? "lift" : "dim"} />
          ))}
          <g transform="translate(195 181)">
            <rect x={-round.rival.name.length * 4.6 - 14} y="-9" width={round.rival.name.length * 9.2 + 28} height="22" rx="11" fill={INK} />
            <text y="7" textAnchor="middle" fontSize="13.5" fontWeight="800" fill={CREAM}>{round.rival.name}</text>
          </g>
        </svg>

        {/* points and sound */}
        <div className="absolute inset-x-3 top-3 z-10 flex items-start justify-between">
          <GainChip value={me ? me.crypto ?? 0 : null} className={cn("flex items-center gap-1.5 overflow-hidden rounded-full px-3 py-1 text-[15px] font-black tabular-nums", NB, "shadow-[3px_3px_0_0_#14282D]")}
            style={{ background: CREAM }} popStyle={{ background: LIME }}>
            <Star className="h-4 w-4" style={{ fill: SUN, color: INK }} strokeWidth={2.2} />{(me?.crypto ?? 0).toLocaleString()}
          </GainChip>
          <button onClick={() => { setMuted(!mute); setMute(!mute); }} aria-label={ar ? "الصوت" : "Sound"}
            className={cn("grid h-9 w-9 place-items-center rounded-full", NB, "shadow-[3px_3px_0_0_#14282D]")} style={{ background: CREAM }}>
            {mute ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {said?.who === "rival" && (
          <div key={said.text} className="who-bubble absolute left-1/2 top-[3%] z-10 origin-bottom-left" style={{ marginLeft: "min(14vw, 58px)" }}>
            <Bubble text={said.text} />
          </div>
        )}
      </div>

      {/* your side of the table */}
      <div className="relative z-10 h-[214px] shrink-0 px-3 pb-3">
        <div className="mx-auto flex h-full w-full max-w-[420px] flex-col justify-end gap-2.5">
          {canPick && phase === "ask" && (
            <div className="space-y-2">
              {g.current.card !== "color" && <div className="grid grid-cols-8 gap-1.5">
                {PROPS.map(a => <Clue key={askId(a)} a={a} ar={ar} on={!!chosen && askId(chosen) === askId(a)} off={!useful(round.cast, round.up, a)}
                  onTap={() => { playSelect(); setChoice({ ask: a }); }} />)}
              </div>}
              <div className="grid grid-cols-7 gap-1.5 px-1">
                {COLORS.map(a => <Clue key={askId(a)} a={a} ar={ar} on={!!chosen && askId(chosen) === askId(a)} off={!useful(round.cast, round.up, a)}
                  onTap={() => { playSelect(); setChoice({ ask: a }); }} />)}
              </div>
            </div>
          )}
          <div className="flex items-end gap-3">
            <SecretCard p={phase !== "choose" ? mine : choice && "person" in choice ? round.cast[choice.person] : null} />
            <div className="flex min-h-[92px] flex-1 flex-col items-center justify-end gap-1.5 text-center">
              {said?.who === "me"
                ? <div key={said.text} className="who-bubble origin-bottom-left self-stretch"><Bubble text={said.text} mine /></div>
                : phase === "choose" ? <ChooseWho ar={ar} rival={round.rival.name} first={round.no === 1}
                  name={choice && "person" in choice ? round.cast[choice.person].name : null} onGo={() => choice && "person" in choice && choose(choice.person)} />
                : canPick ? <>
                  <p dir="auto" className="text-[13.5px] font-extrabold leading-snug" style={{ color: CREAM }}>
                    {chosen ? (ar ? `ينطبق على ${matching} من ${left}` : `True for ${matching} of ${left}`)
                      : choice ? (ar ? "لو غلط يروح دورك" : "Get it wrong and you lose your turn")
                      : phase === "last" ? (ar ? "آخر فرصة، اختر واحد من اللوحة" : "Last chance, pick someone on the board")
                      : !g.current.queue.length ? (ar ? (g.current.free ? "خلصت الأسئلة. لك سؤالين ببلاش" : "باقي لك سؤال واحد ببلاش") : (g.current.free ? "No quiz questions left. Two free ones" : "One free question left"))
                      : g.current.card === "color" ? (ar ? "وش لونها؟ وإذا عرفته اضغط عليه في اللوحة" : "Which color? If you know who, tap them on the board")
                      : (ar ? "وش تسأل؟ وإذا عرفته اضغط عليه في اللوحة" : "What will you ask? If you know who, tap them on the board")}
                  </p>
                  {choice && (
                    <button onClick={confirm} className={cn("who-pop w-full rounded-full px-4 pb-2.5 pt-2 text-[25px] leading-tight", NB, PRESS)}
                      style={{ background: chosen ? LIME : SUN, fontFamily: HAND }} dir="auto">
                      {chosen ? askText(chosen, ar) : (ar ? `شخصيتك ${round.cast[(choice as { person: number }).person].name}!` : `It's ${round.cast[(choice as { person: number }).person].name}!`)}
                    </button>
                  )}
                </> : (phase === "rival" || phase === "said") && (
                  <p dir="auto" className="pb-6 text-[26px] leading-tight" style={{ color: CREAM, fontFamily: HAND }}>
                    {phase === "rival" && (ar ? `دور ${round.rival.name}` : `${round.rival.name}'s turn`)}
                    {phase === "said" && (ar ? `باقي ${left}` : `${left} left`)}
                  </p>
                )}
            </div>
          </div>
        </div>
      </div>

      {/* the quiz question */}
      {phase === "question" && q && (
        <div className={cn("who-sheet absolute inset-x-0 bottom-0 z-20", leaving && "out")}>
          <div className="relative mx-auto max-w-[480px]">
            <svg viewBox="0 0 400 100" preserveAspectRatio="none" className="absolute inset-0 h-[calc(100%+20px)] w-full" aria-hidden>
              <path d="M0 5L210 0L400 4V100H0Z" fill={CREAM} stroke={INK} strokeWidth="3" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className={cn("relative overflow-y-auto px-4 pb-5 pt-6", q.image_url ? "max-h-[88dvh]" : "max-h-[74dvh]")}>
              <p dir="auto" className="text-center text-[22px] leading-none" style={{ fontFamily: HAND, color: checked && !checked.correct ? "#B9522A" : TEAL }}>
                {checked ? (checked.correct ? (ar ? "صح! اسحب بطاقة" : "Right! Draw a card") : (ar ? (g.current.tries[q.id] ?? 0) + 1 < 3 ? "مو هذي، بترجع لك بعدين" : "مو هذي" : "Not that one. It will be back"))
                  : (g.current.tries[q.id] ?? 0) > 0 ? (ar ? "رجعت لك! ركّز" : "This one's back!") : (ar ? "جاوب صح وتسحب بطاقة" : "Get it right to draw a card")}
              </p>
              {q.image_url && <QuestionImage src={q.image_url} ar={ar} className="mt-3" />}
              <p dir="auto" className={cn("mt-3 text-center font-extrabold leading-snug", q.text.length > 110 ? "text-[16px]" : "text-[20px]")}>{q.text}</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {q.options.map((o, i) => {
                  const a = ANSWERS[i % 4], isRight = checked?.correct_index === i, isPick = picked === i;
                  return (
                    <button key={i} disabled={picked !== null} onClick={() => answer(i)}
                      className={cn("relative flex items-center justify-center rounded-[22px] text-center font-extrabold leading-snug transition-all duration-200", q.image_url ? "min-h-[58px] py-2 pl-3 pr-11" : "min-h-[92px] px-3 pb-3 pt-9", o.length > 34 ? "text-[13.5px]" : "text-[17px]", NB,
                        picked === null ? PRESS : isRight ? "scale-[1.03] shadow-[5px_5px_0_0_#14282D]" : isPick ? "translate-x-[3px] translate-y-[3px]" : "shadow-[4px_4px_0_0_#14282D]")}
                      style={{ background: a.bg, color: a.fg, opacity: checked && !isRight ? (isPick ? 0.6 : 0.25) : 1 }}>
                      <svg viewBox="-1.05 -1.05 2.1 2.1" className={cn("absolute h-7 w-7", q.image_url ? "right-3 top-1/2 -translate-y-1/2" : "left-1/2 top-2 -translate-x-1/2")} aria-hidden style={{ overflow: "visible" }}>
                        {isRight ? <WhoFigure shape={a.shape} fill={CREAM} face="grin" look={{ color: 0, hat: null, glasses: null, mustache: false, bow: false }} />
                          : <path d={BUDDY_SHAPES[a.shape].d} fill={a.fg} opacity=".8" />}
                      </svg>
                      <span dir="auto">{o}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* three cards, one draw */}
      {phase === "draw" && (
        <div className="absolute inset-x-0 bottom-0 z-20 px-4 pb-7 pt-24" style={{ background: "linear-gradient(to top, #094647 64%, rgba(9,70,71,0))" }}>
          <p key={drawn ? "read" : "pick"} dir="auto" className="who-pop mb-7 text-center text-[32px] leading-tight" style={{ fontFamily: HAND, color: CREAM, animationDelay: drawn ? ".4s" : "0s" }}>
            {drawn ? (ar ? CARD_INFO[drawn.cards[drawn.at]].doesAr : CARD_INFO[drawn.cards[drawn.at]].doesEn) : (ar ? "اسحب بطاقة" : "Draw a card")}
          </p>
          <div className="mx-auto grid max-w-[380px] grid-cols-3 gap-4">
            {[0, 1, 2].map(i => (
              <WhoCard key={i} card={drawn?.cards[i] ?? "ask"} up={!!drawn} ar={ar} delay={i * 90}
                state={drawn ? (drawn.at === i ? "picked" : "left") : undefined} onTap={drawn ? undefined : () => draw(i)} />
            ))}
          </div>
        </div>
      )}

      {/* back after closing the page mid-round */}
      {phase === "intro" && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-6 px-6 text-center" style={{ background: "rgba(16,34,39,.88)" }}>
          <div className="who-flipcard"><BigCard p={mine} label={ar ? `أنت ${mine.name}` : `You're ${mine.name}`} /></div>
          <div className="who-pop" style={{ animationDelay: ".95s" }}>
            <p dir="auto" className="text-[34px] leading-tight" style={{ fontFamily: HAND, color: CREAM }}>
              {ar ? `قدامك ${round.rival.name}` : `You vs ${round.rival.name}`}
            </p>
            <p dir="auto" className="mx-auto mt-2 max-w-[300px] text-[15px] font-bold leading-relaxed" style={{ color: "#E8D6AE" }}>
              {ar ? "كمّل من وين ما وقفت" : "Pick up where you left off"}
            </p>
            <button onClick={resume} className={cn("mt-6 rounded-full px-12 pb-3 pt-2 text-[30px] leading-tight", NB, PRESS)} style={{ background: LIME, fontFamily: HAND }}>
              {ar ? "يلا" : "Let's go"}
            </button>
          </div>
        </div>
      )}

      {/* the reveal */}
      {phase === "end" && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-5 overflow-hidden px-6 text-center" style={{ background: round.over === "won" ? "rgba(14,92,91,.93)" : "rgba(16,34,39,.9)" }}>
          {round.over === "won" && TROPHY_SHAPES.concat(TROPHY_SHAPES).map((s, i) => (
            <svg key={i} viewBox="-1.1 -1.1 2.2 2.2" className="who-confetti absolute top-0 w-6" aria-hidden
              style={{ left: `${(i * 37 + 5) % 97}%`, animationDelay: `${-(i * 0.43) % 2.6}s`, animationDuration: `${2.4 + (i % 5) * 0.4}s` }}>
              <path d={BUDDY_SHAPES[s].d} fill={[LIME, SUN, CORAL, CREAM][i % 4]} stroke={INK} strokeWidth=".16" />
            </svg>
          ))}
          <h1 dir="auto" className="who-pop text-[58px] leading-none" style={{ fontFamily: HAND, color: CREAM, animationDelay: ".7s" }}>
            {round.over === "won" ? (ar ? "عرفته!" : "Got them!") : hisLeft === 1 ? (ar ? "انكشفت!" : "Found out!") : (ar ? "فاتتك!" : "So close!")}
          </h1>
          <div className="who-flipcard"><BigCard p={his} label={his.name} /></div>
          <div className="who-pop" style={{ animationDelay: "1s" }}>
            {round.over === "won"
              ? <p dir="ltr" className="text-[40px] font-black leading-none tabular-nums" style={{ color: SUN, fontFamily: "'Outfit', sans-serif" }}>+{won}</p>
              : <p dir="auto" className="text-[16px] font-extrabold" style={{ color: "#E8D6AE" }}>
                {ar ? `هذي كانت شخصية ${round.rival.name}` : `This was ${round.rival.name}'s card`}</p>}
            <button onClick={() => { playSelect(); if (g.current.queue.length) deal(); else onDone(); }}
              className={cn("mt-5 rounded-full px-10 pb-3 pt-2 text-[28px] leading-tight", NB, PRESS)} style={{ background: LIME, fontFamily: HAND }}>
              {g.current.queue.length ? (ar ? "خصم ثاني" : "Next rival") : (ar ? "شوف النتيجة" : "See the score")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const Bubble = ({ text, mine }: { text: string; mine?: boolean }) => (
  <div className={cn("relative rounded-[22px] px-4 pb-2.5 pt-1.5 text-center leading-tight", NB, mine ? "text-[26px]" : text.length > 9 ? "w-[124px] text-[21px]" : "whitespace-nowrap text-[32px]")}
    style={{ background: mine ? SUN : CREAM, fontFamily: HAND }}>
    <svg viewBox="0 0 24 18" className={cn("absolute w-6", mine ? "-left-[17px] bottom-4" : "-bottom-[14px] left-3")} aria-hidden style={{ overflow: "visible" }}>
      {mine ? <path d="M20 0L0 14L20 14" fill={SUN} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" /> : <path d="M3 1L0 17L18 1" fill={CREAM} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />}
    </svg>
    <span dir="auto" className="relative">{text}</span>
  </div>
);

const ChooseWho = ({ ar, rival, first, name, onGo }: { ar: boolean; rival: string; first: boolean; name: string | null; onGo: () => void }) => (
  <div className="w-full">
    <p dir="auto" className="text-[29px] leading-tight" style={{ fontFamily: HAND, color: CREAM }}>
      {name ? (ar ? "هذي شخصيتك السرية" : "Your secret identity") : (ar ? `قدامك ${rival}. اختر شخصيتك` : `You vs ${rival}. Pick who you are`)}
    </p>
    <p dir="auto" className="mb-2.5 mt-1 text-[13.5px] font-bold leading-relaxed" style={{ color: "#F3E3BD" }}>
      {name || !first ? (ar ? "اللي يشبه غيره أصعب ينكشف" : "The more you look like others, the harder you are to find")
        : (ar ? "جاوب صح واسحب بطاقة، وأغلبها يخليك تسأل عن شخصية خصمك. اكشفها قبل ما تنكشف!" : "Answer right and draw a card. Most let you ask about your rival's character. Find them before they find you!")}
    </p>
    {name && (
      <button onClick={onGo} className={cn("who-pop w-full rounded-full px-4 pb-2.5 pt-2 text-[25px] leading-tight", NB, PRESS)} style={{ background: LIME, fontFamily: HAND }} dir="auto">
        {ar ? `أنا ${name}` : `I'm ${name}`}
      </button>
    )}
  </div>
);

const SecretCard = ({ p }: { p: Person | null }) => (
  <div className={cn("w-[78px] shrink-0 -rotate-6 rounded-[12px] p-1.5 pb-1 text-center", NB, "shadow-[4px_4px_0_0_#14282D]")} style={{ background: SUN }}>
    <div className="grid h-[64px] place-items-center rounded-[7px]" style={{ background: CREAM }}>
      {p ? <WhoBuddy shape={p.shape} look={p.look} face={CAST_FACES[p.mood]} size={50} /> : <span className="text-[38px] font-black leading-none opacity-30">؟</span>}
    </div>
    <p dir="auto" className="mt-0.5 min-h-[16px] truncate text-[12.5px] font-extrabold leading-tight">{p?.name}</p>
  </div>
);

const BigCard = ({ p, label }: { p: Person; label: string }) => (
  <div className={cn("w-[200px] rounded-[22px] p-3 pb-2 text-center", NB, "shadow-[7px_7px_0_0_#14282D]")} style={{ background: SUN }}>
    <div className="grid h-[186px] place-items-center rounded-[14px] pt-3" style={{ background: CREAM }}>
      <WhoBuddy shape={p.shape} look={p.look} face={CAST_FACES[p.mood]} size={136} />
    </div>
    <p dir="auto" className="mt-1 text-[34px] leading-tight" style={{ fontFamily: HAND }}>{label}</p>
  </div>
);

/** One thing to ask about: a blank face wearing it, or a dab of the color. */
const Clue = ({ a, on, off, ar, onTap }: { a: Ask; on: boolean; off: boolean; ar: boolean; onTap: () => void }) => (
  <button onClick={onTap} disabled={off} aria-label={askText(a, ar)} aria-pressed={on}
    className={cn("grid place-items-center rounded-[13px] transition-all", a.k === "color" ? "h-9" : cn("h-[50px]", NB), on ? "-translate-y-1.5" : "", off && "opacity-30",
      a.k !== "color" && !off && "shadow-[2.5px_2.5px_0_0_#14282D]")}
    style={a.k === "color" ? undefined : { background: on ? SUN : CREAM }}>
    {a.k === "color"
      ? <svg viewBox="-1.15 -1.15 2.3 2.3" className={cn("transition-all", on ? "h-10" : "h-8")}><path d={BUDDY_SHAPES.pebble.d} fill={CIRCLE_COLORS[a.v]} stroke={on ? CREAM : INK} strokeWidth={on ? 0.24 : 0.17} /></svg>
      : <span className="mt-1.5"><WhoBuddy size={29} shape="pebble" fill="#E3D5B0" face="flat"
          look={{ color: 0, hat: a.k === "hat" ? a.v : null, glasses: a.k === "glasses" ? "round" : a.k === "sun" ? "sun" : null, mustache: a.k === "mustache", bow: a.k === "bow" }} /></span>}
  </button>
);

export default GuessWhoGame;
