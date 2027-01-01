import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { ExamTool } from "@/components/tools/ExamTool";

export const Route = createFileRoute("/_authenticated/exam")({
  head: () => ({
    meta: [
      { title: "صحّح امتحانك 🎯 | منصتك" },
      { name: "description", content: "صحّح امتحانك 🎯 — مساعد الدراسة في منصتك." },
    ],
  }),
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <AppShell>
      <ExamTool />
    </AppShell>
  );
}
