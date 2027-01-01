import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { WeaknessesTool } from "@/components/tools/WeaknessesTool";

export const Route = createFileRoute("/_authenticated/weaknesses")({
  head: () => ({
    meta: [
      { title: "نقاط ضعفي 🎯 | منصتك" },
      { name: "description", content: "نقاط ضعفي 🎯 — مساعد الدراسة في منصتك." },
    ],
  }),
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <AppShell>
      <WeaknessesTool />
    </AppShell>
  );
}
