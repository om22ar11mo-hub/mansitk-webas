// صفحة وسيطة للزائر: بتشرح إن الفعل ده محتاج حساب، وبترجّعه لنفس المكان بعد
// ما يسجل. مفيش تحويل تلقائي لتسجيل الدخول في أي صفحة تصفح.
import { createFileRoute, Link, useSearch } from "@tanstack/react-router";

const COPY: Record<string, { title: string; body: string; cta: string }> = {
  read: {
    title: "القراءة الكاملة محتاجة حساب",
    body: "تقدر تعمل حساب مجاني في دقيقة برقم تليفونك، وبعدها تقرأ الكتاب كله جوه المنصة وتحفظه على جهازك.",
    cta: "سجّل دخولك واقرأ الكتاب",
  },
  download: {
    title: "التحميل محتاج حساب",
    body: "اعمل حساب مجاني وهترجع لنفس الصفحة على طول، وتقدر تحمّل الملف على جهازك.",
    cta: "سجّل دخولك وحمّل الملف",
  },
  chat: {
    title: "سجّل دخولك الأول وبعدين نكلم بعض",
    body: "الدردشة والمساعد الذكي محتاجين حساب عشان يفتكروا كلامك ويجاوبوك صح.",
    cta: "سجّل دخولك وابدأ الكلام",
  },
  video: {
    title: "الفيديوهات محتاجة حساب",
    body: "اعمل حساب مجاني وهترجع لنفس الفيديو على طول.",
    cta: "سجّل دخولك وشوف الفيديو",
  },
  browse: {
    title: "الصفحة دي محتاجة حساب",
    body: "اعمل حساب مجاني وهترجع لنفس المكان اللي كنت فيه.",
    cta: "سجّل دخولك",
  },
};

export const Route = createFileRoute("/gate")({
  validateSearch: (search: Record<string, unknown>) => ({
    kind: typeof search.kind === "string" ? search.kind : "browse",
    next: typeof search.next === "string" && search.next.startsWith("/") ? search.next : "/",
  }),
  head: () => ({
    meta: [
      { title: "محتاج حساب | منصتك" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: GatePage,
});

function GatePage() {
  const { kind, next } = useSearch({ from: "/gate" });
  const copy = COPY[kind] ?? COPY.browse;
  const loginHref = `/auth?mode=login&next=${encodeURIComponent(next)}`;
  const signupHref = `/auth?mode=signup&next=${encodeURIComponent(next)}`;

  return (
    <div dir="rtl" className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-card p-6 text-center shadow-card">
        <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-primary/15 text-3xl">🔒</div>
        <h1 className="mt-4 text-lg font-extrabold">{copy.title}</h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">{copy.body}</p>
        <a
          href={signupHref}
          className="mt-5 flex w-full items-center justify-center rounded-2xl bg-primary px-5 py-3 text-sm font-extrabold text-primary-foreground"
        >
          {copy.cta}
        </a>
        <a href={loginHref} className="mt-2 block w-full rounded-2xl border border-border px-5 py-3 text-sm font-bold">
          عندي حساب — دخول
        </a>
        <Link to="/library" className="mt-4 inline-block text-[11px] font-bold text-muted-foreground underline">
          رجوع للمكتبة
        </Link>
      </div>
    </div>
  );
}
