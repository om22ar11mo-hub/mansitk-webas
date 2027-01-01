// صفحة المراجعات: كروت فيديو مع فلترة بالصف والمادة والمسار والترم (زي فلاتر المكتبة).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { PlayCircle, Search, Star, X, Youtube } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { GRADES } from "@/lib/consts";
import { MATCH_THRESHOLD, scoreRow } from "@/lib/arabic-search";
import { TRACKS } from "@/lib/tracks";
import { cn } from "@/lib/utils";
import { LazyAvatar } from "@/components/LazyAvatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const SECONDARY_GRADES = GRADES;

const COMMON_SECTION = "كل المسارات";
const SECTIONS = [COMMON_SECTION, ...TRACKS.flatMap((t) => t.paths.map((p) => p.name))];
const TERMS = ["الترم الأول", "الترم الثاني", "العام الدراسي كامل"] as const;

export const Route = createFileRoute("/_authenticated/reviews")({
  head: () => ({
    meta: [
      { title: "المراجعات | منصتك" },
      { name: "description", content: "كل مراجعات وفيديوهات المدرسين مصنّفة بالصف والمادة والمسار والترم." },
      { property: "og:title", content: "المراجعات | منصتك" },
      { property: "og:description", content: "شاهد مراجعات المدرسين وملفاتها في مكان واحد." },
    ],
  }),
  component: ReviewsPage,
});

