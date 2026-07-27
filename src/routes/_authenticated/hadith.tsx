import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, EmptyState } from "@/components/AppShell";

export const Route = createFileRoute("/_authenticated/hadith")({
  head: () => ({
    meta: [
      { title: "أحاديث شريفة | ابدأ للتعلم" },
      { name: "description", content: "أحاديث نبوية شريفة مع الشرح المختصر لطلاب منصة ابدأ للتعلم." },
      { property: "og:title", content: "أحاديث شريفة | ابدأ للتعلم" },
      { property: "og:description", content: "أحاديث نبوية مختارة مع الشرح." },
    ],
  }),
  component: Hadith,
});

function Hadith() {
  const { data } = useQuery({
    queryKey: ["hadiths"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("hadiths")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <h2 className="mb-3 text-lg font-extrabold">📖 أحاديث شريفة</h2>
      {(data ?? []).length === 0 ? (
        <EmptyState text="لا توجد أحاديث بعد" />
      ) : (
        <div className="space-y-3">
          {(data ?? []).map((h) => (
            <article key={h.id} className="rounded-2xl bg-card p-4 shadow-card">
              <p className="text-base font-bold leading-loose text-primary">« {h.text} »</p>
              <p className="mt-2 text-xs font-semibold text-muted-foreground">{h.ref}</p>
              {h.tafsir && <p className="mt-2 text-sm leading-relaxed">{h.tafsir}</p>}
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
