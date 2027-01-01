import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Download, BookOpen, HardDrive, CheckCircle2, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { PublicLibrary } from "@/components/PublicPages";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { countBookDownload } from "@/lib/book-stats";
import { getPlatformFileUrl } from "@/lib/api/storage.functions";
import { useAuth } from "@/hooks/use-auth";
import { fetchAllRows } from "@/lib/fetch-all";
import { isBookSaved, saveBook } from "@/lib/offline-books";
import { useDesignTheme } from "@/lib/design-theme";
import { studentNote } from "@/lib/book-note";
import { useSavedBooks } from "@/hooks/use-saved-books";
import { cacheLoadedAssets } from "@/lib/pwa-cache";
import { BOOK_TYPES, GRADES } from "@/lib/consts";
import { TRACKS } from "@/lib/tracks";
import { MATCH_THRESHOLD, nearestMatches, scoreRow } from "@/lib/arabic-search";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const SECONDARY_GRADES = GRADES;
// الشعب/المسارات جوه كل نظام دراسي (من lib/tracks.ts)
const COMMON_SECTION = "كل المسارات";
// قسم الأبحاث والمشروعات: مش مسار دراسي، وبيخص كل الطلبة — بيظهر مع أي مسار
const RESEARCH_SECTION = "أبحاث ومشروعات البكالوريا";
const SECTIONS = [COMMON_SECTION, ...TRACKS.flatMap((t) => t.paths.map((p) => p.name))];
const TERMS = ["الترم الأول", "الترم الثاني", "العام الدراسي كامل"] as const;
// نوع الملف: كتاب دراسي، ولا مواد مساعدة من الوزارة
const MATERIAL_TYPES = [
  "كتاب",
  "تقييمات الوزارة",
  "حلول التقييمات",
  "مواصفات امتحانية",
  "تقييمات أسبوعية",
  "مراجعة",
  "ملخص",
  "تقييمات",
] as const;


