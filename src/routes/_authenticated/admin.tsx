import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UploadCloud } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "لوحة الإدارة | ابدأ للتعلم" },
      { name: "description", content: "لوحة تحكم المشرفين: الكتب، الطلاب، الدعم، الإعلانات والإحصائيات." },
      { property: "og:title", content: "لوحة الإدارة | ابدأ للتعلم" },
      { property: "og:description", content: "إدارة كاملة لمنصة ابدأ للتعلم." },
    ],
  }),
  component: Admin,
});

function Admin() {
  const { isAdmin, loading, user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (!loading && !isAdmin) {
      toast.error("هذه المنطقة للمشرفين فقط");
      navigate({ to: "/" });
    }
  }, [loading, isAdmin, navigate]);

  const students = useQuery({
    queryKey: ["admin", "students"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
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

  // ---- book upload
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function uploadBook(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !subject.trim() || !file || !user) {
      toast.error("اسم الكتاب والمادة والملف مطلوبة");
      return;
    }
    setBusy(true);
    const path = `${Date.now()}-${file.name.replace(/\s+/g, "-")}`;
    const { error: upErr } = await supabase.storage.from("books").upload(path, file);
    if (upErr) {
      setBusy(false);
      return toast.error("تعذّر رفع الملف");
    }
    const { data: pub } = supabase.storage.from("books").getPublicUrl(path);
    const { error } = await supabase.from("books").insert({
      title: title.trim(),
      subject: subject.trim(),
      file_url: pub.publicUrl,
      created_by: user.id,
    });
    setBusy(false);
    if (error) return toast.error("تعذّر حفظ الكتاب");
    setTitle("");
    setSubject("");
    setFile(null);
    toast.success("تم رفع الكتاب ✅");
    qc.invalidateQueries({ queryKey: ["admin", "books"] });
    qc.invalidateQueries({ queryKey: ["books"] });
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
  const [tName, setTName] = useState("");
  const [tSubject, setTSubject] = useState("");
  const [tUrl, setTUrl] = useState("");
  const [reply, setReply] = useState<Record<string, string>>({});

  if (loading || !isAdmin) return null;

  return (
    <AppShell>
      <h2 className="mb-3 text-lg font-extrabold">🛡️ لوحة التحكم</h2>

      <div className="mb-4 grid grid-cols-4 gap-2 text-center">
        {[
          { l: "الطلاب", v: students.data?.length ?? 0 },
          { l: "الكتب", v: books.data?.length ?? 0 },
          { l: "الدعم", v: tickets.data?.length ?? 0 },
          { l: "القنوات", v: links.data?.length ?? 0 },
        ].map((s) => (
          <div key={s.l} className="rounded-xl bg-card p-3 shadow-card">
            <p className="text-xl font-extrabold text-primary">{s.v}</p>
            <p className="text-[11px] text-muted-foreground">{s.l}</p>
          </div>
        ))}
      </div>

      <Tabs defaultValue="books">
        <TabsList className="grid w-full grid-cols-5 bg-surface">
          <TabsTrigger value="books">الكتب</TabsTrigger>
          <TabsTrigger value="students">الطلاب</TabsTrigger>
          <TabsTrigger value="support">الدعم</TabsTrigger>
          <TabsTrigger value="content">المحتوى</TabsTrigger>
          <TabsTrigger value="teachers">المدرسون</TabsTrigger>
        </TabsList>

        {/* BOOKS */}
        <TabsContent value="books" className="space-y-4">
          <form onSubmit={uploadBook} className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">📤 رفع كتاب PDF</h3>
            <Input placeholder="اسم الكتاب" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input placeholder="المادة" value={subject} onChange={(e) => setSubject(e.target.value)} />
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              <UploadCloud className="size-7" />
              {file ? file.name : "اسحب الملف هنا أو اضغط للاختيار"}
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <Button type="submit" disabled={busy} className="w-full bg-success text-success-foreground hover:bg-success/90">
              رفع الكتاب
            </Button>
          </form>

          <div className="space-y-2">
            {(books.data ?? []).map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-xl bg-card p-3">
                <div>
                  <p className="font-bold">{b.title}</p>
                  <p className="text-xs text-muted-foreground">{b.subject}</p>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={async () => {
                    const { error } = await supabase.from("books").delete().eq("id", b.id);
                    if (error) return toast.error("تعذّر الحذف");
                    toast.success("تم الحذف");
                    qc.invalidateQueries({ queryKey: ["admin", "books"] });
                    qc.invalidateQueries({ queryKey: ["books"] });
                  }}
                >
                  حذف
                </Button>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* STUDENTS */}
        <TabsContent value="students" className="space-y-2">
          {(students.data ?? []).length === 0 ? (
            <EmptyState text="لا يوجد طلاب" />
          ) : (
            (students.data ?? []).map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl bg-card p-3">
                <div>
                  <p className="font-bold">{s.name}</p>
                  <p className="text-xs text-muted-foreground" dir="ltr">
                    {s.phone}
                  </p>
                  <p className="text-xs text-muted-foreground">{s.grade}</p>
                </div>
                <Button
                  size="sm"
                  variant={s.banned ? "secondary" : "destructive"}
                  onClick={async () => {
                    const { error } = await supabase
                      .from("profiles")
                      .update({ banned: !s.banned })
                      .eq("id", s.id);
                    if (error) return toast.error("تعذّر التعديل");
                    toast.success(s.banned ? "تم فك الحظر" : "تم الحظر");
                    qc.invalidateQueries({ queryKey: ["admin", "students"] });
                  }}
                >
                  {s.banned ? "فك الحظر" : "حظر"}
                </Button>
              </div>
            ))
          )}
        </TabsContent>

        {/* SUPPORT */}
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
              }}
            >
              إضافة الآية
            </Button>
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
              }}
            >
              إضافة الحديث
            </Button>
          </div>

          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">📢 إضافة إعلان</h3>
            <Input placeholder="عنوان الإعلان" value={aTitle} onChange={(e) => setATitle(e.target.value)} />
            <Textarea placeholder="محتوى الإعلان" value={aContent} onChange={(e) => setAContent(e.target.value)} />
            <Button
              className="w-full"
              onClick={async () => {
                if (!aTitle.trim() || !aContent.trim() || !user) return toast.error("كل الحقول مطلوبة");
                const { error } = await supabase
                  .from("announcements")
                  .insert({ title: aTitle.trim(), content: aContent.trim(), created_by: user.id });
                if (error) return toast.error("تعذّر الحفظ");
                setATitle("");
                setAContent("");
                toast.success("تم نشر الإعلان ✅");
                qc.invalidateQueries({ queryKey: ["announcements"] });
              }}
            >
              نشر الإعلان
            </Button>
          </div>
        </TabsContent>

        {/* TEACHERS */}
        <TabsContent value="teachers" className="space-y-4">
          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">🎬 إضافة لينك مدرس</h3>
            <Input placeholder="اسم المدرس" value={tName} onChange={(e) => setTName(e.target.value)} />
            <Input placeholder="المادة" value={tSubject} onChange={(e) => setTSubject(e.target.value)} />
            <Input placeholder="رابط القناة" dir="ltr" value={tUrl} onChange={(e) => setTUrl(e.target.value)} />
            <Button
              className="w-full"
              onClick={async () => {
                if (!tName.trim() || !tSubject.trim() || !tUrl.trim())
                  return toast.error("كل الحقول مطلوبة");
                const { error } = await supabase
                  .from("youtube_links")
                  .insert({ name: tName.trim(), subject: tSubject.trim(), url: tUrl.trim() });
                if (error) return toast.error("تعذّر الحفظ");
                setTName("");
                setTSubject("");
                setTUrl("");
                toast.success("تمت الإضافة ✅");
                qc.invalidateQueries({ queryKey: ["youtube_links"] });
              }}
            >
              إضافة اللينك
            </Button>
          </div>

          <div className="space-y-2">
            {(links.data ?? []).map((l) => (
              <div key={l.id} className="flex items-center justify-between rounded-xl bg-card p-3">
                <div>
                  <p className="font-bold">{l.name}</p>
                  <p className="text-xs text-muted-foreground">{l.subject}</p>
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
      </Tabs>
    </AppShell>
  );
}
