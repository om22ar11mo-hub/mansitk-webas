// «عن المنصة» — الصفحة اللي اتنقلها الترحيب والإهداء (كان في بوب-أب بيطلع فوق الهوم).
import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen, ArrowLeft, MessageCircle } from "lucide-react";
import developers from "@/assets/developers.webp";
import { SUPPORT_WHATSAPP } from "@/lib/consts";

const SITE = "https://www.mansitk.workers.dev";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "عن المنصة — منصتك" },
      {
        name: "description",
        content:
          "منصتك: مكتبة ملفات وقنوات مدرسين وأدوات دراسة لطلاب البكالوريا والثانوية، من تطوير عمر مصطفى وعلاء عبد الحميد.",
      },
      { property: "og:title", content: "عن المنصة | منصتك" },
      { property: "og:description", content: "مين ورا منصتك، والمنصة بتقدم إيه." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE}/about` },
      { property: "og:image", content: `${SITE}/og-image.png` },
    ],
    links: [{ rel: "canonical", href: `${SITE}/about` }],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <div className="min-h-dvh bg-[#f6ecdc] px-4 py-8 text-[#2a2018]">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          to="/"
          className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-[#1d5557]"
        >
          <ArrowLeft className="size-4" />
          الرئيسية
        </Link>

        <div className="overflow-hidden rounded-3xl border border-white/70 bg-white/80 shadow-[0_18px_40px_-24px_rgba(42,32,24,.35)]">
          <img
            src={developers}
            alt="المطوران علاء وعمر"
            decoding="async"
            className="max-h-[46vh] w-full bg-[#f8f1e2] object-contain object-top"
          />
          <div className="space-y-3 p-5">
            <h1 className="text-2xl font-extrabold leading-snug">يا هلا بيك في منصتك</h1>
            <p className="text-[14px] leading-7 text-[#4a3626]">
              منصتك مكان واحد لمذاكرتك: مكتبة كتب وملازم PDF، قنوات مدرسين، أدوات دراسة زي تصحيح
              الامتحانات والمراجعات، ومساعد ذكي يشرحلك خطوة بخطوة.
            </p>
            <p className="text-[14px] leading-7 text-[#4a3626]">
              بنيناها لطلاب البكالوريا والثانوية، وكل حاجة فيها مجانية بحساب.
            </p>
            <p className="pt-1 text-[14px] font-extrabold text-[#1d5557]">
              تحياتنا: المطوران عمر مصطفى وعلاء عبد الحميد
            </p>

            <div className="flex flex-wrap gap-2 pt-2">
              <Link
                to="/library"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#1d5557] px-4 text-[13.5px] font-extrabold text-[#f7f1e6]"
              >
                <BookOpen className="size-4" />
                افتح المكتبة
              </Link>
              <a
                href={`https://wa.me/${SUPPORT_WHATSAPP}`}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#1d5557]/30 px-4 text-[13.5px] font-extrabold text-[#1d5557]"
              >
                <MessageCircle className="size-4" />
                كلّم الدعم
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
