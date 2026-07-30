import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { logActivity } from "@/lib/activity";

export const Route = createFileRoute("/_authenticated/teachers")({
  head: () => ({
    meta: [
      { title: "المدرسون المميزون | ابدأ للتعلم" },
      { name: "description", content: "قنوات يوتيوب لأفضل المدرسين في كل المواد على منصة ابدأ للتعلم." },
      { property: "og:title", content: "المدرسون المميزون | ابدأ للتعلم" },
      { property: "og:description", content: "قنوات شرح لأفضل المدرسين." },
    ],
  }),
  component: Teachers,
});

function Teachers() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["youtube_links"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("youtube_links")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <h2 className="mb-3 text-lg font-extrabold">👨‍🏫 المدرسون المميزون</h2>
      {(data ?? []).length === 0 ? (
        <EmptyState text="لا توجد قنوات بعد" />
      ) : (
        <div className="space-y-3">
          {(data ?? []).map((t) => (
            <div key={t.id} className="flex items-center gap-3 rounded-2xl bg-card p-4 shadow-card">
              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/20 text-2xl">
                {t.icon_url ? (
                  <img src={t.icon_url} alt={t.subject} loading="lazy" className="size-full object-cover" />
                ) : (
                  t.icon || "🎬"
                )}
              </span>
              <div className="flex-1">
                <p className="font-bold">{t.name}</p>
                <p className="text-xs text-muted-foreground">{t.subject}</p>
              </div>
              <Button asChild size="sm" variant="destructive">
                <a
                  href={t.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => void logActivity(user?.id, "فتح قناة مدرس", `${t.name} — ${t.subject}`)}
                >
                  القناة
                </a>
              </Button>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
