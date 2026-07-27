import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState } from "@/components/AppShell";

export const Route = createFileRoute("/_authenticated/quran")({
  head: () => ({
    meta: [
      { title: "آيات قرآنية | ابدأ للتعلم" },
      { name: "description", content: "مجموعة آيات قرآنية مع التفسير المختصر لطلاب منصة ابدأ للتعلم." },
      { property: "og:title", content: "آيات قرآنية | ابدأ للتعلم" },
      { property: "og:description", content: "آيات قرآنية مختارة مع التفسير." },
    ],
  }),
  component: Quran,
});

function Quran() {
  const { data } = useQuery({
    queryKey: ["quran_verses"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quran_verses")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <h2 className="mb-3 text-lg font-extrabold">🕌 آيات قرآنية</h2>
      {(data ?? []).length === 0 ? (
        <EmptyState text="لا توجد آيات بعد" />
      ) : (
        <div className="space-y-3">
          {(data ?? []).map((v) => (
            <article key={v.id} className="rounded-2xl bg-card p-4 shadow-card">
              <p className="text-lg font-bold leading-loose text-success">﴿ {v.text} ﴾</p>
              <p className="mt-2 text-xs font-semibold text-muted-foreground">{v.ref}</p>
              {v.tafsir && <p className="mt-2 text-sm leading-relaxed">{v.tafsir}</p>}
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
