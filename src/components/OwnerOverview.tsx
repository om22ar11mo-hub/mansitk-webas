// أرقام صاحب المنصة — بتظهر فوق لوحة التحكم.
// كل الأرقام بتيجي من السيرفر بعد التحقق من الرقم، مش محسوبة في الواجهة.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { OwnerDashboard } from "@/lib/owner-dashboard.server";
import { OwnerPushTest } from "@/components/OwnerPushTest";

function Card({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl bg-card p-3 shadow-card">
      <p className="text-[11px] font-bold text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function List({ title, rows }: { title: string; rows: { title: string; count: number }[] }) {
  return (
    <div className="rounded-2xl bg-card p-3 shadow-card">
      <p className="text-xs font-extrabold">{title}</p>
      {rows.length === 0 ? (
        <p className="mt-2 text-[11px] text-muted-foreground">مفيش بيانات كفاية لسه.</p>
      ) : (
        <ol className="mt-2 space-y-1">
          {rows.map((r, i) => (
            <li key={r.title + i} className="flex items-start justify-between gap-2 text-[11px]">
              <span className="line-clamp-2">
                {i + 1}. {r.title}
              </span>
              <span className="shrink-0 font-extrabold tabular-nums text-primary">{r.count}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function OwnerOverview() {
  const [data, setData] = useState<OwnerDashboard | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data: session } = await supabase.auth.getSession();
        const token = session?.session?.access_token;
        const res = await fetch("/api/owner/dashboard", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as OwnerDashboard;
        if (alive) setData(json);
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (err) {
    return (
      <div className="mb-4 rounded-2xl bg-card p-3 text-xs text-destructive shadow-card">
        تعذّر تحميل الأرقام: {err}
      </div>
    );
  }
  if (!data) {
    return <div className="mb-4 rounded-2xl bg-card p-4 text-xs text-muted-foreground shadow-card">بنجيب الأرقام…</div>;
  }

  return (
    <section className="mb-4 space-y-2" dir="rtl">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-extrabold">📊 أرقام المنصة</h3>
        <span className="text-[10px] text-muted-foreground">
          آخر تحديث {new Date(data.generatedAt).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Card label="نشطين دلوقتي (١٥ د)" value={data.users.activeNow} hint={`آخر ٥ د: ${data.users.activeNow5}`} />
        <Card label="نشطين النهارده" value={data.users.activeToday} />
        <Card label="إجمالي الطلبة" value={data.users.studentsTotal} hint={`جدد النهارده: ${data.users.newToday}`} />
        <Card label="طلبة جدد (٧ أيام)" value={data.users.new7d} />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Card label="تثبيت التطبيق" value={data.app.installsTotal} hint={`النهارده: ${data.app.installsToday} • ٧ أيام: ${data.app.installs7d}`} />
        <Card label="محاولات تنزيل التطبيق" value={data.app.downloadsTotal} hint={`النهارده: ${data.app.downloadsToday} • ٧ أيام: ${data.app.downloads7d}`} />
        <Card label="نسبة التثبيت" value={data.app.installRate == null ? "—" : `${data.app.installRate}%`} hint="تثبيت ÷ محاولة تنزيل" />
        <Card label="طلبات استرجاع كلمة السر" value={data.requests.resetsPending} hint={`النهارده: ${data.requests.resetsToday}`} />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Card label="الكتب" value={data.library.books} hint={`أبحاث: ${data.library.research}`} />
        <Card label="الفيديوهات" value={data.library.videos} />
        <Card label="الكورسات" value={data.library.courses} hint={`مدرسين: ${data.library.teachers}`} />
        <Card label="تذاكر الدعم المفتوحة" value={data.requests.ticketsOpen} hint={`النهارده: ${data.requests.ticketsToday}`} />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Card label="فتح كتب النهارده" value={data.engagement.booksOpenedToday} />
        <Card label="تحميل كتب النهارده" value={data.engagement.booksDownloadedToday} />
        <Card label="رسايل المساعد النهارده" value={data.engagement.aiMessagesToday} />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <List title="📖 أكتر كتب بتتفتح (٣٠ يوم)" rows={data.topOpened} />
        <List title="⬇️ أكتر كتب بتتحمّل (٣٠ يوم)" rows={data.topDownloaded} />
      </div>

      <OwnerPushTest />
    </section>
  );
}
