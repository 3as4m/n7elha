// The people of Who Is It (src/lib/guessWho.ts): the site's cut-paper buddies
// with a drawn face and things to wear. Everything a question can be about
// (hat, glasses, mustache, bow, color) has to read at the size of a name card,
// so each one is a big flat shape with the same ink outline.

import { memo } from "react";
import { BUDDY_SHAPES, type BuddyShape } from "@/components/site/buddyShapes";
import { CIRCLE_COLORS } from "@/lib/avatarIdentity";
import type { Look } from "@/lib/guessWho";

export const INK = "#14282D";
const CREAM = "#FFF8E6";
const CORAL = "#E8794A";

export type Face = "smile" | "grin" | "happy" | "flat" | "oh" | "smug" | "worry";
export const CAST_FACES: Face[] = ["smile", "grin", "happy", "flat", "oh"];

/** Where each shape's edge is above its face, so a hat sits on the head. */
const TOP: Record<BuddyShape, number> = {
  coral: -0.78, splash: -0.98, bush: -0.85, maple: -0.93, pinwheel: -0.91, stack: -1, cross: -1, blob: -0.94,
  sprout: -0.82, tulips: -1, bows: -0.75, hill: -0.86, heart: -0.78, pebble: -1, buddy: -1, spool: -1,
};

const line = (w: number, stroke = INK) => ({ stroke, strokeWidth: w, strokeLinecap: "round" as const, strokeLinejoin: "round" as const });

/** The shemagh's check. Render once on the page; every figure points at it. */
export const WhoDefs = () => (
  <svg width="0" height="0" className="absolute" aria-hidden>
    <defs>
      <pattern id="who-check" width=".2" height=".2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width=".2" height=".2" fill="#fff" />
        <path d="M0 0H.1V.1H0ZM.1 .1H.2V.2H.1Z" fill="#C8402F" />
      </pattern>
    </defs>
  </svg>
);

type Props = { shape: BuddyShape; look: Look; face?: Face; /** Where they look, -1 to 1. */ gaze?: number; blink?: boolean; fill?: string };

