import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { PlantTool } from "@/components/tools/PlantTool";

export const Route = createFileRoute("/_authenticated/plant")({
  head: () => ({
    meta: [
      { title: "مساعد النبات 🌱 | منصتك" },
      { name: "description", content: "مساعد النبات 🌱 — مساعد الدراسة في منصتك." },
    ],
  }),
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <AppShell>
      <PlantTool />
    </AppShell>
  );
}
