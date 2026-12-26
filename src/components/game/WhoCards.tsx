// The draw cards of Who Is It: three face down after a right answer, one tapped.
// What each does is in src/lib/guessWho.ts (Card).

import type { Card } from "@/lib/guessWho";
import { CIRCLE_COLORS } from "@/lib/avatarIdentity";
import { BUDDY_SHAPES } from "@/components/site/buddyShapes";
import { INK, WhoFigure } from "@/components/game/WhoBuddy";
import { cn } from "@/lib/utils";

const CREAM = "#FFF8E6";
const bare = { color: 0, hat: null, glasses: null, mustache: false, bow: false } as const;
const ink = (w: number) => ({ stroke: INK, strokeWidth: w, strokeLinejoin: "round" as const, strokeLinecap: "round" as const });

export const CARD_INFO: Record<Card, { bg: string; ar: string; en: string; doesAr: string; doesEn: string }> = {
  ask: { bg: "#A9CB1E", ar: "اسأل", en: "Ask", doesAr: "اسأل أي شي", doesEn: "Ask anything you like" },
  color: { bg: "#F5C64E", ar: "لون بس", en: "Color only", doesAr: "اسأل عن اللون بس", doesEn: "You can only ask about color" },
  drop: { bg: "#7FB3C4", ar: "لمحة", en: "Glimpse", doesAr: "اثنين غلط بيطيحون", doesEn: "Two wrong people fall" },
  hush: { bg: "#A99BE0", ar: "ولا كلمة", en: "Hush", doesAr: "خصمك يفوّت دوره", doesEn: "Your rival misses a turn" },
  rise: { bg: "#E8794A", ar: "قوموا!", en: "Get up!", doesAr: "أربعة يوقفون في لوحة خصمك", doesEn: "Four people stand back up on their board" },
  disguise: { bg: "#F08A8A", ar: "تنكّر", en: "Disguise", doesAr: "صرت شخصية ثانية، وأربعة وقفوا في لوحته", doesEn: "You're someone new, and four stand back up" },
};

const Art = ({ card }: { card: Card }) => {
  switch (card) {
    case "ask": return <>
      <path d="M-34 -30Q-36 -44 -20 -45L22 -46Q38 -45 37 -30L36 2Q36 16 20 16H2L-14 34L-13 16H-20Q-35 16 -34 2Z" fill={CREAM} {...ink(4)} />
      <path d="M12 -29Q-2 -37 -9 -27Q-14 -14 2 -13Q3 -10 2 -6" fill="none" {...ink(6)} transform="translate(0 2)" /><circle cx="2" cy="7" r="4" fill={INK} />
    </>;
    case "color": return <>{CIRCLE_COLORS.map((c, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 7;
      return <path key={c} d={BUDDY_SHAPES.pebble.d} transform={`translate(${Math.cos(a) * 30} ${Math.sin(a) * 30 - 4}) scale(13.5)`} fill={c} {...ink(0.26)} />;
    })}</>;
    case "drop": return <>
      <path d="M-46 -8Q0 -54 46 -8Q0 36 -46 -8Z" fill={CREAM} {...ink(4)} />
      <circle cy="-9" r="17" fill="#0E7C7B" {...ink(4)} /><circle cy="-9" r="7" fill={INK} /><circle cx="6" cy="-16" r="4" fill="#fff" />
      <path d="M-34 -36L-41 -45M-13 -46L-16 -57M13 -46L16 -57M34 -36L41 -45" {...ink(4)} />
    </>;
    case "hush": return <>
      <g transform="translate(0 -6) scale(41)"><WhoFigure shape="heart" fill={CREAM} look={{ ...bare, mustache: false }} face="flat" /></g>
      <path d="M-22 6L22 6L21 20L-21 20Z" transform="rotate(-5)" fill="#F2A468" {...ink(3.4)} />
      <path d="M-9 8v10M0 8v10M9 8v10" transform="rotate(-5)" {...ink(2)} />
    </>;
    case "rise": return <>
      <rect x="-23" y="-40" width="46" height="58" rx="7" fill={CREAM} {...ink(4)} />
      <g transform="translate(0 -12) scale(17)"><WhoFigure shape="splash" fill="#A9CB1E" look={bare} face="grin" /></g>
      <path d="M-28 28H28L33 38H-33Z" fill="#B9522A" {...ink(4)} />
      <path d="M-39 6V-24M-47 -14L-39 -25L-31 -14M39 6V-24M31 -14L39 -25L47 -14" fill="none" {...ink(5)} />
    </>;
    case "disguise": return <g transform="translate(0 -4) scale(42)"><WhoFigure shape="blob" fill={CREAM} look={{ ...bare, glasses: "sun", mustache: true }} /></g>;
  }
};

/** One card, 3:4. Face down until `up`. */
export const WhoCard = ({ card, up, ar, state, delay = 0, onTap }: {
  card: Card; up: boolean; ar: boolean; state?: "picked" | "left"; delay?: number; onTap?: () => void;
}) => {
  const info = CARD_INFO[card];
  return (
    <button onClick={onTap} disabled={!onTap} aria-label={up ? (ar ? info.ar : info.en) : (ar ? "بطاقة مقلوبة" : "Face-down card")}
      className={cn("who-draw relative aspect-[3/4] w-full", state)} style={{ animationDelay: `${delay}ms` }}>
      <span className={cn("who-turn absolute inset-0", up && "up")} style={{ transitionDelay: state === "left" ? "420ms" : "0ms" }}>
        <svg viewBox="0 0 120 160" className="who-side absolute inset-0 h-full w-full" style={{ overflow: "visible" }} aria-hidden>
          <rect x="5" y="6" width="116" height="156" rx="15" fill={INK} />
          <rect x="2" y="2" width="116" height="156" rx="15" fill="#E8794A" {...ink(4)} />
          <rect x="11" y="11" width="98" height="138" rx="9" fill="none" stroke={CREAM} strokeWidth="3" strokeDasharray="1 8" strokeLinecap="round" />
          <path d={BUDDY_SHAPES.pebble.d} transform="translate(60 80) scale(40)" fill={CREAM} {...ink(0.09)} />
          <g transform="translate(64 86) scale(1.45)"><path d="M12 -29Q-2 -37 -9 -27Q-14 -14 2 -13Q3 -10 2 -6" fill="none" {...ink(6)} transform="translate(0 2)" /><circle cx="2" cy="7" r="4" fill={INK} /></g>
        </svg>
        <svg viewBox="0 0 120 160" className="who-side who-front absolute inset-0 h-full w-full" style={{ overflow: "visible" }} aria-hidden>
          <rect x="5" y="6" width="116" height="156" rx="15" fill={INK} />
          <rect x="2" y="2" width="116" height="156" rx="15" fill={info.bg} {...ink(4)} />
          <g transform="translate(60 72)"><Art card={card} /></g>
          <text x="60" y="140" textAnchor="middle" direction={ar ? "rtl" : "ltr"} fontSize={ar ? 27 : 18} fontWeight={ar ? 400 : 800} fill={INK} style={{ fontFamily: "var(--who-hand)" }} className="who-label">{ar ? info.ar : info.en}</text>
        </svg>
      </span>
    </button>
  );
};