/** One person in a -1..1 box (hats reach about -1.7), to be placed inside an svg. */
export const WhoFigure = memo(({ shape, look, face = "smile", gaze = 0, blink, fill }: Props) => {
  const b = BUDDY_SHAPES[shape];
  const r = Math.min(b.fr * 1.3, 0.7), top = TOP[shape] - b.fy, e = 0.4 * r;
  const gx = gaze * 0.07 * r;
  return (
    <g>
      <path d={b.d} fill={fill ?? CIRCLE_COLORS[look.color]} {...line(0.07)} />
      <g transform={`translate(${b.fx} ${b.fy})`}>
        {look.bow && (
          <g transform={`translate(0 ${r * 1.05})`}>
            <path d="M0 0L-.34 -.2V.2ZM0 0L.34 -.2V.2Z" fill={CORAL} {...line(0.05)} />
            <circle r=".09" fill={CORAL} {...line(0.05)} />
          </g>
        )}

        {look.glasses !== "sun" && (
          <g className={blink ? "who-blink" : undefined} style={{ transformOrigin: `0px ${-0.1 * r}px` }}>
            {face === "happy"
              ? <path d={`M${-e - 0.13 * r} ${-0.06 * r}q${0.13 * r} ${-0.22 * r} ${0.26 * r} 0M${e - 0.13 * r} ${-0.06 * r}q${0.13 * r} ${-0.22 * r} ${0.26 * r} 0`} fill="none" {...line(0.06)} />
              : <>
                <circle cx={-e + gx} cy={-0.1 * r} r={(face === "worry" ? 0.13 : 0.11) * r} fill={INK} />
                <circle cx={e + gx} cy={-0.1 * r} r={(face === "worry" ? 0.13 : 0.11) * r} fill={INK} />
              </>}
          </g>
        )}
        {face === "smug" && <path d={`M${-e - 0.2 * r} ${-0.34 * r}L${-e + 0.18 * r} ${-0.26 * r}M${e - 0.18 * r} ${-0.4 * r}Q${e} ${-0.54 * r} ${e + 0.2 * r} ${-0.42 * r}`} fill="none" {...line(0.06)} />}
        {face === "worry" && <path d={`M${-e - 0.18 * r} ${-0.32 * r}L${-e + 0.14 * r} ${-0.46 * r}M${e + 0.18 * r} ${-0.32 * r}L${e - 0.14 * r} ${-0.46 * r}`} fill="none" {...line(0.06)} />}

        {!look.mustache && (
          face === "grin" ? <path d={`M${-0.28 * r} ${0.22 * r}H${0.28 * r}Q${0.24 * r} ${0.68 * r} 0 ${0.68 * r}T${-0.28 * r} ${0.22 * r}Z`} fill={INK} />
          : face === "flat" ? <path d={`M${-0.2 * r} ${0.38 * r}H${0.2 * r}`} {...line(0.06)} />
          : face === "oh" ? <ellipse cy={0.42 * r} rx={0.12 * r} ry={0.17 * r} fill={INK} />
          : face === "smug" ? <path d={`M${-0.18 * r} ${0.4 * r}Q${0.14 * r} ${0.52 * r} ${0.32 * r} ${0.24 * r}`} fill="none" {...line(0.06)} />
          : face === "worry" ? <path d={`M${-0.28 * r} ${0.42 * r}q${0.09 * r} ${-0.14 * r} ${0.19 * r} 0t${0.19 * r} 0t${0.18 * r} 0`} fill="none" {...line(0.06)} />
          : <path d={`M${-0.24 * r} ${0.26 * r}Q0 ${0.56 * r} ${0.24 * r} ${0.26 * r}`} fill="none" {...line(0.06)} />
        )}
        {look.mustache && <>
          {(face === "grin" || face === "oh") && <ellipse cy={0.6 * r} rx={0.15 * r} ry={0.13 * r} fill={INK} />}
          <path fill={INK} d={`M0 ${0.2 * r}C${0.2 * r} ${0.02 * r} ${0.5 * r} ${0.12 * r} ${0.68 * r} ${0.32 * r}C${0.5 * r} ${0.5 * r} ${0.16 * r} ${0.56 * r} 0 ${0.36 * r}C${-0.16 * r} ${0.56 * r} ${-0.5 * r} ${0.5 * r} ${-0.68 * r} ${0.32 * r}C${-0.5 * r} ${0.12 * r} ${-0.2 * r} ${0.02 * r} 0 ${0.2 * r}Z`} />
        </>}

        {look.glasses === "round" && <>
          <g fill="#fff" fillOpacity=".45" {...line(0.065)}>
            <circle cx={-e} cy={-0.1 * r} r={0.33 * r} /><circle cx={e} cy={-0.1 * r} r={0.33 * r} />
          </g>
          <path d={`M${-e + 0.33 * r} ${-0.12 * r}H${e - 0.33 * r}`} {...line(0.065)} />
        </>}
        {look.glasses === "sun" && <>
          <path d={`M${-0.86 * r} ${-0.32 * r}H${0.86 * r}L${0.76 * r} ${0.04 * r}Q${0.4 * r} ${0.3 * r} ${0.1 * r} ${-0.12 * r}H${-0.1 * r}Q${-0.4 * r} ${0.3 * r} ${-0.76 * r} ${0.04 * r}Z`} fill={INK} {...line(0.05)} />
          <path d={`M${-0.62 * r} ${-0.18 * r}l${0.14 * r} ${0.16 * r}M${0.32 * r} ${-0.18 * r}l${0.14 * r} ${0.16 * r}`} {...line(0.05, "#fff")} />
        </>}

        {look.hat === "shemagh" && <>
          <path d={`M${-1.32 * r} ${1.25 * r}C${-1.5 * r} ${-0.5 * r} ${-r} ${top - 0.13} 0 ${top - 0.13}S${1.5 * r} ${-0.5 * r} ${1.32 * r} ${1.25 * r}Q${1.1 * r} ${1.4 * r} ${0.86 * r} ${1.1 * r}C${1.06 * r} ${0.1 * r} ${0.8 * r} ${-0.52 * r} 0 ${-0.52 * r}S${-1.06 * r} ${0.1 * r} ${-0.86 * r} ${1.1 * r}Q${-1.1 * r} ${1.4 * r} ${-1.32 * r} ${1.25 * r}Z`} fill="url(#who-check)" {...line(0.07)} />
          <path d={`M${-1.12 * r} ${-0.52 * r}Q0 ${-1.22 * r} ${1.12 * r} ${-0.52 * r}`} fill="none" {...line(0.13)} />
        </>}
        {look.hat === "cap" && (
          <g transform={`translate(0 ${top + 0.24})`}>
            <path d="M-.52 0Q-.54 -.56 0 -.58T.52 0Z" fill="#0E7C7B" {...line(0.07)} />
            <path d="M-.52 0H.92Q.86 .17 .5 .17H-.4Q-.52 .14 -.52 0Z" fill={INK} {...line(0.05)} />
            <circle cy="-.58" r=".07" fill={INK} />
          </g>
        )}
        {look.hat === "beanie" && (
          <g transform={`translate(0 ${top + 0.26})`}>
            <path d="M-.5 0Q-.54 -.66 0 -.68T.5 0Z" fill={CORAL} {...line(0.07)} />
            <rect x="-.58" y="-.14" width="1.16" height=".28" rx=".13" fill={CREAM} {...line(0.07)} />
            <circle cy="-.76" r=".17" fill={CREAM} {...line(0.06)} />
          </g>
        )}
        {look.hat === "flower" && (
          <g transform={`translate(.14 ${top + 0.05}) rotate(10)`}>
            {[0, 72, 144, 216, 288].map(a => <circle key={a} cx={0.2 * Math.cos(a * Math.PI / 180)} cy={0.2 * Math.sin(a * Math.PI / 180)} r=".17" fill="#fff" {...line(0.05)} />)}
            <circle r=".13" fill="#F5C64E" {...line(0.05)} />
          </g>
        )}
        {face === "worry" && <path className="who-sweat" d={`M${1.02 * r} ${-0.62 * r}q${0.2 * r} ${0.3 * r} 0 ${0.38 * r}q${-0.2 * r} ${-0.08 * r} 0 ${-0.38 * r}Z`} fill="#BFE6EE" {...line(0.045)} />}
      </g>
    </g>
  );
});
WhoFigure.displayName = "WhoFigure";

/** The same figure on its own. */
export const WhoBuddy = ({ size, className, ...p }: Props & { size: number; className?: string }) => (
  <svg viewBox="-1.2 -1.65 2.4 2.75" width={size} height={size * 1.146} className={className} aria-hidden style={{ overflow: "visible" }}>
    <WhoFigure {...p} />
  </svg>
);
