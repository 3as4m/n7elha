import { Avatar } from "@/components/Avatar";
import { PaperSheet } from "@/components/site/PaperSheet";

/* The top three of a Classic game on cut-paper blocks of three heights, the
   way the site lays sections: no boxes, the paper is the frame. Shared by the
   student's final screen and the projector. Second place stands on the left,
   first in the middle, third on the right, whatever the page direction. */

type P = { id: string; name: string; crypto?: number | null; avatar_color?: number | null; avatar_face?: number | null };

const SLOTS = [
  { place: 2, color: "#EAD7B0", h: 0.72, tilt: -2, ink: "#2B3F45" },
  { place: 1, color: "#A9CB1E", h: 1, tilt: 1.2, ink: "#14282D" },
  { place: 3, color: "#0E7C7B", h: 0.55, tilt: 2.4, ink: "#FFFFFF" },
];

export const ClassicPodium = ({ ranked, meId, big = false, ar }: { ranked: P[]; meId?: string; big?: boolean; ar: boolean }) => {
  const base = big ? 190 : 118;
  const av = big ? 104 : 60;
  return (
    <div dir="ltr" className="flex items-end justify-center gap-2 sm:gap-4">
      {SLOTS.map(slot => {
        const p = ranked[slot.place - 1];
        if (!p) return <div key={slot.place} className={big ? "w-[220px]" : "w-[31%]"} />;
        const me = p.id === meId;
        return (
          <div key={slot.place} className={`flex flex-col items-center ${big ? "w-[220px]" : "w-[31%]"}`}
            style={{ animation: `fade-up 0.5s cubic-bezier(0.16,1,0.3,1) ${slot.place === 1 ? 250 : slot.place === 2 ? 100 : 400}ms both` }}>
            <Avatar name={p.name} colorIndex={p.avatar_color} faceIndex={p.avatar_face} size={slot.place === 1 ? Math.round(av * 1.2) : av} />
            <span dir="auto" className={`mt-2 max-w-full truncate font-extrabold ${big ? "text-[24px]" : "text-[14px]"}`} style={{ color: "#2B3F45" }}>
              {p.name}{me && (ar ? " (أنت)" : " (you)")}
            </span>
            <span className={`tabular-nums font-black ${big ? "text-[20px]" : "text-[13px]"}`} style={{ color: "#2B3F45", opacity: 0.65 }}>
              {(p.crypto ?? 0).toLocaleString()}
            </span>
            <PaperSheet color={slot.color} tilt={slot.tilt} edge={slot.place} className="mt-2 w-full">
              <div className="grid place-items-center" style={{ height: base * slot.h }}>
                <span className={big ? "text-[84px] leading-none" : "text-[48px] leading-none"}
                  style={{ fontFamily: "'ArslanWessam', 'Almarai', sans-serif", color: slot.ink }}>
                  {slot.place}
                </span>
              </div>
            </PaperSheet>
          </div>
        );
      })}
    </div>
  );
};
