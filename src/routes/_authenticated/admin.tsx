import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/PasswordInput";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SignPrototypesAdmin } from "@/components/SignPrototypesAdmin";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addAdminByPhone,
  setAdminAccess,
  listAdmins,
  removeAdmin,
  listStudentAccounts,
  setUserPassword,
  deleteUserAccount,
  listAdminActivity,
  clearChat,
} from "@/lib/admin.functions";
import { logActivity } from "@/lib/activity";
import { startImpersonation } from "@/lib/impersonate.functions";
import { GRADES, SUPPORT_WHATSAPP, SUPER_ADMIN_EMAIL, SUPER_ADMIN_PHONE, bookTypesForGrade } from "@/lib/consts";
import { passwordError } from "@/lib/password";
import { uploadWithProgress, safeFileName } from "@/lib/upload";
import { buildPreviewPdf } from "@/lib/book-preview";
import { getPlatformFileUrl } from "@/lib/api/storage.functions";
import {
  enqueueUpload,
  flushUploads,
  listUploads,
  removeUpload,
  requestBackgroundSync,
  type QueuedUpload,
} from "@/lib/upload-queue";
import { useAutoDraft, clearDraft } from "@/lib/form-draft";
import { saveFileDraft, readFileDraft, clearFileDraft } from "@/lib/file-drafts";
import { deletePlatformFile } from "@/lib/api/storage.functions";

import { humanDuration } from "@/lib/page-names";
import { pageViewStats } from "@/lib/page-views.functions";
import { UploadCloud, Trash2, Eye, Search, PlayCircle, Paperclip, ShieldAlert } from "lucide-react";
import { TRACKS, trackLabel, tracksForGrade, sectionsForType } from "@/lib/tracks";
import { AdminQuizzes, AdminDirectMessages, AdminProgress, AdminAiUsage, AdminAiAssistantBox } from "@/components/AdminExtras";
import { AdminReviews, BooksStats } from "@/components/AdminReviews";
import { AdminStudentExtra } from "@/components/AdminStudentExtra";
import { OwnerOverview } from "@/components/OwnerOverview";
import { AdminSubjectChats } from "@/components/AdminSubjectChats";
import { AdminBookEvents } from "@/components/AdminBookEvents";
import {
  adminSendResetLink,
  adminResetWhatsAppUrl,
  adminGenerateResetLink,
} from "@/lib/password-reset.functions";



/** ٠١٠٩٦٦٤٢٢٨١ → 201096642281 (صيغة واتساب الدولية) */
function waNumber(phone: string | null | undefined): string {
  let d = (phone ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("20")) return d;
  if (d.startsWith("0")) return `20${d.slice(1)}`;
  if (d.length === 10 && d.startsWith("1")) return `20${d}`;
  return d;
}

/** اللينك صالح ٢٤ ساعة وبس، وبيتبعت وهو لسه طازة */
function resetLinkFresh(r: { link_created_at?: string | null; status?: string }) {
  // اللينك نفسه مش بيرجع للمتصفح في القائمة — بيتجاب من السيرفر لحظة الضغط
  if (r.status !== "link_ready" || !r.link_created_at) return false;
  const made = new Date(r.link_created_at).getTime();
  if (!Number.isFinite(made)) return false;
  return Date.now() - made < 24 * 60 * 60 * 1000;
}