export default function Library({
  initialType,
  initialBooks,
}: {
  initialType?: string;
  initialBooks?: any[];
}) {
  const { user, loading: authLoading } = useAuth();
  if (!authLoading && !user) return <PublicLibrary />;
  const { profile } = useAuth();
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState("all");
  const [bookType, setBookType] = useState("all");
  const [section, setSection] = useState("all");
  const [subjectId, setSubjectId] = useState("all");
  const { design } = useDesignTheme();
  const [allSubjects, setAllSubjects] = useState(false);
  const [subjectSheet, setSubjectSheet] = useState(false);
  const [term, setTerm] = useState("all");
  const [materialType, setMaterialType] = useState(initialType || "all");
  const PAGE_SIZE = 30;
  const [shown, setShown] = useState(PAGE_SIZE);

  // نسخة محفوظة من قائمة الكتب عشان المكتبة تفتح من غير نت زي أي تطبيق متثبت.
  const cachedBooks = useMemo<any[] | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem("mansitk_library_cache_v1");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed?.rows) ? parsed.rows : null;
    } catch {
      return null;
    }
  }, []);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["books"],
    initialData: cachedBooks ?? (initialBooks && initialBooks.length ? initialBooks : undefined),
    // البيانات الجاية من السيرفر أول رسم بس — لازم نجيب القايمة الكاملة فورًا
    // بعد الترطيب، وإلا الفلاتر الافتراضية من البروفايل تفضل شغالة على ناقص حقول.
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const rows = await fetchAllRows<any>(() =>
        supabase
          .from("books")
          .select(
            "id, title, subject, grade, term, material_type, note, slug, pages, view_count, download_count, book_type, section, subject_id, created_at, file_url",
          )
          .order("view_count", { ascending: false })
          .order("download_count", { ascending: false })
          .order("created_at", { ascending: false }),
      );
      try {
        window.localStorage.setItem(
          "mansitk_library_cache_v1",
          JSON.stringify({ at: Date.now(), rows }),
        );
      } catch {
        // المساحة اتملّت أو التخزين مقفول — مش مشكلة، الكتب هتتحمّل من النت
      }
      return rows;
    },
  });

  const { data: subjectRows } = useQuery({
    queryKey: ["subjects"],
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("subjects")
        .select("id, name")
        .order("name");
      if (error) throw error;
      return rows;
    },
  });
  // الفلاتر الافتراضية من بروفايل الطالب: الصف والمسار ونوع الشهادة.
  // بتتطبق مرة واحدة أول ما البروفايل يوصل، وبعدها المستخدم حر.
  const defaultsApplied = useRef(false);
  useEffect(() => {
    if (defaultsApplied.current || !profile) return;
    defaultsApplied.current = true;
    // بنطبّق القيم بس لو فعلاً من القوايم المعروفة — أي قيمة قديمة/غريبة (زي «مشرف»)
    // كانت بتخلي المكتبة فاضية تمامًا.
    if (profile.grade && (GRADES as readonly string[]).includes(profile.grade)) setGrade(profile.grade);
    if (profile.track && (BOOK_TYPES as readonly string[]).includes(profile.track)) setBookType(profile.track);
    if (profile.study_path && SECTIONS.includes(profile.study_path)) setSection(profile.study_path);
  }, [profile]);

  // أي تغيير في فلتر أو بحث يرجّع العرض التدريجي لأول صفحة
  useEffect(() => {
    setShown(PAGE_SIZE);
  }, [q, grade, bookType, section, subjectId, term, materialType]);

  const hasActiveFilters =
    grade !== "all" ||
    bookType !== "all" ||
    section !== "all" ||
    subjectId !== "all" ||
    term !== "all" ||
    materialType !== "all";

  const resetFilters = () => {
    setGrade("all");
    setBookType("all");
    setSection("all");
    setSubjectId("all");
    setTerm("all");
    setMaterialType("all");
    setQ("");
  };

  const subjectMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of subjectRows ?? []) if (s.id) m.set(s.id, s.name);
    return m;
  }, [subjectRows]);

  const subjectName = (id: string | null) => (id ? subjectMap.get(id) ?? null : null);

  const query = q.trim();

  const books = useMemo(() => {
    const scored = (data ?? []).map((b) => {
      const sName = subjectName(b.subject_id) || b.subject || "";
      return {
        b,
        score: query ? scoreRow(query, [b.title, sName, b.material_type, b.note]) : 0,
      };
    });
    const filtered = scored
    .filter(({ b }) => {
      if (materialType !== "all" && (b.material_type ?? "كتاب") !== materialType) return false;
      if (bookType !== "all" && b.book_type !== bookType) return false;
      // الكتب المشتركة بين كل المسارات بتفضل ظاهرة مع أي مسار
      // نفس قاعدة الصف: الكتب اللي لسه من غير مسار بتفضل ظاهرة مع أي مسار
      if (
        section !== "all" &&
        b.section !== section &&
        b.section !== COMMON_SECTION &&
        b.section !== RESEARCH_SECTION &&
        b.section !== null
      )
        return false;
      if (term !== "all" && b.term !== term) return false;
      if (subjectId !== "all" && b.subject_id !== subjectId) return false;
      // الكتب اللي لسه من غير صف بتفضل ظاهرة مع أي صف عشان ما تختفيش
      if (grade !== "all" && b.grade !== grade && b.grade !== null) return false;
      return true;
    });

    if (!query) return filtered.map(({ b }) => b);
    const exact = filtered.filter(({ score }) => score >= MATCH_THRESHOLD);
    if (exact.length) return exact.sort((x, y) => y.score - x.score).map(({ b }) => b);
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, query, materialType, bookType, section, term, subjectId, grade, subjectMap]);

  // مفيش نتيجة مطابقة؟ بنعرض أقرب الحاجات شبه اللي اتكتب بدل «مفيش نتايج»
  const nearBooks = useMemo(() => {
    const query = q.trim();
    if (!query || books.length) return [] as typeof books;
    const pool = (data ?? []).filter((b) => {
      if (materialType !== "all" && (b.material_type ?? "كتاب") !== materialType) return false;
      if (bookType !== "all" && b.book_type !== bookType) return false;
      if (
        section !== "all" &&
        b.section !== section &&
        b.section !== COMMON_SECTION &&
        b.section !== RESEARCH_SECTION &&
        b.section !== null
      )
        return false;
      if (term !== "all" && b.term !== term) return false;
      if (subjectId !== "all" && b.subject_id !== subjectId) return false;
      if (grade !== "all" && b.grade !== grade && b.grade !== null) return false;
      return true;
    });
    return nearestMatches(query, pool, (b) => [
      b.title,
      subjectName(b.subject_id) || b.subject,
      b.material_type,
      b.note,
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, q, books.length, materialType, bookType, section, term, subjectId, grade, subjectMap]);

  const listBooks = books.length ? books : nearBooks;
  const showingNear = !books.length && nearBooks.length > 0;

  const visibleBooks = useMemo(() => listBooks.slice(0, shown), [listBooks, shown]);

  async function download(path: string, title: string, bookId: string) {
    const { url } = await getPlatformFileUrl({
      data: { key: path, expiresInSeconds: 60 * 60 * 12, downloadName: `${title.slice(0, 150)}.pdf` },
    }).catch(() => ({ url: "" }));
    if (!url) {
      toast.error("تعذّر تحميل الملف");
      return;
    }
    // رابط مباشر — يشتغل مع أي حجم كتاب بدون تحميله في الذاكرة
    const a = document.createElement("a");
    a.href = url;
    a.rel = "noreferrer";
    a.click();
    void countBookDownload(bookId);
  }

  // الكتب المحفوظة على الجهاز (تفتح أوفلاين) — الحالة بتتقرأ من الملفات نفسها
  const { ids: savedIds, isSaved, refresh: refreshSaved } = useSavedBooks();
  const [savingId, setSavingId] = useState<string | null>(null);

  async function saveOffline(path: string, title: string, bookId: string) {
    if (isSaved(bookId)) {
      toast.success("الكتاب ده محفوظ عندك بالفعل");
      return;
    }
    setSavingId(bookId);
    const t = toast.loading("بننزّل الكتاب على جهازك…");
    try {
      const { url } = await getPlatformFileUrl({
        data: { key: path, expiresInSeconds: 60 * 60 },
      });
      if (!url) throw new Error("no url");
      await saveBook(bookId, title, url, (loaded, total) => {
        if (total) toast.loading(`بننزّل ${Math.round((loaded / total) * 100)}%`, { id: t });
      });
      const ok = await isBookSaved(bookId);
      if (ok) await refreshSaved();
      // بنحمّل كود القارئ بدري عشان يبقى متخزّن ويشتغل أوفلاين
      void import("@/routes/_authenticated/read.$bookId").catch(() => undefined);
      void import("pdfjs-dist").catch(() => undefined);
      // نخزّن كل ملفات التطبيق اللي اتحمّلت (كود القارئ + مكتبة الـPDF) في الكاش
      cacheLoadedAssets(["/pdf.worker.min.mjs"]);
      toast.success("الكتاب بقى على جهازك — يفتح من غير نت", { id: t });
    } catch (e) {
      console.error("save offline failed", e);
      toast.error("تعذّر حفظ الكتاب على الجهاز", { id: t });
    } finally {
      setSavingId(null);
    }
  }


  return (
    <AppShell>
      {design === "g4" ? (
        <div className="g4 -mx-4 md:-mx-6 lg:-mx-8">
        <div className="mx-auto max-w-5xl px-4 pb-28 pt-6 md:px-6 lg:px-8">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h1 className="g4-title">المكتبة</h1>
              <p className="g4-small">
                {(data ?? []).length ? `${(data ?? []).length} كتاب وملف` : "كتب وملفات المنصة"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/research" className="g4-btn g4-btn--ghost px-3 py-2 text-[12px]">
                <FileText className="size-4" /> الأبحاث
              </Link>
              <Link to="/offline" className="g4-btn g4-btn--ghost px-3 py-2 text-[12px]">
                <HardDrive className="size-4" /> اللي حمّلته
              </Link>
            </div>
          </div>
          <div className="relative mb-3">
            <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#6b5a4b]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ابحث باسم الكتاب أو المادة…"
              className="h-12 w-full rounded-xl bg-[#fbf4e8] pr-9 pl-3 text-sm font-semibold text-[#2a2018] shadow-[0_2px_0_rgba(42,32,24,.12)] outline-none placeholder:font-medium placeholder:text-[#8b7a68]"
            />
          </div>
          <div className="mb-3 flex items-center gap-2">
            <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none]">
              {(subjectRows ?? []).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSubjectId(sub.id)}
                  className={subjectId === sub.id ? "g4-chip g4-chip--on shrink-0" : "g4-chip shrink-0"}
                >
                  {sub.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSubjectId("all")}
              className={subjectId === "all" ? "g4-chip g4-chip--on shrink-0" : "g4-chip shrink-0"}
            >
              الكل
            </button>
            <button
              type="button"
              onClick={() => setSubjectSheet(true)}
              aria-label="كل المواد"
              className="g4-chip g4-chip--ghost shrink-0"
            >
              ☰
            </button>
          </div>

      <div className="g4-card mb-4 grid grid-cols-2 gap-2 p-2.5 sm:grid-cols-3 lg:grid-cols-5">
        <Select value={grade} onValueChange={setGrade}>
          <SelectTrigger>
            <SelectValue placeholder="الصف" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الصفوف</SelectItem>
            {SECONDARY_GRADES.map((g) => (
              <SelectItem key={g} value={g}>
                {g}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={bookType} onValueChange={setBookType}>
          <SelectTrigger>
            <SelectValue placeholder="النوع" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الأنواع</SelectItem>
            {BOOK_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={section} onValueChange={setSection}>
          <SelectTrigger>
            <SelectValue placeholder="الشعبة / المسار" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الشعب</SelectItem>
            {SECTIONS.map((sec) => (
              <SelectItem key={sec} value={sec}>
                {sec}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={term} onValueChange={setTerm}>
          <SelectTrigger>
            <SelectValue placeholder="الترم" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الترمات</SelectItem>
            {TERMS.map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={materialType} onValueChange={setMaterialType}>
          <SelectTrigger>
            <SelectValue placeholder="نوع الملف" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الملفات</SelectItem>
            {MATERIAL_TYPES.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {subjectSheet && (
        <div
          className="fixed inset-0 z-[95] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
          onClick={() => setSubjectSheet(false)}
          role="dialog"
          aria-label="كل المواد"
        >
          <div
            className="max-h-[75vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#fbf4e8] p-4 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[15px] font-extrabold text-[#2a2018]">اختار المادة</p>
              <button
                type="button"
                onClick={() => setSubjectSheet(false)}
                className="rounded-full px-3 py-1 text-[13px] font-bold text-[#a63d22]"
              >
                إغلاق
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setSubjectId("all");
                  setSubjectSheet(false);
                }}
                className={subjectId === "all" ? "g4-chip g4-chip--on" : "g4-chip"}
              >
                كل المواد
              </button>
              {(subjectRows ?? []).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setSubjectId(sub.id);
                    setSubjectSheet(false);
                  }}
                  className={subjectId === sub.id ? "g4-chip g4-chip--on" : "g4-chip"}
                >
                  {sub.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {isError ? (
        <p className="mb-3 rounded-xl bg-surface px-3 py-2 text-center text-xs text-muted-foreground">
          مفيش اتصال بالإنترنت دلوقتي — دي آخر نسخة محفوظة من المكتبة. الكتب اللي حفظتها بتفتح عادي.
        </p>
      ) : null}
      {isLoading && typeof navigator !== "undefined" && navigator.onLine === false ? (
        <div className="rounded-2xl bg-card p-5 text-center shadow-card">
          <p className="text-sm font-bold">مفيش نت دلوقتي</p>
          <p className="mt-1 text-xs leading-6 text-muted-foreground">
            قائمة المكتبة بتيجي من السيرفر، فمش متاحة من غير إنترنت. الكتب اللي حمّلتها على
            جهازك بتفتح عادي.
          </p>
          <a
            href="/offline"
            className="mt-3 inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
          >
            اللي حمّلته
          </a>
        </div>
      ) : isLoading ? (
        <div className="space-y-3" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-start gap-3">
                <div className="mt-1 size-6 shrink-0 rounded-md bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : listBooks.length === 0 ? (
        hasActiveFilters ? (
          <div className="rounded-2xl bg-card p-5 text-center shadow-card">
            <p className="text-sm font-bold">مفيش كتب مطابقة للفلاتر دي</p>
            <p className="mt-1 text-xs text-muted-foreground">
              جرّب تشيل الفلاتر أو تعرض كل الكتب.
            </p>
            <Button className="mt-3" variant="secondary" onClick={resetFilters}>
              اعرض كل الكتب
            </Button>
          </div>
        ) : (
          <EmptyState text="لا توجد ملفات" />
        )
      ) : (
        <div className="space-y-5">
          {showingNear && (
            <p className="mb-2 rounded-xl bg-card px-3 py-2 text-xs font-bold text-muted-foreground shadow-card">
              مفيش نتايج مطابقة لـ«{q.trim()}» — دي أقرب حاجة لقيناها.
            </p>
          )}
          {visibleBooks.map((b) => (
            <div key={b.id} className="g4-card g4-tab relative p-4">
              <div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[15px] font-extrabold leading-snug text-[#2a2018]">{b.title}</p>
                    {b.material_type && b.material_type !== "كتاب" && (
                      <span
                        className={
                          b.material_type === "حلول التقييمات"
                            ? "rounded-full bg-success/20 px-2 py-0.5 text-[11px] font-bold text-success"
                            : "rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary"
                        }
                      >
                        {b.material_type}
                      </span>
                    )}
                  </div>
                  {studentNote(b.note) && (
                    <p className="mt-1 text-[11px] font-bold text-warning">⚠️ {studentNote(b.note)}</p>
                  )}
                  <p className="g4-small">
                    {[subjectName(b.subject_id) || b.subject, b.grade, b.section, b.term]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Link
                  to="/read/$bookId"
                  params={{ bookId: b.id }}
                  className="g4-btn text-[13px]"
                >
                  <BookOpen className="size-4" /> قراءة
                </Link>
                <button
                  type="button"
                  className="g4-btn g4-btn--ghost text-[13px]"
                  onClick={() => download(b.file_url, b.title, b.id)}
                >
                  <Download className="size-4" /> تحميل
                </button>
                <button
                  type="button"
                  className="g4-btn g4-btn--ghost text-[13px]"
                  disabled={savingId === b.id}
                  onClick={() => void saveOffline(b.file_url, b.title, b.id)}
                >
                  {savedIds.includes(b.id) ? (
                    <>
                      <CheckCircle2 className="size-4 text-[#1d5557]" /> محفوظ
                    </>
                  ) : (
                    <>
                      <HardDrive className="size-4" /> حفظ
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
          {books.length > shown && (
            <button
              type="button"
              className="g4-btn g4-btn--ghost w-full"
              onClick={() => setShown((n) => n + PAGE_SIZE)}
            >
              اعرض المزيد ({books.length - shown} كتاب فاضل)
            </button>
          )}
        </div>
      )}
        </div>
      </div>
      ) : (
      <>
      <div className="mb-1 flex items-center justify-between gap-2">
        <SectionTitle icon="📚" title="مكتبة الملفات" />
        <div className="flex items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link to="/research">
              <FileText className="size-4" /> الأبحاث
            </Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link to="/offline">
              <HardDrive className="size-4" /> اللي حمّلته
            </Link>
          </Button>
        </div>
      </div>
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="ابحث باسم الكتاب أو المادة..."
        className="mb-3"
      />

      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <Select value={grade} onValueChange={setGrade}>
          <SelectTrigger>
            <SelectValue placeholder="الصف" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الصفوف</SelectItem>
            {SECONDARY_GRADES.map((g) => (
              <SelectItem key={g} value={g}>
                {g}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={bookType} onValueChange={setBookType}>
          <SelectTrigger>
            <SelectValue placeholder="النوع" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الأنواع</SelectItem>
            {BOOK_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={section} onValueChange={setSection}>
          <SelectTrigger>
            <SelectValue placeholder="الشعبة / المسار" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الشعب</SelectItem>
            {SECTIONS.map((sec) => (
              <SelectItem key={sec} value={sec}>
                {sec}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={subjectId} onValueChange={setSubjectId}>
          <SelectTrigger>
            <SelectValue placeholder="المادة" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل المواد</SelectItem>
            {(subjectRows ?? []).map((sub) => (
              <SelectItem key={sub.id} value={sub.id}>
                {sub.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={term} onValueChange={setTerm}>
          <SelectTrigger>
            <SelectValue placeholder="الترم" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الترمات</SelectItem>
            {TERMS.map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={materialType} onValueChange={setMaterialType}>
          <SelectTrigger>
            <SelectValue placeholder="نوع الملف" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الملفات</SelectItem>
            {MATERIAL_TYPES.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {isError ? (
        <p className="mb-3 rounded-xl bg-surface px-3 py-2 text-center text-xs text-muted-foreground">
          مفيش اتصال بالإنترنت دلوقتي — دي آخر نسخة محفوظة من المكتبة. الكتب اللي حفظتها بتفتح عادي.
        </p>
      ) : null}
      {isLoading && typeof navigator !== "undefined" && navigator.onLine === false ? (
        <div className="rounded-2xl bg-card p-5 text-center shadow-card">
          <p className="text-sm font-bold">مفيش نت دلوقتي</p>
          <p className="mt-1 text-xs leading-6 text-muted-foreground">
            قائمة المكتبة بتيجي من السيرفر، فمش متاحة من غير إنترنت. الكتب اللي حمّلتها على
            جهازك بتفتح عادي.
          </p>
          <a
            href="/offline"
            className="mt-3 inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
          >
            اللي حمّلته
          </a>
        </div>
      ) : isLoading ? (
        <div className="space-y-3" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-start gap-3">
                <div className="mt-1 size-6 shrink-0 rounded-md bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : listBooks.length === 0 ? (
        hasActiveFilters ? (
          <div className="rounded-2xl bg-card p-5 text-center shadow-card">
            <p className="text-sm font-bold">مفيش كتب مطابقة للفلاتر دي</p>
            <p className="mt-1 text-xs text-muted-foreground">
              جرّب تشيل الفلاتر أو تعرض كل الكتب.
            </p>
            <Button className="mt-3" variant="secondary" onClick={resetFilters}>
              اعرض كل الكتب
            </Button>
          </div>
        ) : (
          <EmptyState text="لا توجد ملفات" />
        )
      ) : (
        <div className="space-y-3">
          {showingNear && (
            <p className="mb-2 rounded-xl bg-card px-3 py-2 text-xs font-bold text-muted-foreground shadow-card">
              مفيش نتايج مطابقة لـ«{q.trim()}» — دي أقرب حاجة لقيناها.
            </p>
          )}
          {visibleBooks.map((b) => (
            <div key={b.id} className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-start gap-3">
                <FileText className="mt-1 size-6 text-primary" />
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold">{b.title}</p>
                    {b.material_type && b.material_type !== "كتاب" && (
                      <span
                        className={
                          b.material_type === "حلول التقييمات"
                            ? "rounded-full bg-success/20 px-2 py-0.5 text-[11px] font-bold text-success"
                            : "rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary"
                        }
                      >
                        {b.material_type}
                      </span>
                    )}
                  </div>
                  {studentNote(b.note) && (
                    <p className="mt-1 text-[11px] font-bold text-warning">⚠️ {studentNote(b.note)}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {[subjectName(b.subject_id) || b.subject, b.grade, b.section, b.term]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Button asChild>
                  <Link to="/read/$bookId" params={{ bookId: b.id }}>
                    <BookOpen className="size-4" /> قراءة
                  </Link>
                </Button>
                <Button variant="secondary" onClick={() => download(b.file_url, b.title, b.id)}>
                  <Download className="size-4" /> تحميل
                </Button>
                <Button
                  variant={savedIds.includes(b.id) ? "ghost" : "secondary"}
                  disabled={savingId === b.id}
                  onClick={() => void saveOffline(b.file_url, b.title, b.id)}
                >
                  {savedIds.includes(b.id) ? (
                    <>
                      <CheckCircle2 className="size-4 text-success" /> محفوظ
                    </>
                  ) : (
                    <>
                      <HardDrive className="size-4" /> حفظ
                    </>
                  )}
                </Button>
              </div>
            </div>
          ))}
          {books.length > shown && (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => setShown((n) => n + PAGE_SIZE)}
            >
              اعرض المزيد ({books.length - shown} كتاب فاضل)
            </Button>
          )}
        </div>
      )}
      </>
      )}
    </AppShell>
  );
}

