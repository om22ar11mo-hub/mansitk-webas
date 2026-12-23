// عدّاد مذاكرة: دائرة بتتقدّم، أصوات منبه حقيقية (WebAudio)، ورسالة راحة في الآخر.
import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const PRESETS = [1, 15, 25, 45, 60];

function beep(times = 3) {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    let t = ctx.currentTime;
    for (let i = 0; i < times; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
      t += 0.6;
    }
    setTimeout(() => void ctx.close().catch(() => undefined), times * 700 + 400);
  } catch {
    /* الصوت مش متاح */
  }
}

export function StudyTimer() {
  const [minutes, setMinutes] = useState(25);
  const [left, setLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const endRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    endRef.current = Date.now() + left * 1000;
    const id = setInterval(() => {
      const rem = Math.round((endRef.current - Date.now()) / 1000);
      if (rem <= 0) {
        clearInterval(id);
        setLeft(0);
        setRunning(false);
        setDone(true);
        beep(3);
        toast.success("خلصت، قوم استريح شوية أو اتمشى 🌿");
      } else {
        setLeft(rem);
      }
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  function pick(m: number) {
    setMinutes(m);
    setLeft(m * 60);
    setRunning(false);
    setDone(false);
  }

  const total = minutes * 60;
  const pct = total > 0 ? Math.min(1, 1 - left / total) : 0;
  const R = 54;
  const C = 2 * Math.PI * R;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  return (
    <div className="mb-4 rounded-2xl bg-card p-4 shadow-card">
      <div className="mb-3 flex items-center gap-2">
        <Timer className="size-4 text-primary" />
        <p className="font-extrabold">عدّاد المذاكرة</p>
      </div>

      <div className="flex items-center justify-center gap-4">
        <div className="relative">
          <svg viewBox="0 0 128 128" className="size-32 -rotate-90">
            <circle cx="64" cy="64" r={R} fill="none" stroke="currentColor" strokeWidth="10" className="text-muted" opacity="0.35" />
            <circle
              cx="64"
              cy="64"
              r={R}
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              strokeLinecap="round"
              className={done ? "text-warning" : "text-primary"}
              strokeDasharray={C}
              strokeDashoffset={C * (1 - pct)}
              style={{ transition: "stroke-dashoffset 0.3s linear" }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-extrabold tabular-nums">
              {mm}:{ss}
            </span>
            <span className="text-[11px] text-muted-foreground">{done ? "خلصت!" : running ? "شغال" : "متوقف"}</span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => pick(m)}
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${minutes === m ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}
              >
                {m} د
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <Button size="sm" className="min-h-9" onClick={() => (done ? pick(minutes) : setRunning((r) => !r))}>
              {running ? <Pause className="size-4" /> : <Play className="size-4" />}
              {running ? "وقف" : done ? "من جديد" : "ابدأ"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="min-h-9"
              onClick={() => {
                setRunning(false);
                setDone(false);
                setLeft(minutes * 60);
              }}
            >
              <RotateCcw className="size-4" /> صفّر
            </Button>
          </div>
        </div>
      </div>

      {done && (
        <p className="mt-3 rounded-xl bg-warning/15 p-3 text-center text-sm font-bold text-warning">
          خلصت، قوم استريح شوية أو اتمشى 🌿
        </p>
      )}
    </div>
  );
}
