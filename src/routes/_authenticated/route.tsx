import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { isOffline, readCachedSession } from "@/lib/session-cache";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    // Read the stored session locally instead of asking Supabase over the network.
    // The old `auth.getUser()` call cost a full round trip to Frankfurt before the
    // first pixel of the app could render. Data stays protected by RLS, and the
    // subscription below sends the student to /auth the moment the session dies.
    const { data } = await supabase.auth.getSession();
    // الجلسة المحفوظة كافية للدخول: عند التحديث (refresh) سوبابيز ساعات بترجّع
    // null لحظة تجديد التوكن، وكانت الحراسة بتطرده لبوابة الدخول — فالتحديث
    // كان بيفتح صفحة تانية غير اللي هو عليها. الحماية الحقيقية في RLS.
    const cached = readCachedSession();
    const session = data.session ?? cached ?? (isOffline() ? cached : null);
    // الزائر بيتفرج على كل صفحات التصفح من غير ما نحوله لتسجيل الدخول.
    // الأفعال بس هي اللي بتطلب حساب، وبنشرحله قبل ما يروح لصفحة الدخول.
    if (!session?.user) {
      const path = location.pathname + (location.searchStr ?? "");
      const kind = /^\/videos\//.test(location.pathname)
        ? "video"
        : /^\/read\//.test(location.pathname)
          ? "read"
          : /^\/(chat|ai|messages)/.test(location.pathname)
            ? "chat"
            : "browse";
      // الفيديو بس هو اللي بيروح على تسجيل الدخول مباشرة (زي ما عمر طلب)
      if (kind === "video") throw redirect({ to: "/auth", search: { next: path } as never });
      throw redirect({ to: "/gate", search: { kind, next: path } as never });
    }
    return { user: session?.user ?? null };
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
