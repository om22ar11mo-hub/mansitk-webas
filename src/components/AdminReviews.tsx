import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GRADES, bookTypesForGrade } from "@/lib/consts";
import { sectionsForType } from "@/lib/tracks";
import { Trash2, Search } from "lucide-react";

/** المراجعات = صفوف في videos بكل حقولها (مسار/سنة/نوع/ملاحظة) + ملفاتها في materials. */
export type ReviewRow = {
  id: string;
  title: string;
  url: string | null;
  kind: string | null;
  teacher_id: string | null;
  subject_id: string | null;
  grade: string | null;
  system: string | null;
  section: string | null;
  term: string | null;
  year: string | null;
  review_type: string | null;
  note: string | null;
};

const REVIEW_TYPES = [
  "مراجعة",
  "مراجعة شهرية",
  "مراجعة وحدة/باب",
  "مراجعة نهائية",
  "مراجعة ليلة الامتحان",
  "حل امتحانات",
  "حل كتاب/تمارين",
  "شرح درس",
  "تأسيس",
] as const;

const SYSTEMS = ["البكالوريا", "الأزهر", "غير محدد"] as const;
const YEARS = ["2026/2027", "2025/2026", "2024/2025", "2023/2024"] as const;
const TERMS = ["الترم الأول", "الترم الثاني", "العام الدراسي كامل"] as const;

type Draft = {
  id: string | null;
  title: string;
  url: string;
  teacher_id: string;
  subject_id: string;
  grade: string;
  system: string;
  section: string;
  term: string;
  year: string;
  review_type: string;
  note: string;
};

const EMPTY: Draft = {
  id: null,
  title: "",
  url: "",
  teacher_id: "none",
  subject_id: "none",
  grade: "none",
  system: "none",
  section: "none",
  term: "none",
  year: "none",
  review_type: "مراجعة",
  note: "",
};

const val = (v: string) => (v === "none" || v === "" ? null : v);

