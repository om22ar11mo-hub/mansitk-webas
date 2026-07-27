import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DEVELOPERS } from "@/lib/consts";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({
    meta: [
      { title: "حسابي | ابدأ للتعلم" },
      { name: "description", content: "إدارة بياناتك الشخصية وصورتك وبيانات التواصل على منصة ابدأ للتعلم." },
      { property: "og:title", content: "حسابي | ابدأ للتعلم" },
      { property: "og:description", content: "بياناتك الشخصية على منصة ابدأ للتعلم." },
    ],
  }),
  component: Account,
});

function Account() {
  const { user, profile, isAdmin, refreshProfile, signOut } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function changeName() {
    if (!name.trim() || !user) return;
    setBusy(true);
    const { error } = await supabase.from("profiles").update({ name: name.trim() }).eq("id", user.id);
    setBusy(false);
    if (error) return toast.error("تعذّر تغيير الاسم");
    setName("");
    await refreshProfile();
    toast.success("تم تغيير الاسم ✅");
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
    const { error } = await supabase
      .from("profiles")
      .update({ avatar_url: signed?.signedUrl ?? null })
      .eq("id", user.id);
    setBusy(false);
    if (error) return toast.error("تعذّر حفظ الصورة");
    await refreshProfile();
    toast.success("تم تغيير الصورة ✅");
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
        <p className="text-sm text-muted-foreground">طالب مسجَّل في ابدأ للتعلم</p>
        <p className="mt-1 text-xs text-muted-foreground">📱 {profile?.phone ?? "—"}</p>
        <p className="text-xs text-muted-foreground">🎓 {profile?.grade ?? "—"}</p>
        <p className="mt-1 text-[11px] text-muted-foreground" dir="ltr">
          ID: {user?.id?.slice(0, 8)}
        </p>
      </div>

      <div className="mt-4 space-y-3 rounded-2xl bg-card p-4 shadow-card">
        <div className="flex gap-2">
          <Input placeholder="اسم جديد" value={name} onChange={(e) => setName(e.target.value)} />
          <Button onClick={changeName} disabled={busy}>
            تغيير الاسم
          </Button>
        </div>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">تغيير الصورة</span>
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

      {isAdmin && (
        <Button asChild className="mt-5 w-full">
          <Link to="/admin">🛡️ لوحة الإدارة (للمشرفين فقط)</Link>
        </Button>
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
