import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    // Read the stored session locally instead of asking Supabase over the network.
    // The old `auth.getUser()` call cost a full round trip to Frankfurt before the
    // first pixel of the app could render. Data stays protected by RLS, and the
    // subscription below sends the student to /auth the moment the session dies.
    const { data } = await supabase.auth.getSession();
    // الصفحات دي مفتوحة للزائر عشان جوجل والزوار يشوفوا المحتوى
    const PUBLIC_PATHS = ["/", "/library"];
    if (!data.session?.user && !PUBLIC_PATHS.includes(location.pathname)) {
      throw redirect({ to: "/auth" });
    }
    return { user: data.session?.user ?? null };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const navigate = useNavigate();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session && (event === "SIGNED_OUT" || event === "TOKEN_REFRESHED")) {
        void navigate({ to: "/auth", replace: true });
      }
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  return <Outlet />;
}