export function AdminReviews() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");

  const reviews = useQuery({
    queryKey: ["admin", "reviews"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("videos")
        .select(
          "id, title, url, kind, teacher_id, subject_id, grade, system, section, term, year, review_type, note",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ReviewRow[];
    },
  });

  const teachers = useQuery({
    queryKey: ["youtube_links"],
    queryFn: async () => {
      const { data, error } = await supabase.from("youtube_links").select("id, name, subject");
      if (error) throw error;
      return data ?? [];
    },
  });

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("subjects").select("id, name").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const teacherName = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of teachers.data ?? []) m.set(t.id, `${t.name} — ${t.subject}`);
    return m;
  }, [teachers.data]);

  const subjectName = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of subjects.data ?? []) m.set(s.id, s.name);
    return m;
  }, [subjects.data]);

  const shown = useMemo(() => {
    const term = q.trim();
    const all = reviews.data ?? [];
    if (!term) return all.slice(0, 100);
    return all
      .filter((r) =>
        [r.title, teacherName.get(r.teacher_id ?? "") ?? "", subjectName.get(r.subject_id ?? "") ?? ""]
          .join(" ")
          .includes(term),
      )
      .slice(0, 100);
  }, [reviews.data, q, teacherName, subjectName]);

  async function save() {
    if (!draft.title.trim() || !draft.url.trim()) {
      toast.error("العنوان والرابط مطلوبين");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        title: draft.title.trim(),
        url: draft.url.trim(),
        kind: "youtube",
        teacher_id: val(draft.teacher_id),
        subject_id: val(draft.subject_id),
        grade: val(draft.grade),
        system: val(draft.system),
        section: val(draft.section),
        term: val(draft.term),
        year: val(draft.year),
        review_type: val(draft.review_type),
        note: draft.note.trim() || null,
      };
      if (draft.id) {
        const { error } = await supabase.from("videos").update(payload).eq("id", draft.id);
        if (error) throw new Error(error.message);
        toast.success("تم تعديل المراجعة");
      } else {
        const { error } = await supabase.from("videos").insert(payload);
        if (error) throw new Error(error.message);
        toast.success("تمت إضافة المراجعة");
      }
      setDraft(EMPTY);
      qc.invalidateQueries({ queryKey: ["admin", "reviews"] });
      qc.invalidateQueries({ queryKey: ["reviews"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر الحفظ");
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: ReviewRow) {
    if (!confirm(`حذف "${r.title}" نهائيًا؟`)) return;
    const { error } = await supabase.from("videos").delete().eq("id", r.id);
    if (error) return toast.error("تعذّر الحذف");
    toast.success("تم الحذف");
    qc.invalidateQueries({ queryKey: ["admin", "reviews"] });
    qc.invalidateQueries({ queryKey: ["reviews"] });
  }

  function edit(r: ReviewRow) {
    setDraft({
      id: r.id,
      title: r.title,
      url: r.url ?? "",
      teacher_id: r.teacher_id ?? "none",
      subject_id: r.subject_id ?? "none",
      grade: r.grade ?? "none",
      system: r.system ?? "none",
      section: r.section ?? "none",
      term: r.term ?? "none",
      year: r.year ?? "none",
      review_type: r.review_type ?? "مراجعة",
      note: r.note ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="space-y-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="space-y-3 rounded-2xl bg-card p-4 shadow-card"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold">
            {draft.id ? "✏️ تعديل مراجعة" : "➕ إضافة مراجعة"}
          </h3>
          {draft.id && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(EMPTY)}>
              إلغاء التعديل
            </Button>
          )}
        </div>
        <Input
          placeholder="عنوان المراجعة"
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
        />
        <Input
          placeholder="رابط الفيديو (يوتيوب)"
          dir="ltr"
          value={draft.url}
          onChange={(e) => setDraft({ ...draft, url: e.target.value })}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Select
            value={draft.teacher_id}
            onValueChange={(v) => setDraft({ ...draft, teacher_id: v })}
          >
            <SelectTrigger>
              <SelectValue placeholder="المدرس" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">من غير مدرس</SelectItem>
              {(teachers.data ?? []).map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name} — {t.subject}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={draft.subject_id}
            onValueChange={(v) => setDraft({ ...draft, subject_id: v })}
          >
            <SelectTrigger>
              <SelectValue placeholder="المادة" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">من غير مادة</SelectItem>
              {(subjects.data ?? []).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={draft.grade}
            onValueChange={(g) => {
              const allowed = bookTypesForGrade(g === "none" ? null : g);
              setDraft({
                ...draft,
                grade: g,
                system: allowed.includes(draft.system) ? draft.system : allowed[0],
              });
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="الصف" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">من غير صف</SelectItem>
              {GRADES.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={draft.system}
            onValueChange={(v) => setDraft({ ...draft, system: v })}
          >
            <SelectTrigger>
              <SelectValue placeholder="النظام" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">من غير نظام</SelectItem>
              {SYSTEMS.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={draft.section}
            onValueChange={(v) => setDraft({ ...draft, section: v })}
          >
            <SelectTrigger>
              <SelectValue placeholder="المسار / الشعبة" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">من غير مسار</SelectItem>
              {sectionsForType(draft.system).map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={draft.term} onValueChange={(v) => setDraft({ ...draft, term: v })}>
            <SelectTrigger>
              <SelectValue placeholder="الترم" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">من غير ترم</SelectItem>
              {TERMS.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={draft.year} onValueChange={(v) => setDraft({ ...draft, year: v })}>
            <SelectTrigger>
              <SelectValue placeholder="السنة الدراسية" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">من غير سنة</SelectItem>
              {YEARS.map((y) => (
                <SelectItem key={y} value={y}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={draft.review_type}
            onValueChange={(v) => setDraft({ ...draft, review_type: v })}
          >
            <SelectTrigger>
              <SelectValue placeholder="نوع المراجعة" />
            </SelectTrigger>
            <SelectContent>
              {REVIEW_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Textarea
          placeholder="ملاحظة (اختياري)"
          value={draft.note}
          onChange={(e) => setDraft({ ...draft, note: e.target.value })}
        />
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "جاري الحفظ…" : draft.id ? "حفظ التعديل" : "إضافة المراجعة"}
        </Button>
      </form>

      <div className="relative">
        <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="ابحث في المراجعات…"
          className="pr-9"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <p className="text-xs font-bold text-muted-foreground">
        {reviews.data?.length ?? 0} مراجعة إجمالًا
        {q.trim() ? ` — ظاهر ${shown.length} نتيجة بحث` : ` — ظاهر أول ${shown.length}`}
      </p>

      <div className="space-y-2">
        {reviews.isLoading && <p className="text-sm text-muted-foreground">بنجيب المراجعات…</p>}
        {shown.map((r) => (
          <div key={r.id} className="rounded-xl bg-card p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-bold">{r.title}</p>
                <p className="text-xs text-muted-foreground">
                  {teacherName.get(r.teacher_id ?? "") ?? "من غير مدرس"} •{" "}
                  {subjectName.get(r.subject_id ?? "") ?? "من غير مادة"}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-muted-foreground">
                  {[r.grade, r.system, r.section, r.term, r.year, r.review_type]
                    .filter(Boolean)
                    .join(" • ") || "من غير تصنيف"}
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-1">
                <Button size="sm" variant="secondary" onClick={() => edit(r)}>
                  تعديل
                </Button>
                {r.url && (
                  <Button asChild size="sm" variant="outline">
                    <a href={r.url} target="_blank" rel="noreferrer">
                      فتح
                    </a>
                  </Button>
                )}
                <Button size="sm" variant="destructive" onClick={() => void remove(r)}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** إحصائيات المكتبة: الإجمالي، لكل صف، لكل مادة، لكل مسار، ولكل نوع. */
export function BooksStats({
  books,
}: {
  books: Array<{
    grade: string | null;
    book_type: string | null;
    section: string | null;
    subject: string | null;
    material_type: string | null;
    file_url: string | null;
    pages: number | null;
  }>;
}) {
  const total = books.length;
  const count = (pick: (b: (typeof books)[number]) => string | null) => {
    const m = new Map<string, number>();
    for (const b of books) {
      const k = pick(b)?.trim() || "غير محدد";
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const withFile = books.filter((b) => b.file_url).length;
  const withPages = books.filter((b) => (b.pages ?? 0) > 0).length;

  const block = (title: string, rows: Array<[string, number]>) => (
    <div className="rounded-xl bg-surface p-3">
      <p className="mb-1 text-xs font-extrabold text-muted-foreground">{title}</p>
      <div className="space-y-0.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate">{k}</span>
            <span className="shrink-0 font-bold">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
      <div className="flex items-baseline justify-between">
        <h3 className="font-extrabold">📊 إحصائيات المكتبة</h3>
        <span className="text-sm font-bold text-muted-foreground">{total} كتاب</span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {block("لكل صف", count((b) => b.grade))}
        {block("لكل نظام", count((b) => b.book_type))}
        {block("لكل مسار", count((b) => b.section))}
        {block("لكل نوع مادة", count((b) => b.material_type))}
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="max-h-64 overflow-y-auto">
          {block("لكل مادة", count((b) => b.subject))}
        </div>
        <div className="space-y-2">
          {block("حالة الملفات", [
            ["عليه ملف PDF", withFile],
            ["من غير ملف", total - withFile],
            ["محدد له عدد صفحات", withPages],
            ["لسه من غير عدد صفحات", total - withPages],
          ])}
          {block("الغلاف / اللوجو", [
            ["عليه غلاف", 0],
            ["لسه من غير غلاف", total],
          ])}
          <p className="px-1 text-[11px] text-muted-foreground">
            مفيش حقل «غلاف/لوجو» للكتاب في قاعدة البيانات لحد دلوقتي — لو عايزه أضيفه وأرفع صور الأغلفة.
          </p>
        </div>
      </div>
    </div>
  );
}