function ReviewsPage() {
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState("all");
  const [subjectId, setSubjectId] = useState("all");
  const [section, setSection] = useState("all");
  const [term, setTerm] = useState("all");
  const [system, setSystem] = useState("all");
  const [year, setYear] = useState("all");
  const [teacherId, setTeacherId] = useState("all");
  const listRef = useRef<HTMLDivElement | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["reviews"],
    queryFn: async () => {
      const [videosResult, subjectsResult, courseLessons] = await Promise.all([
        supabase
          .from("videos")
          .select("id, title, kind, url, grade, section, term, subject_id, system, year, review_type, note, created_at, teacher_id, subjects(name), youtube_links(id, name, subject, icon_url)")
          .order("created_at", { ascending: false }),
        supabase.from("subjects").select("id, name").order("name"),
        fetchAllRows<{ video_id: string }>(() => supabase.from("course_videos").select("video_id")),
      ]);
      if (videosResult.error) throw videosResult.error;
      if (subjectsResult.error) throw subjectsResult.error;
      // دروس الكورسات بتظهر جوه صفحة الكورس، مش في قايمة المراجعات
      const lessonIds = new Set((courseLessons ?? []).map((row) => row.video_id));
      return {
        videos: (videosResult.data ?? []).filter((v) => !lessonIds.has(v.id)),
        subjects: subjectsResult.data ?? [],
      };
    },
  });

  const subjectName = (id: string | null) =>
    (data?.subjects ?? []).find((s) => s.id === id)?.name ?? null;

  const videos = useMemo(() => {
    const query = q.trim();
    const withScore = (data?.videos ?? []).map((v: any) => {
      const sName = subjectName(v.subject_id) || v.youtube_links?.subject || "";
      const tName = v.youtube_links?.name ?? "";
      return { v, sName, tName, score: query ? scoreRow(query, [v.title, sName, tName]) : 0 };
    });
    return withScore
      .filter(({ v, score }) => {
      if (query && score < MATCH_THRESHOLD) return false;
      if (teacherId !== "all" && v.teacher_id !== teacherId) return false;
      if (grade !== "all" && v.grade !== grade && v.grade !== null) return false;
      if (subjectId !== "all" && v.subject_id !== subjectId) return false;
      if (section !== "all" && v.section !== section && v.section !== COMMON_SECTION) return false;
      if (term !== "all" && v.term !== term) return false;
      if (system !== "all" && v.system !== system) return false;
      if (year === "أقدم") {
        if (!v.year || v.year >= "2026/2027") return false;
      } else if (year !== "all" && v.year !== year) return false;
      return true;
      })
      .sort((a, b) => (query ? b.score - a.score : 0))
      .map(({ v }) => v);
  }, [data, q, grade, subjectId, section, term, system, year, teacherId]);

  // أشهر المدرسين: أكتر اللي عندهم مراجعات على المنصة فعلًا
  const topTeachers = useMemo(() => {
    const acc = new Map<string, { id: string; name: string; subject: string; icon_url: string | null; count: number }>();
    for (const v of (data?.videos ?? []) as any[]) {
      const t = v.youtube_links;
      if (!t?.id || !v.teacher_id) continue;
      const cur = acc.get(t.id);
      if (cur) cur.count += 1;
      else acc.set(t.id, { id: t.id, name: t.name ?? "", subject: t.subject ?? "", icon_url: t.icon_url ?? null, count: 1 });
    }
    return [...acc.values()].sort((a, b) => b.count - a.count).slice(0, 20);
  }, [data]);

  const selectedTeacher = topTeachers.find((t) => t.id === teacherId) ?? null;

  const [shown, setShown] = useState(24);
  const visible = videos.slice(0, shown);

  const hasFilters =
    grade !== "all" ||
    subjectId !== "all" ||
    section !== "all" ||
    term !== "all" ||
    system !== "all" ||
    year !== "all" ||
    teacherId !== "all" ||
    !!q.trim();

  return (
    <AppShell>
      <SectionTitle icon="🎬" title="المراجعات" hint={`${videos.length} مراجعة`} />

      <div className="relative mb-3">
        <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث باسم المراجعة أو المادة أو المدرس..."
          className="h-11 rounded-2xl bg-card pr-10 shadow-card"
        />
        {q && (
          <button
            type="button"
            aria-label="مسح البحث"
            onClick={() => setQ("")}
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {/* شريط المدرسين بيوصل بعد البيانات — بنحجز ارتفاعه (٢٠٨px) عشان ما يزقّش الصفحة */}
      {isLoading && topTeachers.length === 0 && <div className="mb-4 h-[208px]" aria-hidden="true" />}
      {topTeachers.length > 0 && (
        <div className="mb-4">
          <SectionTitle icon="⭐" title="المدرسين الأشهر" hint={`${topTeachers.length} مدرس`} />
          <div className="flex snap-x gap-2 overflow-x-auto pb-2 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {topTeachers.map((t) => {
              const active = teacherId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTeacherId(active ? "all" : t.id);
                    setShown(60);
                    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
                  }}
                  className={cn(
                    "w-[108px] shrink-0 snap-start rounded-2xl bg-card p-3 text-center shadow-card transition",
                    active ? "ring-2 ring-primary" : "hover:-translate-y-0.5",
                  )}
                >
                  <span className="mx-auto flex size-14 items-center justify-center overflow-hidden rounded-full border-2 border-primary/20 bg-primary/10 text-lg font-extrabold text-primary">
                    {t.icon_url ? (
                      <LazyAvatar src={t.icon_url} alt={t.name} />
                    ) : (
                      (t.name?.[0] ?? "؟")
                    )}
                  </span>
                  <p className="mt-2 line-clamp-2 text-[11px] font-bold leading-tight [overflow-wrap:anywhere]" dir="auto">{t.name}</p>
                  <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{t.subject}</p>
                  <span className="mt-1.5 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                    {t.count} مراجعة
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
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

        <Select value={subjectId} onValueChange={setSubjectId}>
          <SelectTrigger>
            <SelectValue placeholder="المادة" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل المواد</SelectItem>
            {(data?.subjects ?? []).map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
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
            {SECTIONS.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={system} onValueChange={setSystem}>
          <SelectTrigger>
            <SelectValue placeholder="النظام" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الأنظمة</SelectItem>
            <SelectItem value="البكالوريا">البكالوريا</SelectItem>
            <SelectItem value="الأزهر">الأزهر</SelectItem>
            <SelectItem value="الثانوية العامة">الثانوية العامة</SelectItem>
            <SelectItem value="غير محدد">غير محدد</SelectItem>
          </SelectContent>
        </Select>

        <Select value={year} onValueChange={setYear}>
          <SelectTrigger>
            <SelectValue placeholder="السنة" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل السنوات</SelectItem>
            <SelectItem value="2026/2027">2026/2027</SelectItem>
            <SelectItem value="أقدم">سنوات أقدم</SelectItem>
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
      </div>

      {isLoading ? (
        // نفس ارتفاع كروت المراجعات الحقيقية (١٧٩px) عشان القايمة ما تزقّش الصفحة لما توصل
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[179px] rounded-2xl bg-card/70" />
          ))}
        </div>
      ) : false ? (
        <p className="text-center text-sm text-muted-foreground">جاري التحميل...</p>
      ) : videos.length === 0 ? (
        hasFilters ? (
          <div className="rounded-2xl bg-card p-5 text-center shadow-card">
            <p className="text-sm font-bold">مفيش مراجعات مطابقة للفلاتر دي</p>
            <Button
              className="mt-3"
              variant="secondary"
              onClick={() => {
                setGrade("all");
                setSubjectId("all");
                setSection("all");
                setTerm("all");
                setSystem("all");
                setYear("all");
                setTeacherId("all");
                setQ("");
              }}
            >
              اعرض كل المراجعات
            </Button>
          </div>
        ) : (
          <EmptyState text="لسه مفيش مراجعات" />
        )
      ) : (
        <div className="space-y-3" ref={listRef}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{videos.length} مراجعة</p>
            {selectedTeacher && (
              <button
                type="button"
                onClick={() => setTeacherId("all")}
                className="flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-[11px] font-bold text-primary"
              >
                {selectedTeacher.name}
                <X className="size-3" />
              </button>
            )}
          </div>
          {visible.map((v: any) => {
            const sName = subjectName(v.subject_id) || v.youtube_links?.subject || "";
            const meta = [sName, v.grade, v.system, v.section, v.term, v.year].filter(Boolean).join(" · ");
            const isYoutube = v.kind === "youtube";
            return (
              <Link
                key={v.id}
                to="/videos/$videoId"
                params={{ videoId: v.id }}
                className="block rounded-2xl bg-card p-4 shadow-card"
              >
                <div className="flex items-start gap-3">
                  {isYoutube ? (
                    <Youtube className="mt-1 size-6 shrink-0 text-primary" />
                  ) : (
                    <PlayCircle className="mt-1 size-6 shrink-0 text-primary" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{v.title}</p>
                    {v.youtube_links?.name && (
                      <p className="text-[11px] font-bold text-primary">{v.youtube_links.name}</p>
                    )}
                    {meta && <p className="mt-1 text-xs text-muted-foreground">{meta}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {v.review_type && (
                        <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
                          {v.review_type}
                        </span>
                      )}
                      {v.note && (
                        <span className="text-[11px] font-bold text-warning">⚠️ {v.note}</span>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
          {videos.length > shown && (
            <Button variant="secondary" className="w-full" onClick={() => setShown((n) => n + 60)}>
              شوف كمان {Math.min(60, videos.length - shown)} من {videos.length - shown}
            </Button>
          )}
        </div>
      )}
    </AppShell>
  );
}
