import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { studentExtra } from "@/lib/admin.functions";

/** بيانات الطالب الجديدة جنب بياناته في لوحة الأدمن. */
export function AdminStudentExtra({ userId }: { userId: string }) {
  const call = useServerFn(studentExtra);
  const [data, setData] = useState<Awaited<ReturnType<typeof studentExtra>> | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    let alive = true;
    void call({ data: { userId } })
      .then((r) => alive && setData(r))
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [call, userId]);

  if (err) return <p className="text-[11px] text-destructive">تعذّر تحميل البيانات الإضافية</p>;
  if (!data) return <p className="text-[11px] text-muted-foreground">جاري تحميل البيانات…</p>;

  const p = data.profile as
    | { grade?: string | null; track?: string | null; study_path?: string | null; elective?: string | null; curriculum_lang?: string | null; religion?: string | null; age?: number | null }
    | null;

  const mate = data.messages.filter((m) => m.subject === "الزميل");
  const subjectMsgs = data.messages.filter((m) => m.subject !== "الزميل");

  return (
    <div className="space-y-1.5 rounded-lg bg-card p-2">
      <p className="font-bold">🧾 بيانات إضافية</p>
      <p className="text-muted-foreground">
        السن: {p?.age ?? "—"} · الديانة: {p?.religion ?? "—"} · لغة الدراسة: {p?.curriculum_lang ?? "—"}
      </p>
      <p className="text-muted-foreground">
        {p?.grade ?? "—"} · {p?.track ?? "—"} · {p?.study_path ?? "—"} · {p?.elective ?? "—"}
      </p>
      <p className="text-muted-foreground">
        المواد المضافة ({data.subjects.length}): {data.subjects.map((s) => s.subject).join("، ") || "—"}
      </p>
      <p className="text-muted-foreground">
        رسايل شات المواد: {subjectMsgs.length} · رسايل الزميل: {mate.length} · تحذيرات:{" "}
        <span className={data.warnings.length >= 3 ? "font-bold text-destructive" : ""}>{data.warnings.length}</span>
      </p>
      {data.warnings.length > 0 && (
        <p className="text-[11px] text-destructive">
          {data.warnings
            .slice(0, 3)
            .map((w) => `${w.subject} — ${new Date(w.created_at).toLocaleDateString("ar-EG")}`)
            .join(" · ")}
        </p>
      )}
      {data.messages.slice(0, 4).map((m, i) => (
        <p key={i} className="line-clamp-2 text-[11px] text-muted-foreground">
          <span className="font-bold">{m.subject === "الزميل" ? "الزميل" : m.subject}</span>{" "}
          {m.role === "user" ? "الطالب" : "الرد"}: {m.text.slice(0, 90)}
        </p>
      ))}
    </div>
  );
}
