import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState } from "@/components/AppShell";
import { useMarkAnnouncementsSeen } from "@/hooks/use-announcements-unread";

export const Route = createFileRoute("/_authenticated/announcements")({
  head: () => ({
    meta: [
      { title: "الإعلانات | ابدأ للتعلم" },
      { name: "description", content: "آخر إعلانات وأخبار منصة ابدأ للتعلم للطلاب." },
      { property: "og:title", content: "الإعلانات | ابدأ للتعلم" },
      { property: "og:description", content: "تابع كل جديد على المنصة." },
    ],
  }),
  component: Announcements,
});

function Announcements() {
  useMarkAnnouncementsSeen();
  const { data } = useQuery({
    queryKey: ["announcements"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("announcements")
        .select("*")
        .order("pinned", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <h2 className="mb-3 text-lg font-extrabold">📢 الإعلانات</h2>
      {(data ?? []).length === 0 ? (
        <EmptyState text="لا توجد إعلانات" />
      ) : (
        <div className="space-y-3">
          {(data ?? []).map((a) => (
            <article key={a.id} className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-center justify-between">
                <p className="font-extrabold">{a.title}</p>
                {a.pinned && (
                  <span className="rounded-full bg-warning/20 px-2 py-0.5 text-[11px] font-bold text-warning">
                    مثبّت 📌
                  </span>
                )}
              </div>
              {a.image_url && (
                <img
                  src={a.image_url}
                  alt={a.title}
                  loading="lazy"
                  className="mt-3 max-h-64 w-full rounded-xl object-cover"
                />
              )}
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{a.content}</p>
              <p className="mt-2 text-[11px] text-muted-foreground">
                {new Date(a.created_at).toLocaleDateString("ar-EG")}
              </p>
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
