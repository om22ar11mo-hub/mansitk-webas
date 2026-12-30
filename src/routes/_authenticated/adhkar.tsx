// أذكار الصباح والمساء — صفحة كاملة، النصوص من «حصن المسلم» زي ما هي.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/hooks/use-auth";
import { MORNING_EVENING } from "@/lib/adhkar-morning";

export const Route = createFileRoute("/_authenticated/adhkar")({
  head: () => ({
    meta: [
      { title: "أذكار الصباح والمساء | منصتك" },
      { name: "description", content: "أذكار الصباح والمساء كاملة من حصن المسلم." },
    ],
  }),
  component: AdhkarPage,
});

function AdhkarPage() {
  const { profile } = useAuth();
  const religion = (profile as { religion?: string | null } | null)?.religion ?? "";
  const [done, setDone] = useState<number[]>([]);
  const [mode, setMode] = useState<"morning" | "evening">(new Date().getHours() < 15 ? "morning" : "evening");

  if (religion !== "مسلم") {
    return (
      <AppShell>
        <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground">
          الصفحة دي للطلبة المسلمين. <Link to="/" className="text-primary">الرئيسية</Link>
        </p>
      </AppShell>
    );
  }

  const toggle = (id: number) =>
    setDone((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl pb-24">
        <h1 className="text-lg font-extrabold">أذكار الصباح والمساء</h1>
        <p className="mt-1 text-[11.5px] text-muted-foreground">
          {done.length} من {MORNING_EVENING.length} — دوس على الذكر لما تخلصه.
        </p>

        <div className="mt-3 flex gap-2">
          {(["morning", "evening"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-full px-3 py-1.5 text-[12px] font-bold ${
                mode === m ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground shadow-card"
              }`}
            >
              {m === "morning" ? "أذكار الصباح" : "أذكار المساء"}
            </button>
          ))}
        </div>

        <div className="mt-3 space-y-2">
          {MORNING_EVENING.map((item) => {
            const isDone = done.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggle(item.id)}
                className={`block w-full rounded-2xl p-3 text-start shadow-card transition ${
                  isDone ? "bg-[#eef3ec]" : "bg-card"
                }`}
              >
                <p className="whitespace-pre-line text-[13.5px] leading-loose text-[#2a2018]">{item.text}</p>
                <p className="mt-1.5 flex items-center justify-between text-[10.5px] text-[#8b7a68]">
                  <span>حصن المسلم {item.id}</span>
                  <span className={isDone ? "font-bold text-primary" : ""}>
                    {isDone ? "خلصته ✓" : item.repeat > 1 ? `${item.repeat} مرات` : ""}
                  </span>
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
