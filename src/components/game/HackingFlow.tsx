import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { asStudent } from "@/lib/studentApi";
import { cn } from "@/lib/utils";
import { Coins } from "lucide-react";

const fmt = (n: number) => n.toLocaleString();

export const HackingFlow = ({
  students, sessionId, onDone, ar,
}: {
  students: any[]; sessionId: string; onDone: () => void; ar?: boolean;
}) => {
  const [target, setTarget] = useState<any | null>(null);
  const [phase, setPhase] = useState<"intro" | "guess" | "result">("intro");
  const [result, setResult] = useState<{ ok: boolean; transferred: number } | null>(null);
  // The real password and four decoys, already shuffled. Only the server knows
  // which is which. Frozen for the whole hack, so nothing moves under a finger.
  const [choices, setChoices] = useState<string[]>([]);
  const started = useRef(false);

  // The server picks who gets hacked (the richest a little more often).
  useEffect(() => {
    if (started.current || students.length === 0) return;
    started.current = true;
    asStudent<any>(sessionId, "st_hack_start").then(r => {
      if (!r || r.error) { onDone(); return; }
      setTarget({ id: r.target_id, name: r.target_name, crypto: students.find(s => s.id === r.target_id)?.crypto ?? 0 });
      setChoices(r.choices ?? []);
    }, onDone);
  }, [students.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!target || phase !== "intro") return;
    const t = setTimeout(() => setPhase("guess"), 900);
    return () => clearTimeout(t);
  }, [target, phase]);

  const [trying, setTrying] = useState(false);
  const tryPwd = async (pwd: string) => {
    if (!target || trying) return;
    setTrying(true);
    // Checked and paid out on the server against the target's live row: their
    // current balance, and their current password (they may have changed it).
    const r = await asStudent<any>(sessionId, "st_hack", { p_password: pwd }).catch(() => null);
    setResult({ ok: !!r?.success, transferred: Number(r?.transferred ?? 0) });
    setPhase("result");
    setTimeout(onDone, 2400);
  };

  if (students.length === 0) {
    return (
      <div className="min-h-[calc(100dvh-56px)] pt-8 font-mono text-primary">
        <div className="text-lg md:text-2xl font-black">{ar ? "لا يوجد هدف متاح" : "No target available"}</div>
        <div className="mt-3 text-sm text-muted-foreground">&gt; {ar ? "انتظر دخول لاعب آخر للنظام" : "waiting for another player to join..."}</div>
        <button onClick={onDone} className="mt-8 border border-primary/70 px-4 py-2 text-sm text-primary hover:bg-primary/15">
          {ar ? "رجوع" : "Back"}
        </button>
      </div>
    );
  }

  if (phase === "intro" || !target) {
    return (
      <div className="min-h-[calc(100dvh-56px)] pt-8 font-mono text-primary">
        <div className="text-sm text-muted-foreground">&gt; {ar ? "اختيار هدف عشوائي..." : "picking random target..."}</div>
        <div className="mt-3 text-3xl md:text-5xl font-black text-primary text-glow-cyan animate-pulse">
          {target ? target.name : "..."}
        </div>
      </div>
    );
  }

  if (phase === "result" && result) {
    return (
      <div className="text-center py-16 font-mono">
        {result.ok ? (
          <>
            <div className="text-3xl text-success animate-pulse">{ar ? "✓ تم الاختراق" : "✓ BREACH SUCCESSFUL"}</div>
            <div className="mt-3 text-lg text-muted-foreground">{ar ? "الهدف:" : "Target:"} {target.name}</div>
            <div className="mt-4 text-3xl" style={{ color: "hsl(51 100% 50%)" }}>
              +{fmt(result.transferred)} <Coins className="inline h-6 w-6" />
            </div>
          </>
        ) : (
          <>
            <div className="text-3xl text-destructive animate-pulse">{ar ? "✗ فشل الاختراق" : "✗ BREACH FAILED"}</div>
            <div className="mt-3 text-lg text-muted-foreground">{ar ? "كلمة المرور خاطئة" : "Wrong password"}</div>
          </>
        )}
      </div>
    );
  }

  // guess phase
  return (
    <div className="min-h-[calc(100dvh-56px)] pt-5 md:pt-8 font-mono text-primary">
      <div className="mb-6">
        <div className="text-2xl md:text-4xl font-black text-primary text-glow-cyan">{ar ? `اختراق ${target.name}` : `HACKING ${target.name}`}</div>
        <div className="text-sm mt-1" style={{ color: "hsl(51 100% 50%)" }}>
          {ar ? "الرصيد:" : "Balance:"} {fmt(target.crypto || 0)}
        </div>
        <div className="mt-4 text-sm md:text-base text-muted-foreground">
          {ar ? "> اختر كلمة المرور الصحيحة" : "> choose the correct password"}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 md:gap-4">
        {choices.map(p => (
          <button
            key={p}
            onClick={() => tryPwd(p)}
            disabled={trying}
            className={cn(
              "px-3 py-2 md:px-4 md:py-3 border-2 text-left text-sm md:text-base transition-all break-all",
              "border-primary/70 text-primary bg-primary/10 shadow-[inset_0_0_10px_hsl(var(--primary)/0.18)]",
              "hover:bg-primary/25 hover:shadow-[0_0_18px_hsl(var(--primary)/0.5)]"
            )}
          >
            {p}
          </button>
        ))}
      </div>
      <div className="mt-6 text-center">
        <Button variant="ghost" onClick={onDone} className="text-muted-foreground">{ar ? "تخطي" : "Skip"}</Button>
      </div>
    </div>
  );
};