function resetWhatsAppUrl(phone: string | null | undefined, link: string): string {
  const text =
    `أهلاً 👋 ده لينك استرجاع كلمة السر بتاعك على منصة منصتك. ` +
    `اللينك صالح ٢٤ ساعة:\n${link}`;
  return `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;
}

function errorText(e: unknown, fallback: string) {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return msg ? `${fallback}: ${msg}` : fallback;
}

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "لوحة الإدارة | منصتك" },
      { name: "description", content: "لوحة تحكم المشرفين: الكتب، الطلاب، الدعم، الإعلانات والإحصائيات." },
      { property: "og:title", content: "لوحة الإدارة | منصتك" },
      { property: "og:description", content: "إدارة كاملة لمنصتك." },
    ],
  }),
  component: Admin,
});

/** «غير مصرح» — بتظهر لأي حساب مش أدمن. الصلاحية نفسها بتتحقق على السيرفر. */
function NotAuthorized() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="max-w-md rounded-3xl border border-border bg-card p-6 text-center shadow-card">
        <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-destructive/10 text-destructive">
          <ShieldAlert className="size-6" />
        </div>
        <h1 className="text-2xl font-extrabold text-foreground">غير مصرح</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          الصفحة دي للإدارة بس. لو إنت من فريق الإدارة، اطلب من صاحب المنصة يفعّل صلاحيتك.
        </p>
        <a
          href="/"
          className="mt-5 inline-flex items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-extrabold text-primary-foreground"
        >
          الرئيسية
        </a>
      </div>
    </div>
  );
}

function Admin() {
  // بوابة صاحب المنصة: السيرفر هو اللي بيتأكد من الرقم (/api/owner/gate)،
  // وأي حد تاني بيشوف صفحة 404 عادية — مش «ممنوع».
  const [ownerOk, setOwnerOk] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { ownerGateFetch } = await import("@/lib/owner-gate-client");
        const r = await ownerGateFetch("/api/owner/gate");
        if (alive) setOwnerOk(r.owner);
      } catch {
        if (alive) setOwnerOk(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (ownerOk === null) return <div className="min-h-[40vh]" />;
  if (!ownerOk) return <NotAuthorized />;
  return <AdminInner />;
}

function AdminInner() {
  const { isAdmin, loading, user, profile } = useAuth();
  const subjectOptions = useQuery({
    queryKey: ["admin", "subjects-for-videos"],
    queryFn: async () => (await supabase.from("subjects").select("id, name").order("name")).data ?? [],
  });
  const navigate = useNavigate();

  // دخول كمستخدم: بناخد لينك لمرة واحدة من السيرفر، وبنحفظ جلسة الأدمن عشان الرجوع
  async function impersonate(userId: string, studentName: string) {
    try {
      const res = await startImpersonation({ data: { userId } });
      const { data: cur } = await supabase.auth.getSession();
      if (cur.session) {
        localStorage.setItem("mansitk-admin-session", JSON.stringify(cur.session));
        localStorage.setItem("mansitk-impersonated-name", studentName);
      }
      const { error } = await supabase.auth.verifyOtp({
        token_hash: res.tokenHash,
        type: "magiclink",
      } as never);
      if (error) throw error;
      navigate({ to: "/" });
    } catch (e) {
      toast.error(`مش قادر أدخل كمستخدم: ${(e as Error).message}`);
    }
  }
  const qc = useQueryClient();

  // أي حد مش أدمن بياخد 404 — مفيش تحويل للرئيسية ومفيش أي أثر للوحة
  const denied = !loading && !isAdmin;

  // ---- server functions
  const callListAdmins = useServerFn(listAdmins);
  const callDeletePlatformFile = useServerFn(deletePlatformFile);
  const callAddAdminByPhone = useServerFn(addAdminByPhone);
  const callSetAdminAccess = useServerFn(setAdminAccess);
  const callRemoveAdmin = useServerFn(removeAdmin);
  const callListStudents = useServerFn(listStudentAccounts);
  const callSetPassword = useServerFn(setUserPassword);
  const callDeleteUser = useServerFn(deleteUserAccount);
  const callAdminActivity = useServerFn(listAdminActivity);

  const students = useQuery({
    queryKey: ["admin", "students"],
    enabled: isAdmin,
    queryFn: () => callListStudents({ data: undefined }),
  });

  const books = useQuery({
    queryKey: ["admin", "books"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("books")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const tickets = useQuery({
    queryKey: ["admin", "tickets"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_tickets")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const links = useQuery({
    queryKey: ["youtube_links"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("youtube_links").select("*");
      if (error) throw error;
      return data;
    },
  });

  const views = useQuery({
    queryKey: ["admin", "page-views"],
    enabled: isAdmin,
    queryFn: () => pageViewStats(),
    refetchInterval: 60_000,
  });
  const [resetQ, setResetQ] = useState("");
  const [genName, setGenName] = useState("");
  const [genPhone, setGenPhone] = useState("");
  const [genHours, setGenHours] = useState(24);
  const [genBusy, setGenBusy] = useState(false);
  const [genResult, setGenResult] = useState<
    | { ok: true; link: string; hours: number; name: string; phone: string; url: string }
    | null
  >(null);

  async function sendResetLink(name: string | null, phone: string | null) {
    if (!phone) return toast.error("الطالب مش مسجّل رقم");
    try {
      const res = await adminSendResetLink({ data: { phone, name: name ?? undefined } });
      if (res.ok) {
        toast.success("اللينك اتجهّز — هيتبعت على واتساب الرقم");
        await logActivity(user?.id, "توليد لينك استرجاع", phone);
      } else {
        toast.error(res.status === "no_account" ? "مفيش حساب بالرقم ده" : "تعذّر توليد اللينك");
      }
    } catch {
      toast.error("تعذّر توليد اللينك");
    }
    resets.refetch();
  }

  const resets = useQuery({
    queryKey: ["admin", "resets"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("password_reset_requests")
        // الأعمدة صريحة: عمود اللينك نفسه مش مقروء غير بمفتاح الخدمة
        .select("id, name, phone, note, status, created_at, email, attempts, last_error, link_created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const adminLog = useQuery({
    queryKey: ["admin", "log"],
    enabled: isAdmin,
    queryFn: () => callAdminActivity({ data: undefined }),
  });

  // صاحب المنصة بس (رقمه) اللي بيحدد مين يبقى أدمن
  const isSuperAdmin = String(profile?.phone ?? "").replace(/\D/g, "") === SUPER_ADMIN_PHONE;
  const callClearChat = useServerFn(clearChat);

  const bannedWords = useQuery({
    queryKey: ["admin", "banned_words"],
    enabled: isSuperAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("banned_words")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const verses = useQuery({
    queryKey: ["admin", "quran_verses"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quran_verses")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const hadiths = useQuery({
    queryKey: ["admin", "hadiths"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("hadiths")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const anns = useQuery({
    queryKey: ["admin", "announcements"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("announcements")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  // ---- courses / videos / materials
  const courses = useQuery({
    queryKey: ["admin", "courses"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("courses")
        .select("*, youtube_links(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const videosList = useQuery({
    queryKey: ["admin", "videos"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("videos")
        .select("*, youtube_links(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  // أجزاء الكورسات (الكورس الأول، التاني…) — الفيديو بيتحط جوه جزء
  const courseParts = useQuery({
    queryKey: ["admin", "course_parts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("course_parts")
        .select("id, course_id, title, position")
        .order("position");
      if (error) throw error;
      return data as { id: string; course_id: string; title: string; position: number }[];
    },
  });

  const materialsList = useQuery({
    queryKey: ["admin", "materials"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("materials")
        .select("*, youtube_links(name), courses(title)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  async function removeRow(
    table: "quran_verses" | "hadiths" | "announcements",
    id: string,
    key: string,
    label: string,
  ) {
    if (!confirm(`حذف ${label} نهائيًا؟`)) return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) return toast.error(errorText(error, "تعذّر الحذف"));
    await logActivity(user?.id, `حذف ${label}`);
    toast.success("تم الحذف ✅");
    qc.invalidateQueries({ queryKey: ["admin", table] });
    qc.invalidateQueries({ queryKey: [key] });
  }

  const [newWord, setNewWord] = useState("");




  // ---- book upload
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [taxBook, setTaxBook] = useState<string | null>(null);
  const [bookGrade, setBookGrade] = useState("none");
  const [bookType, setBookType] = useState("البكالوريا");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  // ---- مسودة فورم الكتاب + طابور الرفع (يشتغل من غير نت)
  const BOOK_DRAFT = "admin-book-upload";
  const BOOK_FILE_DRAFT = "admin-book-file";
  useAutoDraft(
    BOOK_DRAFT,
    { title, subject, bookGrade, bookType },
    (saved) => {
      if (typeof saved.title === "string") setTitle(saved.title);
      if (typeof saved.subject === "string") setSubject(saved.subject);
      if (typeof saved.bookGrade === "string") setBookGrade(saved.bookGrade);
      if (typeof saved.bookType === "string") setBookType(saved.bookType);
    },
  );

  const [queue, setQueue] = useState<QueuedUpload[]>([]);
  const refreshQueue = useCallback(async () => {
    setQueue(await listUploads());
  }, []);

  const flushQueue = useCallback(async () => {
    const res = await flushUploads(async (item) => {
      await uploadWithProgress(item.bucket, item.path, item.blob, () => undefined);
      if (item.kind === "book") {
        const { error } = await supabase.from("books").insert(item.payload as never);
        if (error) throw new Error(error.message);
        // سجل «رفع كتاب» بيتكتب من تريجر في الداتابيز (كل مسارات الرفع)
        await announceNewBook(item.payload as { title?: string; subject?: string; grade?: string; material_type?: string });
      }
    });
    if (res.uploaded > 0) {
      toast.success(`اترفع ${res.uploaded} ملف من اللي كان مستني النت ✅`);
      void qc.invalidateQueries({ queryKey: ["admin", "books"] });
      void qc.invalidateQueries({ queryKey: ["books"] });
    }
    void refreshQueue();
  }, [user, qc, refreshQueue]);

  // تحديث دوري في الخلفية: كل ٤٥ ثانية والأدمن فاتح وعلى النت،
  // عشان آخر نسخة محفوظة تبقى آخر حالة حقيقية. من غير ما الشاشة تتحرك.
  useEffect(() => {
    const tick = () => {
      if (!navigator.onLine) return;
      if (document.visibilityState !== "visible") return;
      void qc.refetchQueries({ queryKey: ["admin"], type: "active" });
    };
    const id = window.setInterval(tick, 45000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [qc]);

  useEffect(() => {
    void refreshQueue();
    void readFileDraft(BOOK_FILE_DRAFT).then((f) => {
      if (f) setFile(f);
    });
    if (navigator.onLine) void flushQueue();
    const onOnline = () => void flushQueue();
    const onSwMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === "FLUSH_UPLOADS") void flushQueue();
    };
    window.addEventListener("online", onOnline);
    navigator.serviceWorker?.addEventListener("message", onSwMessage);
    return () => {
      window.removeEventListener("online", onOnline);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
    };
    // مرة واحدة عند فتح لوحة التحكم
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function uploadBook(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !subject.trim() || !file || !user) {
      toast.error("اسم الكتاب والمادة والملف مطلوبة");
      return;
    }
    const path = safeFileName(file.name);
    const row = {
      title: title.trim(),
      subject: subject.trim(),
      file_url: path,
      created_by: user.id,
      grade: bookGrade === "none" ? null : bookGrade,
      book_type: bookType,
    };

    // من غير نت: الملف وبياناته بيتحفظوا على الجهاز ويترفعوا أول ما النت يرجع
    if (!navigator.onLine) {
      try {
        await enqueueUpload({
          kind: "book",
          bucket: "books",
          path,
          file,
          fileName: file.name,
          payload: row as unknown as Record<string, unknown>,
        });
        await requestBackgroundSync();
        clearDraft(BOOK_DRAFT);
        await clearFileDraft(BOOK_FILE_DRAFT);
        setTitle("");
        setSubject("");
        setFile(null);
        setBookGrade("none");
        setBookType("عام");
        toast.success("مفيش نت — الكتاب اتحفظ على جهازك وهيرتفع لوحده أول ما النت يرجع");
        void refreshQueue();
      } catch (err) {
        toast.error(errorText(err, "تعذّر حفظ الكتاب على الجهاز"));
      }
      return;
    }

    setBusy(true);
    setProgress(0);
    try {
      await uploadWithProgress("books", path, file, setProgress);

      // معاينة الزائر: أول ٣ صفحات بس، ملف منفصل عشان الأصلي يفضل محمي
      try {
        const preview = await buildPreviewPdf(file);
        if (preview) {
          const previewPath = `books/preview-${safeFileName(path)}`;
          await uploadWithProgress("books", previewPath, preview as unknown as File, () => undefined);
          (row as Record<string, unknown>).preview_url = previewPath;
        }
      } catch {
        /* لو فشلت المعاينة، الكتاب يترفع عادي */
      }

      const { error } = await supabase.from("books").insert(row);
      if (error) throw new Error(error.message);

      // سجل «رفع كتاب» بيتكتب من تريجر في الداتابيز
      await announceNewBook(row as { title?: string; subject?: string; grade?: string; material_type?: string });
      clearDraft(BOOK_DRAFT);
      await clearFileDraft(BOOK_FILE_DRAFT);
      setTitle("");
      setSubject("");
      setFile(null);
      setBookGrade("none");
      setBookType("عام");
      toast.success("تم رفع الكتاب ✅");
      qc.invalidateQueries({ queryKey: ["admin", "books"] });
      qc.invalidateQueries({ queryKey: ["books"] });
    } catch (err) {
      toast.error(errorText(err, "تعذّر رفع الكتاب"));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }


  // إشعار واضح لما ينزل ملف جديد: نوع الملف + اسمه
  async function announceNewBook(row: { title?: string; subject?: string; grade?: string; material_type?: string }) {
    const kind =
      row.material_type && row.material_type !== "كتاب"
        ? row.material_type
        : "كتاب";
    const title = String(row.title ?? "").trim();
    if (!title) return;
    const parts = [row.subject, row.grade].filter(Boolean).join(" — ");
    await supabase
      .from("announcements")
      .insert({
        title: `تم نزول ${kind}: ${title}`,
        content: `${parts ? `${parts}. ` : ""}الملف متاح دلوقتي على منصتك — افتحه من المكتبة أو حمّله بعد تسجيل الدخول.`,
        created_by: "منصتك",
      })
      .then(
        () => undefined,
        () => undefined,
      );

    // إشعار التطبيق باسم الكتاب — لو فشل، رفع الكتاب بيكمّل عادي
    try {
      const { data: sess } = await supabase.auth.getSession();
      const tk = sess?.session?.access_token;
      if (tk) {
        await fetch("/api/push/notify", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${tk}` },
          body: JSON.stringify({
            title: `تم نزول ${kind} جديد 📚`,
            body: title.slice(0, 160),
            kind: "book",
            url: "/library",
          }),
        });
      }
    } catch {
      /* الإشعار اختياري */
    }
  }

  // ---- توليد معاينات الملفات القديمة (٣ صفحات لكل ملف) ----
  const [previewProgress, setPreviewProgress] = useState<{ done: number; total: number; failed: number } | null>(null);

  async function backfillPreviews(limit = 40) {
    setPreviewProgress({ done: 0, total: 0, failed: 0 });
    const { data: rows, error } = await supabase
      .from("books")
      .select("id, slug, title, file_url, preview_url")
      .is("preview_url", null)
      .limit(limit);
    if (error) {
      toast.error("تعذّر قراءة الكتب");
      setPreviewProgress(null);
      return;
    }
    const list = rows ?? [];
    setPreviewProgress({ done: 0, total: list.length, failed: 0 });
    let done = 0;
    let failed = 0;
    for (const b of list) {
      try {
        const signed = await getPlatformFileUrl({ data: { key: b.file_url, expiresInSeconds: 600 } });
        if (!signed.url) throw new Error("no url");
        const res = await fetch(signed.url);
        const blob = await res.blob();
        const preview = await buildPreviewPdf(blob, 3);
        if (!preview) throw new Error("no preview");
        const previewPath = `books/preview-${safeFileName(String(b.file_url).split("/").pop() || `${b.slug}.pdf`)}`;
        await uploadWithProgress("books", previewPath, preview as unknown as File, () => undefined);
        const { error: upErr } = await supabase.from("books").update({ preview_url: previewPath }).eq("id", b.id);
        if (upErr) throw new Error(upErr.message);
        done += 1;
      } catch {
        failed += 1;
      }
      setPreviewProgress({ done, total: list.length, failed });
    }
    toast.success(`خلّصت ${done} معاينة${failed ? ` — ${failed} فشلوا` : ""}`);
  }

  // بيشتغل لوحده أول ما الأدمن يفتح المحتوى: بيكمّل معاينات الملفات القديمة
  // على دفعات لحد ما تخلص، من غير ما حد يدوس كل شوية.
  const autoPreviewsStarted = useRef(false);
  useEffect(() => {
    if (!isAdmin || autoPreviewsStarted.current || previewProgress) return;
    autoPreviewsStarted.current = true;
    void (async () => {
      for (let round = 0; round < 60; round++) {
        const { data } = await supabase
          .from("books")
          .select("id")
          .is("preview_url", null)
          .limit(1);
        if (!data || data.length === 0) break;
        await backfillPreviews(20);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  // ---- image upload helper (private bucket + long-lived signed url)
  async function uploadImage(file: File, prefix: string) {
    const path = `${prefix}/${safeFileName(file.name)}`;
    setProgress(0);
    try {
      await uploadWithProgress("avatars", path, file, setProgress, { upsert: true });
    } finally {
      setProgress(null);
    }
    const { data } = await supabase.storage
      .from("avatars")
      .createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
    return data?.signedUrl ?? "";
  }

  // ---- content forms
  const [vText, setVText] = useState("");
  const [vRef, setVRef] = useState("");
  const [vTafsir, setVTafsir] = useState("");
  const [hText, setHText] = useState("");
  const [hRef, setHRef] = useState("");
  const [hTafsir, setHTafsir] = useState("");
  const [aTitle, setATitle] = useState("");
  const [aContent, setAContent] = useState("");
  const [aImage, setAImage] = useState<File | null>(null);
  const [tName, setTName] = useState("");
  const [tSubject, setTSubject] = useState("");
  const [tUrl, setTUrl] = useState("");
  const [tIcon, setTIcon] = useState<File | null>(null);
  const [reply, setReply] = useState<Record<string, string>>({});
  const [openStudent, setOpenStudent] = useState<string | null>(null);
  const [newPass, setNewPass] = useState<Record<string, string>>({});
  // «الحساب ده يخش أدمن؟» — نعم/لأ + باسورد اختياري (أو من غير باسورد)
  const [adminNoPass, setAdminNoPass] = useState(true);
  const [adminPass, setAdminPass] = useState<Record<string, string>>({});

  // ---- moderators
  const admins = useQuery({
    queryKey: ["admin", "admins"],
    enabled: isAdmin,
    queryFn: () => callListAdmins({ data: undefined }),
  });
  const [mPhone, setMPhone] = useState("");
  const [mName, setMName] = useState("");
  const [mPass, setMPass] = useState("");
  const [mNoPass, setMNoPass] = useState(true);

  // ---- student search
  const [studentQuery, setStudentQuery] = useState("");

  // ---- book tracking (who viewed / downloaded)
  const [openBookStats, setOpenBookStats] = useState<string | null>(null);
  const openBook = (books.data ?? []).find((b) => b.id === openBookStats);
  const bookActivity = useQuery({
    queryKey: ["admin", "book-activity", openBook?.title],
    enabled: !!openBook,
    queryFn: async () => {
      const { data: acts, error } = await supabase
        .from("activity")
        .select("*")
        .eq("detail", openBook!.title)
        .in("event", ["قرأ كتاب", "حمّل كتاب"])
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      const ids = [...new Set((acts ?? []).map((a) => a.user_id).filter(Boolean))] as string[];
      const { data: profs } = ids.length
        ? await supabase.from("profiles").select("id, name, phone").in("id", ids)
        : { data: [] };
      const info = new Map((profs ?? []).map((p) => [p.id, p]));
      return (acts ?? []).map((a) => ({
        ...a,
        name: (a.user_id && info.get(a.user_id)?.name) || "طالب",
        phone: (a.user_id && info.get(a.user_id)?.phone) || "",
      }));
    },
  });

  // ---- course form
  const [cTitle, setCTitle] = useState("");
  const [cDesc, setCDesc] = useState("");
  const [cTeacher, setCTeacher] = useState("");
  const [cCover, setCCover] = useState<File | null>(null);

  async function addCourse() {
    if (!cTitle.trim() || !cTeacher) return toast.error("اسم الكورس والمدرس مطلوبين");
    setBusy(true);
    try {
      const coverUrl = cCover ? await uploadImage(cCover, "courses") : null;
      const { error } = await supabase.from("courses").insert({
        title: cTitle.trim(),
        description: cDesc.trim() || null,
        teacher_id: cTeacher,
        cover_url: coverUrl,
      });
      if (error) throw new Error(error.message);
      await logActivity(user?.id, "أضاف كورس", cTitle.trim());
      setCTitle(""); setCDesc(""); setCTeacher(""); setCCover(null);
      toast.success("الكورس اتضاف ✅");
      qc.invalidateQueries({ queryKey: ["admin", "courses"] });
    } catch (err) {
      toast.error(errorText(err, "تعذّر إضافة الكورس"));
    } finally {
      setBusy(false);
    }
  }

  // ---- video form
  const [vTitle, setVTitle] = useState("");
  const [vKind, setVKind] = useState<"youtube" | "facebook" | "file">("youtube");
  const [vUrl, setVUrl] = useState("");
  const [vTeacher, setVTeacher] = useState("");
  const [vFile, setVFile] = useState<File | null>(null);
  const [vCourses, setVCourses] = useState<string[]>([]);
  const [vPart, setVPart] = useState<string>("");
  const [newPartTitle, setNewPartTitle] = useState("");
  const [vDownload, setVDownload] = useState(false);
  const [vGrade, setVGrade] = useState("none");
  const [vSubject, setVSubject] = useState("none");
  const [vSection, setVSection] = useState("none");
  const [vTerm, setVTerm] = useState("none");

  async function addVideo() {
    if (!vTitle.trim() || !vTeacher) return toast.error("عنوان الفيديو والمدرس مطلوبين");
    if (vKind !== "file" && !vUrl.trim()) return toast.error("حط رابط الفيديو");
    if (vKind === "file" && !vFile) return toast.error("اختار ملف الفيديو");
    setBusy(true);
    setProgress(0);
    try {
      let url = vUrl.trim();
      if (vKind === "file" && vFile) {
        const path = `videos/${safeFileName(vFile.name)}`;
        await uploadWithProgress("books", path, vFile, setProgress);
        url = path;
      }
      const { data: inserted, error } = await supabase
        .from("videos")
        .insert({
          title: vTitle.trim(),
          kind: vKind,
          url,
          teacher_id: vTeacher,
          downloadable: vDownload,
          grade: vGrade === "none" ? null : vGrade,
          subject_id: vSubject === "none" ? null : vSubject,
          section: vSection === "none" ? null : vSection,
          term: vTerm === "none" ? null : vTerm,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      if (vCourses.length) {
        const pos = Math.floor(Date.now() / 1000);
        const { error: linkErr } = await supabase.from("course_videos").insert(
          vCourses.map((cid) => ({
            course_id: cid,
            video_id: inserted.id,
            position: pos,
            // الجزء بيتطبق على الكورس الواحد المحدد بس
            part_id: vCourses.length === 1 && vPart ? vPart : null,
          })),
        );
        if (linkErr) throw new Error(linkErr.message);
      }
      await logActivity(user?.id, "أضاف فيديو", vTitle.trim());
      setVTitle(""); setVUrl(""); setVFile(null); setVCourses([]); setVPart("");
      setVGrade("none"); setVSubject("none"); setVSection("none"); setVTerm("none");
      toast.success("الفيديو اتضاف ✅");
      qc.invalidateQueries({ queryKey: ["admin", "videos"] });
    } catch (err) {
      toast.error(errorText(err, "تعذّر إضافة الفيديو"));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  // ---- course part
  async function addCoursePart() {
    const courseId = vCourses[0];
    if (!courseId) return toast.error("اختار كورس واحد الأول");
    if (!newPartTitle.trim()) return toast.error("اكتب اسم الجزء");
    setBusy(true);
    try {
      const position = (courseParts.data ?? []).filter((p) => p.course_id === courseId).length;
      const { error } = await supabase
        .from("course_parts")
        .insert({ course_id: courseId, title: newPartTitle.trim(), position });
      if (error) throw new Error(error.message);
      setNewPartTitle("");
      await courseParts.refetch();
      toast.success("الجزء اتضاف ✅");
    } catch (err) {
      toast.error(errorText(err, "تعذّر إضافة الجزء"));
    } finally {
      setBusy(false);
    }
  }

  // ---- material form
  const [matTitle, setMatTitle] = useState("");
  const [matFile, setMatFile] = useState<File | null>(null);
  const [matLink, setMatLink] = useState("");
  const [matTeacher, setMatTeacher] = useState("");
  const [matCourse, setMatCourse] = useState("");
  const [matVideo, setMatVideo] = useState("");

  async function addMaterial() {
    const link = matLink.trim();
    if (!matTitle.trim() || (!matFile && !link)) return toast.error("اسم الملف + ملف أو لينك خارجي مطلوبين");
    setBusy(true);
    setProgress(0);
    try {
      let path: string | null = null;
      if (matFile) {
        path = `materials/${safeFileName(matFile.name)}`;
        await uploadWithProgress("books", path, matFile, setProgress);
      }
      const { error } = await supabase.from("materials").insert({
        title: matTitle.trim(),
        file_url: path,
        external_file_url: link || null,
        teacher_id: matTeacher || null,
        course_id: matCourse || null,
        video_id: matVideo || null,
      });
      if (error) throw new Error(error.message);
      await logActivity(user?.id, "رفع ملف", matTitle.trim());
      setMatTitle(""); setMatFile(null); setMatLink(""); setMatTeacher(""); setMatCourse(""); setMatVideo("");
      toast.success("الملف اترفع ✅");
      qc.invalidateQueries({ queryKey: ["admin", "materials"] });
    } catch (err) {
      toast.error(errorText(err, "تعذّر رفع الملف"));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function removeCourseRow(
    table: "courses" | "videos" | "materials",
    id: string,
    label: string,
    fileKey?: string | null,
  ) {
    if (!confirm(`حذف ${label} نهائيًا؟`)) return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) return toast.error(errorText(error, "تعذّر الحذف"));
    // نمسح الملف نفسه من R2 كمان عشان ما يفضلش ملف يتيم في البكت
    if (fileKey) {
      try {
        await callDeletePlatformFile({ data: { key: fileKey } });
      } catch {
        toast.error("اتحذف من القائمة لكن الملف لسه في التخزين");
      }
    }
    toast.success("تم الحذف");
    qc.invalidateQueries({ queryKey: ["admin", table] });
  }

  const studentActivity = useQuery({
    queryKey: ["admin", "activity", openStudent],
    enabled: !!openStudent,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("activity")
        .select("*")
        .eq("user_id", openStudent!)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data;
    },
  });

  // ---- live monitoring
  const presence = useQuery({
    queryKey: ["admin", "presence"],
    enabled: isSuperAdmin,
    refetchInterval: 15_000,

    queryFn: async () => {
      const [{ data: pres, error }, { data: profs }] = await Promise.all([
        supabase.from("user_presence").select("*").order("last_seen", { ascending: false }),
        supabase.from("profiles").select("id, name, avatar_url"),
      ]);
      if (error) throw error;
      const names = new Map((profs ?? []).map((p) => [p.id, p.name]));
      return (pres ?? []).map((p) => ({
        ...p,
        name: names.get(p.user_id) ?? "مستخدم",
        isOnline: p.online && Date.now() - new Date(p.last_seen).getTime() < 90_000,
      }));
    },
  });

  const feed = useQuery({
    queryKey: ["admin", "feed"],
    enabled: isSuperAdmin,
    refetchInterval: 15_000,

    queryFn: async () => {
      const [{ data: acts, error }, { data: profs }] = await Promise.all([
        supabase.from("activity").select("*").order("created_at", { ascending: false }).limit(120),
        supabase.from("profiles").select("id, name"),
      ]);
      if (error) throw error;
      const names = new Map((profs ?? []).map((p) => [p.id, p.name]));
      return (acts ?? []).map((a) => ({
        ...a,
        name: (a.user_id && names.get(a.user_id)) || "مستخدم",
      }));
    },
  });

  const onlineCount = (presence.data ?? []).filter((p) => p.isOnline).length;

  // بنستنى لحد ما نعرف مين المستخدم — بعدها الأدمن بس هو اللي يشوف اللوحة
  if (loading) return null;

  const studentRows = (students.data ?? []).filter((s) => !s.isAdmin);
  const openResets = (resets.data ?? []).filter(
    (r) => r.status === "pending" || r.status === "link_ready",
  );

  const sq = studentQuery.trim();
  const filteredStudents = sq
    ? studentRows.filter((s) =>
        `${s.name ?? ""} ${s.phone ?? ""} ${s.governorate ?? ""} ${s.city ?? ""} ${s.email ?? ""}`.includes(sq),
      )
    : studentRows;

  const govStats = Object.entries(
    studentRows.reduce<Record<string, number>>((acc, s) => {
      const key = s.governorate || "غير محدد";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);


  // مش أدمن → «غير مصرح» (مش 404، ومفيش تحويل للرئيسية)
  if (denied) return <NotAuthorized />;

  return (
    <AppShell>
      <div className="admin-plain">
      <h2 className="mb-3 text-lg font-extrabold">🛡️ لوحة التحكم</h2>
      <OwnerOverview />

      <div className="mb-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
        {[
          { l: "الطلاب", v: studentRows.length },
          ...(isSuperAdmin ? [{ l: "متصل الآن", v: onlineCount }] : []),

          { l: "المشرفون", v: admins.data?.length ?? 0 },
          { l: "الكتب", v: books.data?.length ?? 0 },
          { l: "الدعم", v: tickets.data?.length ?? 0 },
          { l: "القنوات", v: links.data?.length ?? 0 },
        ].map((s) => (
          <div
            key={s.l}
            className="flex min-w-0 flex-col items-center justify-center rounded-xl bg-card p-3 shadow-card"
          >
            <p className="text-xl font-extrabold text-primary">{s.v}</p>
            <p className="truncate text-[11px] text-muted-foreground">{s.l}</p>
          </div>
        ))}
      </div>

      <Tabs defaultValue="books">
        <div className="-mx-4 mb-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsList className="inline-flex w-max gap-1 bg-surface text-xs">
            <TabsTrigger value="books" className="shrink-0 px-3">الكتب</TabsTrigger>
            <TabsTrigger value="reviews" className="shrink-0 px-3">المراجعات</TabsTrigger>
            <TabsTrigger value="ai-convos" className="shrink-0 px-3">محادثات أبو العريف ✨</TabsTrigger>
            <TabsTrigger value="subject_chats" className="shrink-0 px-3">دردشات المواد 🎙️</TabsTrigger>
            <TabsTrigger value="students" className="shrink-0 px-3">الطلاب</TabsTrigger>
            <TabsTrigger value="passwords" className="shrink-0 px-3">لينك استرجاع 🔗</TabsTrigger>
            {isSuperAdmin && (
              <TabsTrigger value="watch" className="shrink-0 px-3">
                المتابعة{onlineCount ? ` (${onlineCount})` : ""}
              </TabsTrigger>
            )}

            <TabsTrigger value="support" className="shrink-0 px-3">الدعم</TabsTrigger>
            <TabsTrigger value="content" className="shrink-0 px-3">المحتوى</TabsTrigger>
            <TabsTrigger value="teachers" className="shrink-0 px-3">المدرسون</TabsTrigger>
            <TabsTrigger value="courses" className="shrink-0 px-3">الكورسات</TabsTrigger>
            <TabsTrigger value="quizzes" className="shrink-0 px-3">الامتحانات</TabsTrigger>
            <TabsTrigger value="progress" className="shrink-0 px-3">المتابعة</TabsTrigger>
            <TabsTrigger value="book_stats" className="shrink-0 px-3">إحصائيات الكتب 📈</TabsTrigger>
          <TabsTrigger value="dms" className="shrink-0 px-3">
  رسايل الطلاب
</TabsTrigger>

            <TabsTrigger value="mods" className="shrink-0 px-3">المشرفون</TabsTrigger>
            <TabsTrigger value="sign_protos" className="shrink-0 px-3">إشارات الكلمات ✋</TabsTrigger>
          <TabsTrigger value="ai_assistant" className="shrink-0 px-3 bg-purple-600/10 text-purple-700 dark:text-purple-300">مساعد الإدارة الذكي 🧠</TabsTrigger>

  <TabsTrigger value="ai_usage" className="shrink-0 px-3">استخدام الـ AI 🤖</TabsTrigger>
            <TabsTrigger value="chat" className="shrink-0 px-3">الدردشة</TabsTrigger>
            <TabsTrigger value="resets" className="shrink-0 px-3">
              استرجاع كلمة السر{openResets.length ? ` (${openResets.length})` : ""}
            </TabsTrigger>
            <TabsTrigger value="log" className="shrink-0 px-3">السجل</TabsTrigger>
          </TabsList>
        </div>



        {/* BOOKS */}
        <TabsContent value="ai-convos" className="space-y-4">
          <AdminAiConversations />
        </TabsContent>

        <TabsContent value="books" className="space-y-4">
          <BooksStats books={books.data ?? []} />
          <form onSubmit={uploadBook} className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-secondary/40 px-3 py-2">
              <span className="text-[11px] text-muted-foreground">
                {previewProgress
                  ? `معاينات: ${previewProgress.done}/${previewProgress.total}${previewProgress.failed ? ` (فشل ${previewProgress.failed})` : ""}`
                  : "معاينات الزوار (٣ صفحات) للملفات القديمة"}
              </span>
              <Button size="sm" variant="secondary" disabled={!!previewProgress} onClick={() => void backfillPreviews(20)}>
                ولّد معاينات
              </Button>
            </div>
            <h3 className="font-extrabold">📤 رفع كتاب PDF</h3>
            <Input placeholder="اسم الكتاب" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input placeholder="المادة" value={subject} onChange={(e) => setSubject(e.target.value)} />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select
                value={bookGrade}
                onValueChange={(g) => {
                  setBookGrade(g);
                  const allowed = bookTypesForGrade(g === "none" ? null : g);
                  if (!allowed.includes(bookType)) setBookType(allowed[0]);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="الصف" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">من غير صف محدد</SelectItem>
                  {GRADES.map((g) => (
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
                  {bookTypesForGrade(bookGrade === "none" ? null : bookGrade).map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              <UploadCloud className="size-7" />
              {file ? file.name : "اسحب الملف هنا أو اضغط للاختيار"}
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  setFile(picked);
                  if (picked) void saveFileDraft(BOOK_FILE_DRAFT, picked);
                  else void clearFileDraft(BOOK_FILE_DRAFT);
                }}
              />
            </label>
            {progress !== null && (
              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full bg-success transition-all duration-200"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-center text-xs font-bold text-muted-foreground">
                  جاري الرفع… {progress}%
                </p>
              </div>
            )}
            <Button type="submit" disabled={busy} className="w-full bg-success text-success-foreground hover:bg-success/90">
              {busy ? "جاري الرفع…" : "رفع الكتاب"}
            </Button>
            <button
              type="button"
              className="w-full text-center text-[11px] text-muted-foreground underline"
              onClick={async () => {
                clearDraft(BOOK_DRAFT);
                await clearFileDraft(BOOK_FILE_DRAFT);
                setTitle("");
                setSubject("");
                setFile(null);
                setBookGrade("none");
                setBookType("عام");
                toast.success("اتمسحت المسودة");
              }}
            >
              امسح المسودة
            </button>
          </form>

          {queue.length > 0 && (
            <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
              <p className="text-sm font-extrabold">📥 طابور الرفع</p>
              <p className="text-[11px] text-muted-foreground">
                الملفات دي اتحفظت على جهازك وهتترفع لوحدها أول ما النت يرجع.
              </p>
              {queue.map((q) => (
                <div key={q.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface p-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{q.fileName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {q.status === "done"
                        ? "اترفع ✅"
                        : q.status === "uploading"
                          ? "بيترفع دلوقتي…"
                          : q.status === "error"
                            ? `فشل: ${q.error ?? "خطأ"}`
                            : "مستني النت ⏳"}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button size="sm" variant="secondary" onClick={() => void flushQueue()}>
                      جرّب
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => void removeUpload(q.id).then(refreshQueue)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            {(books.data ?? []).map((b) => (
              <div key={b.id} className="rounded-xl bg-card p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{b.title}</p>
                    <p className="text-xs text-muted-foreground">{b.subject}</p>
                    <p className="mt-1 text-[11px] font-semibold text-muted-foreground">
                      👁️ {b.view_count ?? 0} مشاهدة • ⬇️ {b.download_count ?? 0} تحميل
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <Button asChild size="sm" variant="secondary">
                      <Link to="/read/$bookId" params={{ bookId: b.id }}>
                        <Eye className="size-4" /> معاينة
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setOpenBookStats((v) => (v === b.id ? null : b.id))}
                    >
                      {openBookStats === b.id ? "إخفاء" : "مين فتحه؟"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setTaxBook(taxBook === b.id ? null : b.id)}
                    >
                      {taxBook === b.id ? "إخفاء التصنيف" : "تصنيف"}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={async () => {
                        if (!confirm(`حذف "${b.title}" نهائيًا؟`)) return;
                        const { error } = await supabase.from("books").delete().eq("id", b.id);
                        if (error) return toast.error("تعذّر الحذف");
                        if (b.file_url) {
                          try {
                            await callDeletePlatformFile({ data: { key: b.file_url } });
                          } catch {
                            toast.error("اتحذف من المكتبة لكن الملف لسه في التخزين");
                          }
                        }
                        toast.success("تم الحذف");
                        qc.invalidateQueries({ queryKey: ["admin", "books"] });
                        qc.invalidateQueries({ queryKey: ["books"] });
                      }}
                    >
                      حذف
                    </Button>
                  </div>
                </div>

                {taxBook === b.id && (
                  <BookTaxonomyEditor book={b} onSaved={() => qc.invalidateQueries({ queryKey: ["books"] })} />
                )}

                {openBookStats === b.id && (
                  <div className="mt-3 space-y-1 rounded-xl bg-surface p-3">
                    {bookActivity.isLoading ? (
                      <p className="text-xs text-muted-foreground">بنجيب البيانات…</p>
                    ) : (bookActivity.data ?? []).length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        لسه محدش فتح الكتاب ده 😶‍🌫️
                      </p>
                    ) : (
                      (bookActivity.data ?? []).map((a) => (
                        <div key={a.id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-bold">
                            {a.name} <span className="font-normal text-muted-foreground" dir="ltr">{a.phone}</span>
                          </span>
                          <span className="shrink-0 text-muted-foreground">
                            {a.event === "حمّل كتاب" ? "⬇️ حمّل" : "👁️ قرأ"} •{" "}
                            {new Date(a.created_at).toLocaleString("ar-EG", {
                              day: "2-digit",
                              month: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </TabsContent>

        {/* STUDENTS */}
        <TabsContent value="reviews" className="space-y-4">
          <AdminReviews />
        </TabsContent>

        <TabsContent value="sign_protos" className="space-y-4">
          <SignPrototypesAdmin />
        </TabsContent>

        <TabsContent value="students" className="space-y-2">
          <div className="relative">
            <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="دوّر بالاسم أو الرقم أو المحافظة…"
              className="pr-9"
            />
          </div>

          {govStats.length > 0 && (
            <div className="rounded-2xl bg-card p-4 shadow-card">
              <h3 className="mb-2 font-extrabold">📊 الطلاب حسب المحافظة</h3>
              <div className="grid grid-cols-2 gap-2">
                {govStats.map(([g, n]) => (
                  <div
                    key={g}
                    className="flex items-center justify-between rounded-xl bg-surface px-3 py-2 text-xs"
                  >
                    <span className="truncate font-bold">{g}</span>
                    <span className="shrink-0 font-extrabold text-primary">{n}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {filteredStudents.length === 0 ? (
            <EmptyState text={sq ? "دورتلك في كل حتة وملقيتش حد بالاسم ده 😶‍🌫️" : "لا يوجد طلاب"} />
          ) : (
            filteredStudents.map((s) => (
              <div key={s.id} className="rounded-xl bg-card p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/20 font-bold text-primary">
                      {s.avatar_url ? (
                        <img src={s.avatar_url} alt={s.name} loading="lazy" className="size-full object-cover" />
                      ) : (
                        (s.name?.[0] ?? "؟")
                      )}
                    </span>
                    <div>
                      <p className="font-bold">
                        {s.name} {s.banned && <span className="text-xs text-destructive">(معلَّق)</span>}
                        {s.isAdmin && <span className="mr-1 text-xs text-primary">(أدمن)</span>}
                      </p>
                      <p className="text-xs text-muted-foreground" dir="ltr">
                        {s.phone}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {s.grade} • انضم {new Date(s.created_at).toLocaleDateString("ar-EG")}
                      </p>
                      <button
                        type="button"
                        onClick={() => void impersonate(s.id, s.name)}
                        className="mt-1 text-[11px] font-extrabold text-primary underline"
                      >
                        👁️ دخول كمستخدم
                      </button>
                      <p className="text-xs text-muted-foreground">
                        📘 {trackLabel(s.track, s.study_path, s.elective)}
                      </p>
                      {(s.governorate || s.city) && (
                        <p className="text-xs text-muted-foreground">
                          📍 {s.governorate ?? ""}
                          {s.city ? ` — ${s.city}` : ""}
                        </p>
                      )}

                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setOpenStudent((v) => (v === s.id ? null : s.id))}
                    >
                      {openStudent === s.id ? "إخفاء" : "التفاصيل"}
                    </Button>
                    <Button
                      size="sm"
                      variant={s.banned ? "secondary" : "destructive"}
                      onClick={async () => {
                        const { error } = await supabase.rpc("set_student_banned", {
                          _target: s.id,
                          _banned: !s.banned,
                        });
                        if (error) return toast.error(errorText(error, "تعذّر التعديل"));
                        await logActivity(
                          user?.id,
                          s.banned ? "فك تعليق حساب" : "تعليق حساب",
                          s.name,
                        );
                        toast.success(s.banned ? "تم فك التعليق" : "تم تعليق الحساب");
                        students.refetch();
                      }}
                    >
                      {s.banned ? "فك التعليق" : "تعليق"}
                    </Button>
                  </div>
                </div>

                {openStudent === s.id && (
                  <div className="mt-3 space-y-2 rounded-lg bg-surface-2 p-3 text-xs">
                    <p className="font-bold">🗂️ بيانات الطالب</p>
                    <p className="text-muted-foreground" dir="ltr">
                      {s.email}
                    </p>
                    <p className="text-muted-foreground">
                      آخر دخول:{" "}
                      {s.last_sign_in_at
                        ? new Date(s.last_sign_in_at).toLocaleString("ar-EG")
                        : "لم يسجّل دخول بعد"}
                    </p>
                    <p className="text-muted-foreground" dir="ltr">
                      ID: {s.id.slice(0, 8)}
                    </p>
                    <AdminStudentExtra userId={s.id} />

                    <div className="space-y-2 rounded-lg bg-card p-2">
                      <p className="font-bold">🔑 تعيين كلمة مرور جديدة</p>
                      <p className="text-[11px] text-muted-foreground">
                        كلمات المرور مشفَّرة ولا يمكن عرض القديمة — اكتب كلمة جديدة وابعتها للطالب.
                      </p>
                      <PasswordInput
                        value={newPass[s.id] ?? ""}
                        onChange={(v) => setNewPass((p) => ({ ...p, [s.id]: v }))}
                        placeholder="كلمة مرور جديدة"
                        showRules
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={async () => {
                            const pw = (newPass[s.id] ?? "").trim();
                            const pwErr = passwordError(pw);
                            if (pwErr) return toast.error(pwErr);

                            setBusy(true);
                            try {
                              await callSetPassword({ data: { userId: s.id, password: pw } });
                              await logActivity(user?.id, "تغيير كلمة مرور طالب", s.name);
                              toast.success("تم تغيير كلمة المرور ✅");
                            } catch (err) {
                              toast.error(errorText(err, "تعذّر التغيير"));
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          حفظ الكلمة
                        </Button>
                        <Button size="sm" variant="secondary" asChild>
                          <a
                            href={`https://wa.me/2${(s.phone ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(
                              `كلمة المرور الجديدة لحسابك في منصتك: ${newPass[s.id] ?? ""}`,
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            إرسال واتساب
                          </a>
                        </Button>
                      </div>
                    </div>

                    {isSuperAdmin && (
                      <div className="space-y-2 rounded-lg bg-card p-2">
                        <p className="font-bold">🛡️ الحساب ده يخش أدمن؟</p>
                        <p className="text-[11px] text-muted-foreground">
                          لو «نعم» الحساب ده هيشوف لوحة الإدارة ويقدر يعدّل. الإشراف للحسابات المسجّلة برقم موبايل بس.
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            size="sm"
                            variant={s.isAdmin ? "default" : "secondary"}
                            disabled={busy || !s.phone}
                            onClick={async () => {
                              const pw = (adminPass[s.id] ?? "").trim();
                              if (!adminNoPass && s.isAdmin) {
                                const pwErr = passwordError(pw);
                                if (pwErr) return toast.error(pwErr);
                              }
                              if (!adminNoPass && !s.isAdmin) {
                                const pwErr = passwordError(pw);
                                if (pwErr) return toast.error(pwErr);
                              }
                              setBusy(true);
                              try {
                                await callSetAdminAccess({
                                  data: {
                                    userId: s.id,
                                    isAdmin: true,
                                    password: adminNoPass ? undefined : pw,
                                  },
                                });
                                await logActivity(user?.id, "تفعيل الإشراف", `${s.name} — ${s.phone}`);
                                toast.success("تمام، الحساب ده بقى أدمن ✅");
                                students.refetch();
                                admins.refetch();
                              } catch (err) {
                                toast.error(errorText(err, "تعذّر التعديل"), { duration: 8000 });
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            نعم
                          </Button>
                          <Button
                            size="sm"
                            variant={!s.isAdmin ? "default" : "secondary"}
                            disabled={busy || !s.isAdmin}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await callSetAdminAccess({ data: { userId: s.id, isAdmin: false } });
                                await logActivity(user?.id, "إلغاء الإشراف", `${s.name} — ${s.phone}`);
                                toast.success("تم إلغاء الإشراف");
                                students.refetch();
                                admins.refetch();
                              } catch (err) {
                                toast.error(errorText(err, "تعذّر التعديل"), { duration: 8000 });
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            لأ
                          </Button>
                        </div>
                        {!s.isAdmin && (
                          <>
                            <label className="flex items-center gap-2 text-xs font-semibold">
                              <input
                                type="checkbox"
                                checked={adminNoPass}
                                onChange={(e) => setAdminNoPass(e.target.checked)}
                                className="size-4 accent-primary"
                              />
                              من غير باسورد — باسورده الحالي يفضل زي ما هو
                            </label>
                            {!adminNoPass && (
                              <PasswordInput
                                value={adminPass[s.id] ?? ""}
                                onChange={(v) => setAdminPass((p) => ({ ...p, [s.id]: v }))}
                                placeholder="باسورد الأدمن"
                                showRules
                              />
                            )}
                          </>
                        )}
                      </div>
                    )}

                    <p className="font-bold">📊 نشاط الطالب</p>
                    {(studentActivity.data ?? []).length === 0 ? (
                      <p className="text-muted-foreground">لا يوجد نشاط مسجَّل بعد</p>
                    ) : (
                      (studentActivity.data ?? []).map((a) => (
                        <p key={a.id} className="text-muted-foreground">
                          • {a.event} {a.detail ? `— ${a.detail}` : ""} (
                          {new Date(a.created_at).toLocaleString("ar-EG")})
                        </p>
                      ))
                    )}

                    <Button
                      size="sm"
                      variant="destructive"
                      className="w-full"
                      disabled={busy}
                      onClick={async () => {
                        if (!confirm(`حذف حساب ${s.name} نهائيًا؟`)) return;
                        setBusy(true);
                        try {
                          if (s.email?.toLowerCase() === SUPER_ADMIN_EMAIL) { toast.error("ده الأدمن الرئيسي — مينفعش يتحذف"); return; }
                          await callDeleteUser({ data: { userId: s.id } });
                          await logActivity(user?.id, "حذف حساب طالب", s.name);
                          toast.success("تم حذف الحساب");
                          setOpenStudent(null);
                          students.refetch();
                        } catch (err) {
                          toast.error(errorText(err, "تعذّر الحذف"));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      🗑️ حذف الحساب نهائيًا
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </TabsContent>


        {/* SUPPORT */}
        {/* MONITORING — MAIN ADMIN ONLY */}
        {isSuperAdmin && (
        <TabsContent value="watch" className="space-y-4">
          <div className="rounded-2xl bg-card p-4 shadow-card">
            <h3 className="mb-2 font-extrabold">🟢 حالة الطلاب والمشرفين الآن</h3>

            {(presence.data ?? []).length === 0 ? (
              <EmptyState text="لا توجد بيانات متابعة بعد" />
            ) : (
              <div className="space-y-2">
                {(presence.data ?? []).map((p) => (
                  <div key={p.user_id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 p-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-bold">
                        <span
                          className={`size-2.5 rounded-full ${p.isOnline ? "bg-success" : "bg-muted-foreground/50"}`}
                        />
                        {p.name}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {p.isOnline ? `يتصفح الآن: ${p.current_page ?? "—"}` : `آخر صفحة: ${p.current_page ?? "—"}`}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        دخل: {new Date(p.session_started_at).toLocaleString("ar-EG")}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {p.isOnline
                          ? `مدة الجلسة ${humanDuration(Date.now() - new Date(p.session_started_at).getTime())}`
                          : `خرج: ${new Date(p.last_seen).toLocaleString("ar-EG")}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${
                        p.isOnline ? "bg-success/20 text-success" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {p.isOnline ? "متصل" : "غير متصل"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-card p-4 shadow-card">
            <h3 className="mb-2 font-extrabold">📜 سجل التحركات (مباشر)</h3>
            {(feed.data ?? []).length === 0 ? (
              <EmptyState text="لا توجد تحركات بعد" />
            ) : (
              <div className="space-y-1.5">
                {(feed.data ?? []).map((a) => (
                  <div key={a.id} className="rounded-lg bg-surface-2 p-2 text-xs">
                    <p className="font-bold">
                      {a.name} — {a.event}
                    </p>
                    {a.detail && <p className="text-muted-foreground">{a.detail}</p>}
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(a.created_at).toLocaleString("ar-EG")}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
        )}


        <TabsContent value="support" className="space-y-3">

          {(tickets.data ?? []).length === 0 ? (
            <EmptyState text="لا توجد طلبات دعم" />
          ) : (
            (tickets.data ?? []).map((t) => (
              <div key={t.id} className="rounded-2xl bg-card p-4 shadow-card">
                <p className="font-bold">{t.subject}</p>
                <p className="text-xs text-muted-foreground">{t.student_name}</p>
                <p className="mt-1 text-sm">{t.message}</p>
                {t.admin_reply ? (
                  <p className="mt-2 rounded-lg bg-surface-2 p-2 text-sm">رد الإدارة: {t.admin_reply}</p>
                ) : (
                  <div className="mt-2 flex gap-2">
                    <Input
                      placeholder="اكتب الرد..."
                      value={reply[t.id] ?? ""}
                      onChange={(e) => setReply((r) => ({ ...r, [t.id]: e.target.value }))}
                    />
                    <Button
                      onClick={async () => {
                        const value = (reply[t.id] ?? "").trim();
                        if (!value) return;
                        const { error } = await supabase
                          .from("support_tickets")
                          .update({
                            admin_reply: value,
                            status: "closed",
                            replied_at: new Date().toISOString(),
                          })
                          .eq("id", t.id);
                        if (error) return toast.error("تعذّر الرد");
                        toast.success("تم الرد ✅");
                        qc.invalidateQueries({ queryKey: ["admin", "tickets"] });
                      }}
                    >
                      رد
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </TabsContent>

        {/* CONTENT */}
        <TabsContent value="content" className="space-y-4">
          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">🕌 إضافة آية</h3>
            <Textarea placeholder="نص الآية" value={vText} onChange={(e) => setVText(e.target.value)} />
            <Input placeholder="المرجع (سورة: آية)" value={vRef} onChange={(e) => setVRef(e.target.value)} />
            <Textarea placeholder="التفسير (اختياري)" value={vTafsir} onChange={(e) => setVTafsir(e.target.value)} />
            <Button
              className="w-full"
              onClick={async () => {
                if (!vText.trim() || !vRef.trim()) return toast.error("النص والمرجع مطلوبان");
                const { error } = await supabase
                  .from("quran_verses")
                  .insert({ text: vText.trim(), ref: vRef.trim(), tafsir: vTafsir.trim() || null });
                if (error) return toast.error("تعذّر الحفظ");
                setVText("");
                setVRef("");
                setVTafsir("");
                toast.success("تمت الإضافة ✅");
                qc.invalidateQueries({ queryKey: ["quran_verses"] });
                verses.refetch();
              }}
            >
              إضافة الآية
            </Button>

            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-xs font-bold text-muted-foreground">الآيات المنشورة</p>
              {(verses.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">لا توجد آيات</p>
              ) : (
                (verses.data ?? []).map((v) => (
                  <div key={v.id} className="flex items-start justify-between gap-2 rounded-xl bg-surface-2 p-2">
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm">{v.text}</p>
                      <p className="text-[11px] text-muted-foreground">{v.ref}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="shrink-0"
                      onClick={() => removeRow("quran_verses", v.id, "quran_verses", "الآية")}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>


          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">📖 إضافة حديث</h3>
            <Textarea placeholder="نص الحديث" value={hText} onChange={(e) => setHText(e.target.value)} />
            <Input placeholder="المرجع (الراوي / الكتاب)" value={hRef} onChange={(e) => setHRef(e.target.value)} />
            <Textarea placeholder="الشرح (اختياري)" value={hTafsir} onChange={(e) => setHTafsir(e.target.value)} />
            <Button
              className="w-full"
              onClick={async () => {
                if (!hText.trim() || !hRef.trim()) return toast.error("النص والمرجع مطلوبان");
                const { error } = await supabase
                  .from("hadiths")
                  .insert({ text: hText.trim(), ref: hRef.trim(), tafsir: hTafsir.trim() || null });
                if (error) return toast.error("تعذّر الحفظ");
                setHText("");
                setHRef("");
                setHTafsir("");
                toast.success("تمت الإضافة ✅");
                qc.invalidateQueries({ queryKey: ["hadiths"] });
                hadiths.refetch();
              }}
            >
              إضافة الحديث
            </Button>

            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-xs font-bold text-muted-foreground">الأحاديث المنشورة</p>
              {(hadiths.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">لا توجد أحاديث</p>
              ) : (
                (hadiths.data ?? []).map((h) => (
                  <div key={h.id} className="flex items-start justify-between gap-2 rounded-xl bg-surface-2 p-2">
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm">{h.text}</p>
                      <p className="text-[11px] text-muted-foreground">{h.ref}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="shrink-0"
                      onClick={() => removeRow("hadiths", h.id, "hadiths", "الحديث")}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>


          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">📢 إضافة إعلان</h3>
            <Input placeholder="عنوان الإعلان" value={aTitle} onChange={(e) => setATitle(e.target.value)} />
            <Textarea placeholder="محتوى الإعلان" value={aContent} onChange={(e) => setAContent(e.target.value)} />
            <label className="block text-xs text-muted-foreground">
              صورة الإعلان (اختياري)
              <Input
                type="file"
                accept="image/*"
                className="mt-1"
                onChange={(e) => setAImage(e.target.files?.[0] ?? null)}
              />
            </label>
            <Button
              className="w-full"
              disabled={busy}
              onClick={async () => {
                if (!aTitle.trim() || !aContent.trim() || !user) return toast.error("كل الحقول مطلوبة");
                setBusy(true);
                try {
                  const imageUrl = aImage ? await uploadImage(aImage, "announcements") : null;
                  const { error } = await supabase.from("announcements").insert({
                    title: aTitle.trim(),
                    content: aContent.trim(),
                    created_by: (profile?.name?.trim() || user.email || "الإدارة"),
                    image_url: imageUrl,
                  });
                  if (error) throw new Error(error.message);
                  // إشعار التطبيق — مش بيوقف النشر لو فشل
                  void (async () => {
                    try {
                      const { data: sess } = await supabase.auth.getSession();
                      const tk = sess?.session?.access_token;
                      if (!tk) return;
                      await fetch("/api/push/notify", {
                        method: "POST",
                        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tk}` },
                        body: JSON.stringify({
                          title: "إعلان جديد على منصتك 📢",
                          body: aTitle.trim().slice(0, 160),
                          kind: "announcement",
                          url: "/announcements",
                        }),
                      });
                    } catch {
                      /* الإشعار اختياري */
                    }
                  })();
                  setATitle("");
                  setAContent("");
                  setAImage(null);
                  toast.success("تم نشر الإعلان ✅");
                  qc.invalidateQueries({ queryKey: ["announcements"] });
                  anns.refetch();
                } catch {
                  toast.error("تعذّر الحفظ");
                } finally {
                  setBusy(false);
                }
              }}
            >
              نشر الإعلان
            </Button>

            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-xs font-bold text-muted-foreground">الإعلانات المنشورة</p>
              {(anns.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">لا توجد إعلانات</p>
              ) : (
                (anns.data ?? []).map((a) => (
                  <div key={a.id} className="flex items-start justify-between gap-2 rounded-xl bg-surface-2 p-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{a.title}</p>
                      <p className="line-clamp-2 text-[11px] text-muted-foreground">{a.content}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="shrink-0"
                      onClick={() => removeRow("announcements", a.id, "announcements", "الإعلان")}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>

        </TabsContent>

        {/* TEACHERS */}
        <TabsContent value="teachers" className="space-y-4">
          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">🎬 إضافة لينك مدرس</h3>
            <Input placeholder="اسم المدرس" value={tName} onChange={(e) => setTName(e.target.value)} />
            <Input placeholder="المادة" value={tSubject} onChange={(e) => setTSubject(e.target.value)} />
            <Input placeholder="رابط القناة" dir="ltr" value={tUrl} onChange={(e) => setTUrl(e.target.value)} />
            <label className="block text-xs text-muted-foreground">
              لوجو المادة (صورة من الجهاز — اختياري)
              <Input
                type="file"
                accept="image/*"
                className="mt-1"
                onChange={(e) => setTIcon(e.target.files?.[0] ?? null)}
              />
            </label>
            <Button
              className="w-full"
              disabled={busy}
              onClick={async () => {
                if (!tName.trim() || !tSubject.trim() || !tUrl.trim())
                  return toast.error("كل الحقول مطلوبة");
                setBusy(true);
                try {
                  const iconUrl = tIcon ? await uploadImage(tIcon, "teachers") : null;
                  const { error } = await supabase.from("youtube_links").insert({
                    name: tName.trim(),
                    subject: tSubject.trim(),
                    url: tUrl.trim(),
                    icon_url: iconUrl,
                  });
                  if (error) throw new Error(error.message);
                  setTName("");
                  setTSubject("");
                  setTUrl("");
                  setTIcon(null);
                  toast.success("تمت الإضافة ✅");
                  qc.invalidateQueries({ queryKey: ["youtube_links"] });
                } catch {
                  toast.error("تعذّر الحفظ");
                } finally {
                  setBusy(false);
                }
              }}
            >
              إضافة اللينك
            </Button>
          </div>

          <div className="space-y-2">
            {(links.data ?? []).map((l) => (
              <div key={l.id} className="flex items-center justify-between rounded-xl bg-card p-3">
                <div className="flex items-center gap-2">
                  <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/20 text-xl">
                    {l.icon_url ? (
                      <img src={l.icon_url} alt={l.subject} loading="lazy" className="size-full object-cover" />
                    ) : (
                      l.icon || "🎬"
                    )}
                  </span>
                  <div>
                    <p className="font-bold">{l.name}</p>
                    <p className="text-xs text-muted-foreground">{l.subject}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={async () => {
                    const { error } = await supabase.from("youtube_links").delete().eq("id", l.id);
                    if (error) return toast.error("تعذّر الحذف");
                    toast.success("تم الحذف");
                    qc.invalidateQueries({ queryKey: ["youtube_links"] });
                  }}
                >
                  حذف
                </Button>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* COURSES / VIDEOS / MATERIALS */}
        <TabsContent value="courses" className="space-y-4">
          {/* new course */}
          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">🎓 إضافة كورس</h3>
            <Input placeholder="اسم الكورس" value={cTitle} onChange={(e) => setCTitle(e.target.value)} />
            <Textarea
              placeholder="وصف بسيط للكورس (اختياري)"
              value={cDesc}
              onChange={(e) => setCDesc(e.target.value)}
            />
            <Select value={cTeacher} onValueChange={setCTeacher}>
              <SelectTrigger><SelectValue placeholder="المدرس صاحب الكورس" /></SelectTrigger>
              <SelectContent>
                {(links.data ?? []).map((l) => (
                  <SelectItem key={l.id} value={l.id}>{l.name} — {l.subject}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <label className="block text-xs text-muted-foreground">
              غلاف الكورس (اختياري)
              <Input
                type="file"
                accept="image/*"
                className="mt-1"
                onChange={(e) => setCCover(e.target.files?.[0] ?? null)}
              />
            </label>
            <Button className="w-full" disabled={busy} onClick={addCourse}>إضافة الكورس</Button>
          </div>

          <div className="space-y-2">
            {(courses.data ?? []).map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 rounded-xl bg-card p-3">
                <div className="min-w-0">
                  <p className="truncate font-bold">{c.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {(c as { youtube_links?: { name?: string } }).youtube_links?.name ?? "—"}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button asChild size="sm" variant="secondary">
                    <Link to="/courses/$courseId" params={{ courseId: c.id }}>
                      <Eye className="size-4" />
                    </Link>
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => removeCourseRow("courses", c.id, c.title)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* new video */}
          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">▶️ إضافة فيديو</h3>
            <Input placeholder="عنوان الفيديو" value={vTitle} onChange={(e) => setVTitle(e.target.value)} />
            <Select value={vKind} onValueChange={(v) => setVKind(v as "youtube" | "facebook" | "file")}>
              <SelectTrigger><SelectValue placeholder="نوع الفيديو" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="youtube">يوتيوب</SelectItem>
                <SelectItem value="facebook">فيسبوك</SelectItem>
                <SelectItem value="file">ملف من الجهاز</SelectItem>
              </SelectContent>
            </Select>
            {vKind === "file" ? (
              <label className="block text-xs text-muted-foreground">
                ملف الفيديو
                <Input
                  type="file"
                  accept="video/*"
                  className="mt-1"
                  onChange={(e) => setVFile(e.target.files?.[0] ?? null)}
                />
              </label>
            ) : (
              <Input placeholder="رابط الفيديو" dir="ltr" value={vUrl} onChange={(e) => setVUrl(e.target.value)} />
            )}
            <Select value={vTeacher} onValueChange={setVTeacher}>
              <SelectTrigger><SelectValue placeholder="المدرس" /></SelectTrigger>
              <SelectContent>
                {(links.data ?? []).map((l) => (
                  <SelectItem key={l.id} value={l.id}>{l.name} — {l.subject}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select value={vGrade} onValueChange={setVGrade}>
                <SelectTrigger><SelectValue placeholder="الصف (اختياري)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">من غير صف</SelectItem>
                  {GRADES.map((g) => (
                    <SelectItem key={g} value={g}>{g}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={vSubject} onValueChange={setVSubject}>
                <SelectTrigger><SelectValue placeholder="المادة (اختياري)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">من غير مادة</SelectItem>
                  {(subjectOptions.data ?? []).map((sub) => (
                    <SelectItem key={sub.id} value={sub.id}>{sub.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={vSection} onValueChange={setVSection}>
                <SelectTrigger><SelectValue placeholder="المسار (اختياري)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">من غير مسار</SelectItem>
                  <SelectItem value="كل المسارات">كل المسارات</SelectItem>
                  {TRACKS.flatMap((t) => t.paths).map((path) => (
                    <SelectItem key={path.name} value={path.name}>{path.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={vTerm} onValueChange={setVTerm}>
                <SelectTrigger><SelectValue placeholder="الترم (اختياري)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">من غير ترم</SelectItem>
                  <SelectItem value="الترم الأول">الترم الأول</SelectItem>
                  <SelectItem value="الترم الثاني">الترم الثاني</SelectItem>
                  <SelectItem value="العام الدراسي كامل">العام الدراسي كامل</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-xl bg-surface p-3">
              <p className="mb-2 text-xs font-bold text-muted-foreground">
                الكورسات اللي الفيديو يتحط فيها (تقدر تختار أكتر من واحد)
              </p>
              {(courses.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">ضيف كورس الأول 😅</p>
              ) : (
                <div className="space-y-1">
                  {(courses.data ?? []).map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-[hsl(var(--primary))]"
                        checked={vCourses.includes(c.id)}
                        onChange={(e) =>
                          setVCourses((prev) =>
                            e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id),
                          )
                        }
                      />
                      {c.title}
                    </label>
                  ))}
                </div>
              )}
            </div>
            {vCourses.length === 1 && (
              <div className="rounded-xl bg-surface p-3">
                <p className="mb-2 text-xs font-bold text-muted-foreground">
                  الجزء اللي الفيديو يتحط فيه (اختياري)
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Select value={vPart || "none"} onValueChange={(v) => setVPart(v === "none" ? "" : v)}>
                    <SelectTrigger className="h-10 sm:flex-1">
                      <SelectValue placeholder="من غير جزء" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">من غير جزء</SelectItem>
                      {(courseParts.data ?? [])
                        .filter((p) => p.course_id === vCourses[0])
                        .map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.title}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <div className="flex gap-2">
                    <Input
                      className="h-10 flex-1"
                      placeholder="اسم جزء جديد"
                      value={newPartTitle}
                      onChange={(e) => setNewPartTitle(e.target.value)}
                    />
                    <Button type="button" variant="secondary" className="h-10 shrink-0" onClick={addCoursePart} disabled={busy}>
                      ضيف
                    </Button>
                  </div>
                </div>
              </div>
            )}
            <label className="flex items-center gap-2 rounded-xl bg-surface p-3 text-sm font-bold">
              <input type="checkbox" className="size-4" checked={vDownload} onChange={(e) => setVDownload(e.target.checked)} />
              اسمح للطلاب بتنزيل الفيديو (لو مش متعلّم يبقى محمي 🔒)
            </label>
            {progress !== null && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-success transition-all" style={{ width: `${progress}%` }} />
              </div>
            )}
            <Button className="w-full" disabled={busy} onClick={addVideo}>إضافة الفيديو</Button>
          </div>

          <div className="space-y-2">
            {(videosList.data ?? []).map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-2 rounded-xl bg-card p-3">
                <div className="flex min-w-0 items-center gap-2">
                  <PlayCircle className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate font-bold">{v.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {v.kind} • {(v as { youtube_links?: { name?: string } }).youtube_links?.name ?? "—"}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => removeCourseRow("videos", v.id, v.title, v.kind === "file" ? v.url : null)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>

          {/* new material */}
          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">📎 رفع ملف (PDF أو غيره)</h3>
            <Input placeholder="اسم الملف" value={matTitle} onChange={(e) => setMatTitle(e.target.value)} />
            <Input type="file" onChange={(e) => setMatFile(e.target.files?.[0] ?? null)} />
            <Input
              placeholder="أو لينك ملف خارجي (درايف/ميديا فاير) — اختياري"
              value={matLink}
              onChange={(e) => setMatLink(e.target.value)}
              dir="ltr"
            />
            <Select value={matTeacher} onValueChange={setMatTeacher}>
              <SelectTrigger><SelectValue placeholder="مرتبط بمدرس (اختياري)" /></SelectTrigger>
              <SelectContent>
                {(links.data ?? []).map((l) => (
                  <SelectItem key={l.id} value={l.id}>{l.name} — {l.subject}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={matCourse} onValueChange={setMatCourse}>
              <SelectTrigger><SelectValue placeholder="مرتبط بكورس (اختياري)" /></SelectTrigger>
              <SelectContent>
                {(courses.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={matVideo} onValueChange={setMatVideo}>
              <SelectTrigger><SelectValue placeholder="مرتبط بفيديو/مراجعة معينة (اختياري)" /></SelectTrigger>
              <SelectContent>
                {(videosList.data ?? []).map((v) => (
                  <SelectItem key={v.id} value={v.id}>{v.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button className="w-full" disabled={busy} onClick={addMaterial}>إضافة الملف</Button>
          </div>

          <div className="space-y-2">
            {(materialsList.data ?? []).map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 rounded-xl bg-card p-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Paperclip className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate font-bold">{m.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {(m as { courses?: { title?: string } }).courses?.title ??
                        (m as { youtube_links?: { name?: string } }).youtube_links?.name ??
                        "ملف عام"}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => removeCourseRow("materials", m.id, m.title, m.file_url)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="subject_chats" className="space-y-4">
          <AdminSubjectChats />
        </TabsContent>

        {/* MODERATORS */}
        <TabsContent value="mods" className="space-y-4">
          {isSuperAdmin && (
          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">🛡️ إضافة مشرف بالرقم</h3>
            <p className="text-xs text-muted-foreground">
              الإشراف بالأرقام بس: اكتب رقم الموبايل. لو الحساب موجود هيتحوّل لمشرف، ولو مش موجود هنعمله حساب جديد.
            </p>
            <Input placeholder="اسم المشرف (اختياري)" value={mName} onChange={(e) => setMName(e.target.value)} />
            <Input
              dir="ltr"
              inputMode="numeric"
              placeholder="01xxxxxxxxx"
              value={mPhone}
              onChange={(e) => setMPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
            />
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={mNoPass}
                onChange={(e) => setMNoPass(e.target.checked)}
                className="size-4 accent-primary"
              />
              من غير باسورد — لو الحساب موجود، باسورده الحالي يفضل زي ما هو
            </label>
            {!mNoPass && (
              <PasswordInput value={mPass} onChange={setMPass} placeholder="باسورد الأدمن" showRules />
            )}
            <Button
              className="w-full"
              disabled={busy}
              onClick={async () => {
                if (!/^01\d{9}$/.test(mPhone)) return toast.error("اكتب رقم موبايل صح (11 رقم يبدأ بـ 01)");
                if (!mNoPass) {
                  const pwErr = passwordError(mPass);
                  if (pwErr) return toast.error(pwErr);
                }

                setBusy(true);
                try {
                  await callAddAdminByPhone({
                    data: {
                      phone: mPhone,
                      name: mName.trim() || undefined,
                      password: mNoPass ? undefined : mPass,
                    },
                  });
                  await logActivity(user?.id, "إضافة مشرف", mPhone);
                  setMName("");
                  setMPhone("");
                  setMPass("");
                  toast.success("تمت إضافة المشرف ✅");
                  admins.refetch();
                  students.refetch();
                } catch (e) {
                  toast.error(errorText(e, "تعذّرت إضافة المشرف"), { duration: 8000 });
                } finally {
                  setBusy(false);
                }
              }}
            >
              إضافة مشرف
            </Button>
          </div>
          )}

          <div className="space-y-2">
            {(admins.data ?? []).map((a) => {
              const isBoss = a.isOwner;
              if (isBoss)
                return (
                  <div key={a.id} className="relative overflow-hidden rounded-2xl border-2 border-primary bg-gradient-to-l from-primary/25 via-card to-card p-4 shadow-card">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-2xl text-primary-foreground">👑</span>
                        <div className="min-w-0">
                          <p dir="ltr" className="text-right text-xs font-extrabold uppercase tracking-[0.2em] text-primary">Main Admin</p>
                          <p className="truncate font-extrabold">{a.name}</p>
                          <p className="truncate text-xs text-muted-foreground" dir="ltr">{a.email}</p>
                        </div>
                      </div>
                      <Button size="sm" variant="destructive" onClick={() => toast.error("ده الأدمن الرئيسي يا كلب 🐕 محدش ليه الشرف يحذفه")}>
                        حذف
                      </Button>
                    </div>
                  </div>
                );
              return (
              <div key={a.id} className="flex items-center justify-between rounded-xl bg-card p-3">
                <div>
                  <p className="font-bold">{a.name}</p>
                  <p className="text-xs text-muted-foreground" dir="ltr">
                    {a.phone || "من غير رقم"}
                  </p>
                </div>
                {isSuperAdmin && a.id !== user?.id && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={async () => {
                      try {
                        await callRemoveAdmin({ data: { userId: a.id } });
                        toast.success("تم إلغاء الإشراف");
                        admins.refetch();
                      } catch {
                        toast.error("تعذّر التعديل");
                      }
                    }}
                  >
                    إلغاء الإشراف
                  </Button>
                )}
              </div>
              );
            })}
          </div>
        </TabsContent>

        {/* PASSWORD RESET REQUESTS */}
        <TabsContent value="passwords" className="space-y-3">
          <div className="rounded-2xl bg-card p-4 shadow-card">
            <p className="text-sm font-extrabold">👀 زوار الصفحات العامة</p>
            {views.isError && (
              <p className="mt-1 text-[10px] text-destructive">
                {views.error instanceof Error ? views.error.message : "تعذّر تحميل الأرقام"}
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-surface px-2 py-3">
                <p className="text-xl font-extrabold">{views.data?.guestsAll ?? "—"}</p>
                <p className="text-[11px] text-muted-foreground">زوار غير مسجلين (إجمالي)</p>
              </div>
              <div className="rounded-xl bg-surface px-2 py-3">
                <p className="text-xl font-extrabold">{views.data?.guestsToday ?? "—"}</p>
                <p className="text-[11px] text-muted-foreground">زوار غير مسجلين (النهارده)</p>
              </div>
              <div className="rounded-xl bg-surface px-2 py-3">
                <p className="text-xl font-extrabold">{views.data?.usersAll ?? "—"}</p>
                <p className="text-[11px] text-muted-foreground">مسجلين شافوا الصفحات العامة (إجمالي)</p>
              </div>
              <div className="rounded-xl bg-surface px-2 py-3">
                <p className="text-xl font-extrabold">{views.data?.usersToday ?? "—"}</p>
                <p className="text-[11px] text-muted-foreground">مسجلين (النهارده)</p>
              </div>
            </div>
          </div>
          <div className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
            <p className="text-sm font-extrabold">🔗 توليد لينك استرجاع</p>
            <p className="text-[11px] leading-5 text-muted-foreground">
              بيدوّر على الطالب برقمه، بيولّد لينك استرجاع حقيقي صالح للمدة اللي تختارها،
              وبيطلع زرار واتساب فيه اللينك جاهز. مش بيعمل حساب جديد لو الرقم مش مسجّل.
            </p>
            <Input
              placeholder="اسم الطالب (اختياري)"
              value={genName}
              onChange={(e) => setGenName(e.target.value)}
            />
            <Input
              placeholder="رقم التليفون — مثال 01096642281"
              value={genPhone}
              onChange={(e) => setGenPhone(e.target.value)}
              inputMode="tel"
              dir="ltr"
            />
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold">صلاحية اللينك (ساعات)</span>
              <Input
                type="number"
                min={1}
                max={24}
                value={genHours}
                onChange={(e) => setGenHours(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
                className="w-24 text-center"
                dir="ltr"
              />
            </div>
            <Button
              className="w-full"
              disabled={genBusy || genPhone.replace(/\D/g, "").length < 8}
              onClick={async () => {
                setGenBusy(true);
                setGenResult(null);
                try {
                  const res = await adminGenerateResetLink({
                    data: { name: genName.trim() || undefined, phone: genPhone.trim(), hours: genHours },
                  });
                  if (!res.ok) {
                    toast.error(
                      res.reason === "no_account"
                        ? "الرقم ده مش مسجّل في المنصة"
                        : "تعذّر توليد اللينك — جرّب تاني",
                    );
                    return;
                  }
                  setGenResult(res);
                  await logActivity(user?.id, "ولّد لينك استرجاع", `${res.name} — ${res.phone}`);
                  toast.success("اللينك اتولّد");
                } catch {
                  toast.error("تعذّر توليد اللينك");
                } finally {
                  setGenBusy(false);
                }
              }}
            >
              {genBusy ? "بنولّد…" : "ولّد اللينك"}
            </Button>
          </div>

          {genResult?.ok && (
            <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
              <p className="text-xs text-muted-foreground">
                الطالب: <span className="font-bold text-foreground">{genResult.name || "طالب"}</span>{" "}
                <span dir="ltr">· {genResult.phone}</span>
              </p>
              <div className="rounded-xl bg-surface px-3 py-3">
                <p className="text-[11px] text-muted-foreground">
                  لينك الاسترجاع — صالح {genResult.hours} ساعة
                </p>
                <p className="mt-1 break-all text-[11px] font-bold" dir="ltr">
                  {genResult.link}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(genResult.link);
                      toast.success("اللينك اتنسخ");
                    } catch {
                      toast.error("مقدرناش ننسخ — انسخه بإيدك من فوق");
                    }
                  }}
                >
                  انسخ اللينك
                </Button>
                <Button asChild>
                  <a href={genResult.url} target="_blank" rel="noreferrer">
                    ابعت على واتساب
                  </a>
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="resets" className="space-y-2">
          <div className="space-y-2 rounded-2xl bg-card p-3 shadow-card">
            <p className="text-sm font-extrabold">🔑 ابعت لينك استرجاع لطالب</p>
            <p className="text-[11px] text-muted-foreground">
              بيتولّد لينك صالح ساعة، وبينزل في الطابور عشان يتبعت على واتساب رقمه. مفيش باسورد بيتولّد ولا بيتشال.
            </p>
            <Input
              placeholder="دوّر بالاسم أو رقم الهاتف"
              value={resetQ}
              onChange={(e) => setResetQ(e.target.value)}
            />
            {resetQ.trim().length >= 2 && (
              <div className="max-h-64 space-y-1 overflow-y-auto">
                {((students.data ?? []) as Array<{ id: string; name: string | null; phone: string | null }>)
                  .filter(
                    (s) =>
                      (s.name ?? "").includes(resetQ.trim()) ||
                      (s.phone ?? "").includes(resetQ.trim()),
                  )
                  .slice(0, 12)
                  .map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate">
                        {s.name || "طالب"}{" "}
                        <span className="text-muted-foreground" dir="ltr">
                          {s.phone ?? "—"}
                        </span>
                      </span>
                      <Button size="sm" variant="secondary" onClick={() => void sendResetLink(s.name, s.phone)}>
                        ابعت لينك
                      </Button>
                    </div>
                  ))}
              </div>
            )}
          </div>
          {(resets.data ?? []).length === 0 ? (
            <EmptyState text="لا توجد طلبات استعادة كلمة مرور" />
          ) : (
            (resets.data ?? []).map((r) => (
              <div key={r.id} className="rounded-xl bg-card p-3">
                <div className="flex items-center justify-between">
                  <p className="font-bold">{r.name || "طالب"}</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      r.status === "link_ready"
                        ? "bg-success/20 text-success"
                        : r.status === "no_account" || r.status === "failed"
                          ? "bg-destructive/20 text-destructive"
                          : r.status === "expired"
                            ? "bg-muted text-muted-foreground"
                            : "bg-warning/20 text-warning"
                    }`}
                  >
                    {r.status === "link_ready"
                      ? "اللينك جاهز"
                      : r.status === "no_account"
                        ? "مفيش حساب"
                        : r.status === "failed"
                          ? "فشل"
                          : r.status === "expired"
                            ? "منتهي"
                            : r.status === "sent" || r.status === "done"
                              ? "اتبعت"
                              : "بيتجهّز"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground" dir="ltr">
                  {r.phone}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {new Date(r.created_at).toLocaleString("ar-EG")}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {resetLinkFresh(r) ? (
                    <Button
                      size="sm"
                      onClick={async () => {
                        // اللينك بيتجاب من السيرفر لحظة الضغط بس (مش في القائمة)
                        try {
                          const res = await adminResetWhatsAppUrl({ data: { id: r.id } });
                          if (!res.ok) {
                            toast.error(
                              res.reason === "expired"
                                ? "اللينك خلص — اعمل واحد جديد"
                                : "مفيش لينك جاهز للطلب ده",
                            );
                            return;
                          }
                          window.open(res.url, "_blank", "noopener,noreferrer");
                          const { error } = await supabase
                            .from("password_reset_requests")
                            .update({ status: "sent", updated_at: new Date().toISOString() })
                            .eq("id", r.id);
                          if (!error) {
                            await logActivity(user?.id, "بعت لينك استرجاع على واتساب", r.phone ?? "");
                            resets.refetch();
                          }
                        } catch {
                          toast.error("تعذّر تجهيز لينك الواتساب");
                        }
                      }}
                    >
                      واتساب + اللينك
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" disabled className="text-[11px]">
                      {r.status === "sent" || r.status === "done"
                        ? "اتبعت بالفعل"
                        : "اللينك خلص — اعمل واحد جديد"}
                    </Button>
                  )}
                  {!resetLinkFresh(r) && r.status !== "no_account" && r.status !== "failed" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void sendResetLink(r.name, r.phone)}
                    >
                      لينك جديد
                    </Button>
                  )}
                  {r.status !== "sent" && r.status !== "done" && (
                    <Button
                      size="sm"
                      onClick={async () => {
                        const { error } = await supabase
                          .from("password_reset_requests")
                          .update({ status: "sent" })
                          .eq("id", r.id);
                        if (error) return toast.error(errorText(error, "تعذّر التعديل"));
                        await logActivity(user?.id, "معالجة طلب كلمة مرور", r.phone ?? "");
                        resets.refetch();
                      }}
                    >
                      تم الحل
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
          <p className="pt-2 text-center text-[11px] text-muted-foreground" dir="ltr">
            WhatsApp: {SUPPORT_WHATSAPP}
          </p>
        </TabsContent>

        {/* CHAT MODERATION */}
        <TabsContent value="chat" className="space-y-4">
          <div className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">🧹 إدارة الدردشة</h3>
            <p className="text-xs text-muted-foreground">
              مسح كل رسائل الغرفة العامة نهائيًا.
            </p>
            <Button
              variant="destructive"
              className="w-full"
              onClick={async () => {
                if (!confirm("مسح كل رسائل الدردشة؟")) return;
                try {
                  await callClearChat({ data: undefined });
                  await logActivity(user?.id, "مسح الدردشة");
                  toast.success("تم مسح الشات");
                } catch (e) {
                  toast.error(errorText(e, "تعذّر المسح"));
                }
              }}
            >
              <Trash2 className="ml-1 size-4" /> مسح الشات بالكامل
            </Button>
          </div>

          {isSuperAdmin && (
          <div className="space-y-3 rounded-2xl bg-card p-4 shadow-card">

            <h3 className="font-extrabold">🚫 الكلمات الممنوعة</h3>
            <p className="text-xs text-muted-foreground">
              أي رسالة تحتوي على كلمة من القائمة يتم منعها وتسجيل محاولة الطالب.
            </p>
            <div className="flex gap-2">
              <Input
                placeholder="أضف كلمة ممنوعة"
                value={newWord}
                onChange={(e) => setNewWord(e.target.value)}
              />
              <Button
                onClick={async () => {
                  const w = newWord.trim().toLowerCase();
                  if (!w) return;
                  const { error } = await supabase.from("banned_words").insert({ word: w });
                  if (error) return toast.error(errorText(error, "تعذّر الإضافة"));
                  setNewWord("");
                  await logActivity(user?.id, "إضافة كلمة ممنوعة", w);
                  toast.success("تمت الإضافة");
                  bannedWords.refetch();
                }}
              >
                إضافة
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {(bannedWords.data ?? []).map((w) => (
                <span
                  key={w.id}
                  className="flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1 text-xs"
                >
                  {w.word}
                  <button
                    aria-label="حذف"
                    className="text-destructive"
                    onClick={async () => {
                      const { error } = await supabase.from("banned_words").delete().eq("id", w.id);
                      if (error) return toast.error(errorText(error, "تعذّر الحذف"));
                      bannedWords.refetch();
                    }}
                  >
                    ✕
                  </button>
                </span>
              ))}
              {(bannedWords.data ?? []).length === 0 && (
                <p className="text-xs text-muted-foreground">لا توجد كلمات ممنوعة</p>
              )}
            </div>
          </div>
          )}

        </TabsContent>

        <TabsContent value="quizzes"><AdminQuizzes /></TabsContent>
       <TabsContent value="ai_assistant" className="space-y-4">
  <AdminAiAssistantBox />
</TabsContent>

 <TabsContent value="progress"><AdminProgress /></TabsContent>
        <TabsContent value="book_stats"><AdminBookEvents /></TabsContent>
        <TabsContent value="dms"><AdminDirectMessages /></TabsContent>
        <TabsContent value="ai_usage"><AdminAiUsage /></TabsContent>

        {/* SUPER ADMIN LOG */}
        <TabsContent value="log" className="space-y-2">
          {(adminLog.data ?? []).length === 0 ? (
            <EmptyState text="لا يوجد سجل نشاط للمشرفين" />
          ) : (
            (adminLog.data ?? []).map((a) => (
              <div key={a.id} className="rounded-xl bg-card p-3 text-sm">
                <p className="font-bold">
                  {a.name} <span className="text-xs text-muted-foreground">({a.email})</span>
                </p>
                <p className="text-muted-foreground">
                  {a.event} {a.detail ? `— ${a.detail}` : ""}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {new Date(a.created_at).toLocaleString("ar-EG")}
                </p>
              </div>
            ))
          )}
        </TabsContent>
      </Tabs>

      </div>
    </AppShell>
  );
}

// محادثات أبو العريف ✨ (المرحلة ٣) — عرض للقراءة فقط للأدمن
function AdminAiConversations() {
  const [openId, setOpenId] = useState<string | null>(null);

  const convos = useQuery({
    queryKey: ["admin", "ai-conversations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ai_conversations")
        .select("id, user_id, title, created_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((c) => c.user_id))];
      const { data: people } = await supabase.from("profiles").select("id, name").in("id", ids);
      const names = new Map((people ?? []).map((p) => [p.id, p.name || "طالب"]));
      return (data ?? []).map((c) => ({ ...c, student: names.get(c.user_id) || "طالب" }));
    },
  });

  const msgs = useQuery({
    queryKey: ["admin", "ai-messages", openId],
    enabled: !!openId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ai_messages")
        .select("id, role, content, created_at, attachments")
        .eq("conversation_id", openId as string)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="text-sm font-bold">محادثات أبو العريف ✨</p>
        <p className="text-xs text-muted-foreground mt-1">
          كل محادثة الطالب مع «أبو العريف ✨» بتتحفظ هنا. اضغط على أي محادثة تشوف الرسايل.
        </p>
      </Card>

      {convos.isLoading && <p className="text-sm text-muted-foreground">جاري التحميل…</p>}
      {convos.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">مفيش محادثات محفوظة لحد دلوقتي.</p>
      )}

      <div className="space-y-2">
        {(convos.data ?? []).map((c) => (
          <div key={c.id} className="rounded-xl border border-border bg-card p-3">
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 text-right"
              onClick={() => setOpenId(openId === c.id ? null : c.id)}
            >
              <span className="text-sm font-medium truncate">{c.title}</span>
              <span className="text-[11px] text-muted-foreground shrink-0">
                {c.student} · {new Date(c.updated_at).toLocaleString("ar-EG")}
              </span>
            </button>

            {openId === c.id && (
              <div className="mt-3 space-y-2 border-t border-border pt-3">
                {msgs.isLoading && <p className="text-xs text-muted-foreground">جاري التحميل…</p>}
                {(msgs.data ?? []).map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg p-2 text-xs whitespace-pre-wrap ${
                      m.role === "user" ? "bg-primary/10" : "bg-muted/50"
                    }`}
                  >
                    <span className="block text-[10px] text-muted-foreground mb-1">
                      {m.role === "user" ? "الطالب" : "المساعد"} ·{" "}
                      {new Date(m.created_at).toLocaleString("ar-EG")}
                    </span>
                    {m.content}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// تصنيف كتاب: الصف + النظام + الشعبة/المسار + المادة + الترم
function BookTaxonomyEditor({
  book,
  onSaved,
}: {
  book: {
    id: string;
    grade: string | null;
    book_type: string;
    section: string | null;
    subject_id: string | null;
    term: string | null;
    subject: string;
  };
  onSaved: () => void;
}) {
  const [grade, setGrade] = useState(book.grade ?? "none");
  const [bookType, setBookType] = useState(book.book_type || "عام");
  const [section, setSection] = useState(book.section ?? "none");
  const [subjectName, setSubjectName] = useState("");
  const [term, setTerm] = useState(book.term ?? "none");
  const [busy, setBusy] = useState(false);

  const { data: subjects } = useQuery({
    queryKey: ["admin", "subjects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("subjects").select("id, name").order("name");
      if (error) throw error;
      return data;
    },
  });

  async function save() {
    setBusy(true);
    try {
      // المادة بتتبعت بس لو المستخدم اختار/كتب حاجة، عشان ما نمسحش ربطها بالغلط
      const chosenSubject = subjectName.trim();
      const { error } = await supabase.rpc("set_book_taxonomy", {
        p_book_id: book.id,
        p_grade: grade === "none" ? "" : grade,
        p_book_type: bookType,
        p_section: section === "none" ? "" : section,
        ...(chosenSubject ? { p_subject_name: chosenSubject } : {}),
        p_term: term === "none" ? "" : term,
      });
      if (error) throw error;
      toast.success("اتحفظ التصنيف");
      onSaved();
    } catch (err) {
      toast.error(errorText(err, "تعذّر حفظ التصنيف"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 rounded-xl border border-border bg-muted/30 p-3">
      <p className="text-xs font-bold">تصنيف الكتاب</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Select value={grade} onValueChange={setGrade}>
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

        <Select value={bookType} onValueChange={setBookType}>
          <SelectTrigger>
            <SelectValue placeholder="النظام" />
          </SelectTrigger>
          <SelectContent>
            {Array.from(
              new Set([
                ...bookTypesForGrade(grade === "none" ? null : grade),
                ...(bookType ? [bookType] : []),
              ]),
            ).map((t) => (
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
            <SelectItem value="none">من غير شعبة</SelectItem>
            {sectionsForType(bookType).map((sec) => (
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
            <SelectItem value="none">من غير ترم</SelectItem>
            <SelectItem value="الترم الأول">الترم الأول</SelectItem>
            <SelectItem value="الترم الثاني">الترم الثاني</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={subjectName || "__none"} onValueChange={(v) => setSubjectName(v === "__none" ? "" : v)}>
          <SelectTrigger className="flex-1">
            <SelectValue placeholder="المادة" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">من غير تغيير</SelectItem>
            {(subjects ?? []).map((s) => (
              <SelectItem key={s.id} value={s.name}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          className="flex-1"
          placeholder="أو اكتب مادة جديدة"
          value={subjectName}
          onChange={(e) => setSubjectName(e.target.value)}
        />
        <Button size="sm" onClick={save} disabled={busy}>
          {busy ? "جاري الحفظ…" : "حفظ التصنيف"}
        </Button>
      </div>
    </div>
  );
}
