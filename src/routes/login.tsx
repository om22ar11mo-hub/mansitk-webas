// /login كان بيرجع 404 — أي لينك قديم أو محفوظ بيوصل هنا ويتحوّل لصفحة الدخول.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/login")({
  beforeLoad: ({ location }) => {
    throw redirect({ to: "/auth", search: { mode: "login" } as never, replace: true });
  },
});
