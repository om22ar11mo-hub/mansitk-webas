import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { FileText, Download, BookOpen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState, SectionTitle } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { countBookDownload } from "@/lib/book-stats";
import { getPlatformFileUrl } from "@/lib/api/storage.functions";
import { useAuth } from "@/hooks/use-auth";
import { GRADES } from "@/lib/consts";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const BOOK_TYPES = ["عام", "بكالوريا", "أزهر"] as const;
const SECONDARY_GRADES = GRADES.slice(9);

export const Route = createFileRoute("/_authenticated/library")({
  head: () => ({
    meta: [
      { title: "مكتبة الملفات | منصتك" },
      { name: "description", content: "حمّل كتب ومذكرات PDF لكل المواد من مكتبة منصتك." },
      { property: "og:title", content: "مكتبة الملفات | منصتك" },
      { property: "og:description", content: "مكتبة كتب ومذكرات PDF للطلاب." },
    ],
  }),
  component: Library,
});

function Library() {
  const { profile } = useAuth();
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState("all");
  const [bookType, setBookType] = useState("all");
  const [subject, setSubject] = useState("all");

  // فلتر افتراضي بصف الطالب اللي اختاره في بياناته
  useEffect(() => {
    if (profile?.grade) setGrade(profile.grade);
  }, [profile?.grade]);
  const { data, isLoading } = useQuery({
    queryKey: ["books"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("books")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const subjects = [...new Set((data ?? []).map((b) => b.subject).filter(Boolean))].sort();

  const books = (data ?? []).filter((b) => {
    if (q.trim() && !`${b.title} ${b.subject}`.includes(q.trim())) return false;
    if (bookType !== "all" && b.book_type !== bookType) return false;
    if (subject !== "all" && b.subject !== subject) return false;
    // الكتب اللي لسه من غير صف بتفضل ظاهرة مع أي صف عشان ما تختفيش
    if (grade !== "all" && b.grade !== grade && b.grade !== null) return false;
    return true;
  });

  async function download(path: string, title: string, bookId: string) {
    const { url } = await getPlatformFileUrl({
      data: { key: path, expiresInSeconds: 60 * 60 * 12, downloadName: `${title}.pdf` },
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


  return (
    <AppShell>
      <SectionTitle icon="📚" title="مكتبة الملفات" />
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="ابحث باسم الكتاب أو المادة..."
        className="mb-3"
      />

      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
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

        <Select value={subject} onValueChange={setSubject}>
          <SelectTrigger>
            <SelectValue placeholder="المادة" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل المواد</SelectItem>
            {subjects.map((sub) => (
              <SelectItem key={sub} value={sub}>
                {sub}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {isLoading ? (
        <p className="text-center text-sm text-muted-foreground">جاري التحميل...</p>
      ) : books.length === 0 ? (
        <EmptyState text="لا توجد ملفات" />
      ) : (
        <div className="space-y-3">
          {books.map((b) => (
            <div key={b.id} className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-start gap-3">
                <FileText className="mt-1 size-6 text-primary" />
                <div className="flex-1">
                  <p className="font-bold">{b.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {b.subject}
                    {b.book_type && b.book_type !== "عام" ? ` · ${b.book_type}` : ""}
                    {b.grade ? ` · ${b.grade}` : ""}
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button asChild>
                  <Link to="/read/$bookId" params={{ bookId: b.id }}>
                    <BookOpen className="size-4" /> قراءة
                  </Link>
                </Button>
                <Button variant="secondary" onClick={() => download(b.file_url, b.title, b.id)}>
                  <Download className="size-4" /> تحميل
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}

