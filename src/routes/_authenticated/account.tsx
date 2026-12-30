import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { DesignThemeCard } from "@/components/DesignThemeCard";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DEVELOPERS } from "@/lib/consts";
import { PRESET_AVATARS } from "@/lib/avatars";
import { logActivity } from "@/lib/activity";
import { PasswordInput } from "@/components/PasswordInput";
import { InstallButton } from "@/components/InstallPwa";
import { DhikrSetting } from "@/components/DhikrSetting";
import { UpdateCheck } from "@/components/UpdateCheck";
import { NotificationsSetup } from "@/components/NotificationsSetup";
import { SavedDownloads } from "@/components/SavedDownloads";
import { Lock } from "lucide-react";
import { trackLabel } from "@/lib/tracks";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";


export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({
    meta: [
      { title: "حسابي | منصتك" },
      { name: "description", content: "إدارة بياناتك الشخصية وصورتك وبيانات التواصل على منصتك." },
      { property: "og:title", content: "حسابي | منصتك" },
      { property: "og:description", content: "بياناتك الشخصية على منصتك." },
    ],
  }),
  component: Account,
});

function Account() {
  const { user, profile, isAdmin, refreshProfile, signOut } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  // لغة الدراسة والديانة — الطالب يقدر يغيّرهم من هنا في أي وقت
  const prof = profile as { curriculum_lang?: string | null; religion?: string | null } | null;
  const [lang, setLang] = useState<string>(prof?.curriculum_lang ?? "");
  const [religion, setReligion] = useState<string>(prof?.religion ?? "");
  // البروفايل بيوصل بعد أول رندر — بنعبّي الاختيارات لما يوصل
  useEffect(() => {
    setLang(prof?.curriculum_lang ?? "");
    setReligion(prof?.religion ?? "");
  }, [prof?.curriculum_lang, prof?.religion]);

  // moderators login (hidden until requested)
  const [showAdmin, setShowAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPass, setAdminPass] = useState("");

  async function changeName() {
    if (!name.trim() || !user) return;
    setBusy(true);
    const { error } = await supabase.from("profiles").update({ name: name.trim() }).eq("id", user.id);
    setBusy(false);
    if (error) return toast.error("تعذّر تغيير الاسم");
    await logActivity(user.id, "غيّر الاسم", `${profile?.name ?? "—"} ← ${name.trim()}`);
    setName("");
    await refreshProfile();
    toast.success("تم تغيير الاسم ✅");
  }

  async function saveStudyPrefs() {
    if (!user) return;
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ curriculum_lang: lang || null, religion: religion || null } as never)
      .eq("id", user.id);
    setBusy(false);
    if (error) return toast.error("تعذّر حفظ البيانات");
    await logActivity(user.id, "حدّث لغة الدراسة والديانة", `${lang || "—"} • ${religion || "—"}`);
    await refreshProfile();
    toast.success("تم الحفظ ✅");
  }

  async function saveAvatarUrl(url: string) {
    if (!user) return;
    const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", user.id);
    if (error) return toast.error("تعذّر حفظ الصورة");
    await logActivity(user.id, "غيّر الصورة الشخصية");
    await refreshProfile();
    toast.success("تم تغيير الصورة ✅");
  }


  async function changeAvatar(file: File) {
    if (!user) return;
    setBusy(true);
    const path = `${user.id}/${Date.now()}-${file.name}`;
    const { error: upErr } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
    if (upErr) {
      setBusy(false);
      return toast.error("تعذّر رفع الصورة");
    }
    const { data: signed } = await supabase.storage
      .from("avatars")
      .createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
    await saveAvatarUrl(signed?.signedUrl ?? "");
    setBusy(false);
  }

  async function adminLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!adminEmail.trim() || !adminPass) return toast.error("البريد وكلمة المرور مطلوبان");
    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: adminEmail.trim().toLowerCase(),
      password: adminPass,
    });
    setBusy(false);
    if (error || !data.user) return toast.error("بيانات الدخول غير صحيحة");
    setAdminPass("");
    await logActivity(data.user.id, "دخول مشرف", adminEmail.trim().toLowerCase());
    toast.success("مرحباً بك أيها المشرف 🛡️");
    router.navigate({ to: "/admin" });
  }


  return (
    <AppShell>
      <div className="flex flex-col items-center rounded-2xl bg-card p-5 shadow-card">
        <span className="flex size-24 items-center justify-center overflow-hidden rounded-full border-4 border-primary/40 bg-primary/20 text-3xl font-extrabold text-primary">
          {profile?.avatar_url ? (
            <img src={profile.avatar_url} alt="صورتي" className="size-full object-cover" />
          ) : (
            (profile?.name?.[0] ?? "؟")
          )}
        </span>
        <p className="mt-3 text-xl font-extrabold">{profile?.name ?? "—"}</p>
        <p className="text-sm text-muted-foreground">
          {isAdmin ? "مشرف في منصتك" : "طالب مسجَّل في منصتك"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">📱 {profile?.phone ?? "—"}</p>
        <p className="text-xs text-muted-foreground">{profile?.grade ?? "—"}</p>
        <p className="text-xs text-muted-foreground">
          📘 {trackLabel(profile?.track, profile?.study_path, profile?.elective)}
        </p>
        {(prof?.curriculum_lang || prof?.religion) && (
          <p className="text-xs text-muted-foreground">
            🌐 لغة الدراسة: {prof?.curriculum_lang ?? "—"}
            {prof?.religion ? ` · الديانة: ${prof.religion}` : ""}
          </p>
        )}

        <p className="mt-1 text-[11px] text-muted-foreground" dir="ltr">
          ID: {user?.id?.slice(0, 8)}
        </p>
      </div>

      <EmailCard />

      <DesignThemeCard />

      <div className="mt-4 space-y-3 rounded-2xl bg-card p-4 shadow-card">
        <p className="text-sm font-bold">🌐 لغة الدراسة والديانة</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          لغة الدراسة بتحدد لغة الشرح والمصطلحات في المساعد والمحتوى (الأزرار بتفضل عربي). الديانة بتتستخدم لمحتوى
          مادة الدين بس ومش بتظهر لأي حد تاني.
        </p>
        <Select value={lang} onValueChange={setLang}>
          <SelectTrigger>
            <SelectValue placeholder="لغة الدراسة" />
          </SelectTrigger>
          <SelectContent className="z-[80]">
            {["عربي", "إنجليزي", "فرنسي"].map((l) => (
              <SelectItem key={l} value={l}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={religion} onValueChange={setReligion}>
          <SelectTrigger>
            <SelectValue placeholder="الديانة (اختياري)" />
          </SelectTrigger>
          <SelectContent className="z-[80]">
            {["مسلم", "مسيحي"].map((r) => (
              <SelectItem key={r} value={r}>
                {r}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button className="w-full" disabled={busy} onClick={() => void saveStudyPrefs()}>
          حفظ لغة الدراسة والديانة
        </Button>
      </div>

      <SavedDownloads />

      <div className="mt-4 space-y-3 rounded-2xl bg-card p-4 shadow-card">
        <div className="flex gap-2">
          <Input placeholder="اسم جديد" value={name} onChange={(e) => setName(e.target.value)} />
          <Button onClick={changeName} disabled={busy}>
            تغيير الاسم
          </Button>
        </div>

        <div>
          <span className="mb-2 block text-sm font-semibold">اختر أفاتار جاهز</span>
          <div className="grid grid-cols-3 gap-3 md:grid-cols-6 lg:grid-cols-3">
            {PRESET_AVATARS.map((src) => (
              <button
                key={src}
                type="button"
                disabled={busy}
                onClick={() => void saveAvatarUrl(src)}
                className={`overflow-hidden rounded-full border-2 transition ${
                  profile?.avatar_url === src ? "border-primary" : "border-border hover:border-primary/60"
                }`}
              >
                <img src={src} alt="أفاتار" loading="lazy" width={512} height={512} className="size-full object-cover" />
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="mb-1 block text-sm font-semibold">أو ارفع صورة من جهازك</span>
          <Input
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void changeAvatar(f);
            }}
          />
        </label>

        <Button asChild variant="secondary" className="w-full">
          <Link to="/support">🎧 الدعم الفني</Link>
        </Button>
      </div>

      <h3 className="mt-6 mb-2 text-base font-extrabold">📞 تواصل مع المطورين</h3>
      <div className="space-y-2">
        {DEVELOPERS.map((d) => (
          <div key={d.phone} className="flex items-center justify-between rounded-2xl bg-card p-3">
            <div>
              <p className="font-bold">{d.name}</p>
              <p className="text-xs text-muted-foreground" dir="ltr">
                {d.phone}
              </p>
            </div>
            <Button asChild size="sm" variant="secondary">
              <a href={`https://wa.me/2${d.phone}`} target="_blank" rel="noreferrer">
                واتساب
              </a>
            </Button>
          </div>
        ))}
      </div>

      <div className="mt-5 space-y-2 rounded-2xl bg-card p-4 shadow-card">
        <p className="text-sm font-extrabold">📲 التطبيق على جهازك</p>
        <p className="text-[11px] leading-5 text-muted-foreground">
          ثبّت «منصتك» على شاشتك الرئيسية، وحمّل الكتب اللي محتاجها عشان تفتح من غير إنترنت.
        </p>
        <InstallButton variant="card" />
      </div>

      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("mansitk:open-profile-setup"))}
        className="mt-5 w-full rounded-2xl bg-card p-4 text-start shadow-card"
      >
        <span className="block text-sm font-extrabold">📝 بياناتي الدراسية</span>

      </button>

      {((profile as { religion?: string | null } | null)?.religion ?? "") === "مسلم" && (
        <DhikrSetting />
      )}

      <UpdateCheck />

      <NotificationsSetup />

      {isAdmin ? (
        <Button asChild className="mt-5 w-full">
          <Link to="/admin">🛡️ لوحة الإدارة (للمشرفين فقط)</Link>
        </Button>
      ) : (
        <div className="mt-5">
          <Button variant="secondary" className="w-full" onClick={() => setShowAdmin((v) => !v)}>
            <Lock className="ml-1 size-4" /> دخول المشرفين فقط
          </Button>
          {showAdmin && (
            <form onSubmit={adminLogin} className="mt-3 space-y-3 rounded-2xl bg-card p-4 shadow-card">
              <p className="text-center text-sm text-muted-foreground">🔒 منطقة محمية</p>
              <Input
                type="email"
                dir="ltr"
                placeholder="البريد الإلكتروني"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
              />
              <PasswordInput value={adminPass} onChange={setAdminPass} />

              <Button type="submit" disabled={busy} className="w-full">
                🔓 دخول
              </Button>
            </form>
          )}
        </div>
      )}

      <Button
        variant="destructive"
        className="mt-3 w-full"
        onClick={async () => {
          await signOut();
          router.navigate({ to: "/auth" });
        }}
      >
        تسجيل الخروج
      </Button>
    </AppShell>
  );
}


/** إيميل الاستعادة: الطالب يوثّقه بكود، وبعدها لينك تغيير الباسورد يتبعت عليه أوتوماتيك. */
function EmailCard() {
  const { user, profile } = useAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"idle" | "code">("idle");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const saved = (profile as unknown as { notify_email?: string | null })?.notify_email;
  const verified = Boolean((profile as unknown as { notify_email_verified_at?: string | null })?.notify_email_verified_at);

  async function call(action: "start" | "confirm") {
    if (!user) return;
    setBusy(true);
    setMsg(null);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session?.session?.access_token;
      const res = await fetch("/api/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, email: email.trim(), code: code.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setMsg(data.error || "حصلت مشكلة — جرّب تاني");
        return;
      }
      if (action === "start") {
        setStage("code");
        setMsg("بعتنا كود على الإيميل ده — اكتبه تحت");
      } else {
        setMsg("تم التوثيق ✅ لينك تغيير الباسورد هيتبعت على الإيميل ده");
        setStage("idle");
        setCode("");
      }
    } catch {
      setMsg("حصلت مشكلة — جرّب تاني");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-2 rounded-2xl bg-card p-4 shadow-card">
      <p className="text-sm font-bold">📧 إيميل استعادة كلمة السر</p>
      {verified && saved ? (
        <p className="text-xs text-muted-foreground">
          موثّق: <span className="font-bold" dir="ltr">{saved}</span> — لينك تغيير الباسورد هيتبعت عليه أوتوماتيك.
        </p>
      ) : (
        <>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            لو نسيت كلمة السر، اللينك هيتبعت على الإيميل ده. لازم توثّقه بكود عشان محدش يقدر ياخد حسابك.
          </p>
          <div className="flex gap-2">
            <Input
              placeholder="الإيميل"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-w-0 flex-1"
            />
            <Button disabled={busy || !email.trim()} onClick={() => void call("start")}>
              ابعت كود
            </Button>
          </div>
          {stage === "code" && (
            <div className="flex gap-2">
              <Input
                placeholder="الكود (٦ أرقام)"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="min-w-0 flex-1"
              />
              <Button disabled={busy || code.trim().length < 6} onClick={() => void call("confirm")}>
                أكّد
              </Button>
            </div>
          )}
        </>
      )}
      {msg && <p className="text-[11px] font-bold text-primary">{msg}</p>}
    </div>
  );
}
