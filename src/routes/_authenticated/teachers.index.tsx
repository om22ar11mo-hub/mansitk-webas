import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { logActivity } from "@/lib/activity";
import { LazyAvatar } from "@/components/LazyAvatar";

export const Route = createFileRoute("/_authenticated/teachers/")({
  head: () => ({
    meta: [
      { title: "المدرسون | منصتك" },
      { name: "description", content: "قنوات وكورسات أفضل المدرسين في كل المواد على منصتك." },
      { property: "og:title", content: "المدرسون | منصتك" },
      { property: "og:description", content: "قنوات وكورسات شرح لأفضل المدرسين." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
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
      <h2 className="mb-1 text-lg font-extrabold">المدرسون المميزون</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        اختار مدرسك وادخل على صفحته: القناة والكورسات والملفات كلها في مكان واحد 🫵🏻
      </p>
      {(data ?? []).length === 0 ? (
        <EmptyState text="لسه مفيش مدرسين… استنى شوية وهنظبطلك الدنيا 😅" />
      ) : (
        <div className="space-y-3">
          {(data ?? []).map((t) => (
            <div key={t.id} className="rounded-2xl bg-card p-4 shadow-card">
              <Link
                to="/teachers/$teacherId"
                params={{ teacherId: t.id }}
                className="flex items-center gap-3"
                onClick={() => void logActivity(user?.id, "فتح صفحة مدرس", `${t.name} — ${t.subject}`)}
              >
                <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/20 text-xl font-extrabold text-primary">
                  {t.icon_url ? (
                    <LazyAvatar src={t.icon_url} alt={t.subject} />
                  ) : (
                    t.name.replace("مستر", "").trim()[0]
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 font-bold leading-tight [overflow-wrap:anywhere]" dir="auto">{t.name}</p>
                  <p className="truncate text-xs text-muted-foreground" dir="auto">{t.subject}</p>
                </div>
              </Link>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button asChild size="sm">
                  <Link to="/teachers/$teacherId" params={{ teacherId: t.id }}>
                    الكورسات والملفات
                  </Link>
                </Button>
                <Button asChild size="sm" variant="destructive">
                  <a
                    href={t.url ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => void logActivity(user?.id, "فتح قناة مدرس", `${t.name} — ${t.subject}`)}
                  >
                    <ExternalLink />
                    القناة
                  </a>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
