// A question's picture. A graph is unreadable at the size a phone question leaves
// for it, so tapping it opens it full screen.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, X } from "lucide-react";
import { cn } from "@/lib/utils";

const INK = "#14282D", CREAM = "#FFF8E6";

const QuestionImage = ({ src, ar, className, imgClassName }: { src: string; ar: boolean; className?: string; imgClassName?: string }) => {
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  useEffect(() => { setOpen(false); setBroken(false); }, [src]);
  if (broken) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={ar ? "تكبير الصورة" : "Enlarge the picture"} className={cn("relative mx-auto block w-fit", className)}>
        <img src={src} alt="" onError={() => setBroken(true)} className={cn("max-h-[34dvh] min-h-[90px] w-auto max-w-full rounded-xl object-contain", imgClassName)} />
        <span className="absolute -right-2.5 -top-2.5 grid h-8 w-8 place-items-center rounded-full" style={{ background: INK, color: CREAM }}>
          <Maximize2 size={15} strokeWidth={2.6} />
        </span>
      </button>
      {open && createPortal(
        <button type="button" onClick={() => setOpen(false)} aria-label={ar ? "إغلاق الصورة" : "Close the picture"}
          className="question-zoom fixed inset-0 z-[100] grid place-items-center p-3" style={{ background: "rgba(20,40,45,.94)" }}>
          <img src={src} alt="" className="max-h-[86dvh] w-full rounded-xl object-contain" />
          <span className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full" style={{ background: CREAM, color: INK }}><X size={22} strokeWidth={3} /></span>
        </button>, document.body)}
    </>
  );
};
export default QuestionImage;
