import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, EmptyState } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addAdmin, listAdmins, removeAdmin } from "@/lib/admin.functions";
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
    const { error } = await supabase.from("books").insert({
      title: title.trim(),
      subject: subject.trim(),
      file_url: path,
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

  // ---- image upload helper (private bucket + long-lived signed url)
  async function uploadImage(file: File, prefix: string) {
    const path = `${prefix}/${Date.now()}-${file.name.replace(/\s+/g, "-")}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
    if (error) throw new Error(error.message);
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

  // ---- moderators
  const callListAdmins = useServerFn(listAdmins);
  const callAddAdmin = useServerFn(addAdmin);
  const callRemoveAdmin = useServerFn(removeAdmin);
  const admins = useQuery({
    queryKey: ["admin", "admins"],
    enabled: isAdmin,
    queryFn: () => callListAdmins({ data: undefined }),
  });
  const [mEmail, setMEmail] = useState("");
  const [mName, setMName] = useState("");
  const [mPass, setMPass] = useState("");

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
        <TabsList className="grid w-full grid-cols-6 bg-surface text-[11px]">
          <TabsTrigger value="books">الكتب</TabsTrigger>
          <TabsTrigger value="students">الطلاب</TabsTrigger>
          <TabsTrigger value="support">الدعم</TabsTrigger>
          <TabsTrigger value="content">المحتوى</TabsTrigger>
          <TabsTrigger value="teachers">المدرسون</TabsTrigger>
          <TabsTrigger value="mods">المشرفون</TabsTrigger>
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
                      <p className="font-bold">{s.name}</p>
                      <p className="text-xs text-muted-foreground" dir="ltr">
                        {s.phone}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {s.grade} • انضم {new Date(s.created_at).toLocaleDateString("ar-EG")}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setOpenStudent((v) => (v === s.id ? null : s.id))}
                    >
                      {openStudent === s.id ? "إخفاء" : "مراقبة"}
                    </Button>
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
                </div>

                {openStudent === s.id && (
                  <div className="mt-3 space-y-1 rounded-lg bg-surface-2 p-3 text-xs">
                    <p className="font-bold">📊 نشاط الطالب</p>
                    <p className="text-muted-foreground" dir="ltr">
                      ID: {s.id.slice(0, 8)}
                    </p>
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
                  </div>
                )}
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
                    created_by: user.id,
                    image_url: imageUrl,
                  });
                  if (error) throw new Error(error.message);
                  setATitle("");
                  setAContent("");
                  setAImage(null);
                  toast.success("تم نشر الإعلان ✅");
                  qc.invalidateQueries({ queryKey: ["announcements"] });
                } catch {
                  toast.error("تعذّر الحفظ");
                } finally {
                  setBusy(false);
                }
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

        {/* MODERATORS */}
        <TabsContent value="mods" className="space-y-4">
          <div className="space-y-2 rounded-2xl bg-card p-4 shadow-card">
            <h3 className="font-extrabold">🛡️ إضافة مشرف جديد</h3>
            <p className="text-xs text-muted-foreground">
              لو الحساب موجود بالفعل هيتحوّل لمشرف، ولو مش موجود هيتعمل له حساب جديد بالبيانات دي.
            </p>
            <Input placeholder="اسم المشرف" value={mName} onChange={(e) => setMName(e.target.value)} />
            <Input
              type="email"
              dir="ltr"
              placeholder="البريد الإلكتروني"
              value={mEmail}
              onChange={(e) => setMEmail(e.target.value)}
            />
            <Input
              type="password"
              placeholder="كلمة المرور (6 أحرف على الأقل)"
              value={mPass}
              onChange={(e) => setMPass(e.target.value)}
            />
            <Button
              className="w-full"
              disabled={busy}
              onClick={async () => {
                if (!mName.trim() || !mEmail.trim() || mPass.length < 6)
                  return toast.error("كل الحقول مطلوبة وكلمة المرور 6 أحرف على الأقل");
                setBusy(true);
                try {
                  await callAddAdmin({
                    data: { name: mName.trim(), email: mEmail.trim(), password: mPass },
                  });
                  setMName("");
                  setMEmail("");
                  setMPass("");
                  toast.success("تمت إضافة المشرف ✅");
                  admins.refetch();
                } catch {
                  toast.error("تعذّرت إضافة المشرف");
                } finally {
                  setBusy(false);
                }
              }}
            >
              إضافة مشرف
            </Button>
          </div>

          <div className="space-y-2">
            {(admins.data ?? []).map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-xl bg-card p-3">
                <div>
                  <p className="font-bold">{a.name}</p>
                  <p className="text-xs text-muted-foreground" dir="ltr">
                    {a.email}
                  </p>
                </div>
                {a.id !== user?.id && (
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
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}
