import { useEffect, useState } from "react";
import developers from "@/assets/developers.webp";
import { Button } from "@/components/ui/button";

/** One-time welcome greeting shown to a student after entering the platform. */
export function WelcomeModal({ name }: { name?: string | null }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!name) return;
    if (sessionStorage.getItem("ibda2-welcomed")) return;
    sessionStorage.setItem("ibda2-welcomed", "1");
    setOpen(true);
  }, [name]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-3xl bg-card shadow-card">
        <img
          src={developers}
          alt="المطوران علاء وعمر"
          decoding="async"
          className="max-h-[48vh] w-full bg-surface object-contain object-top"
        />
        <div className="space-y-2 p-5 text-center">
          <p className="text-xl font-extrabold">يا هلا يا {name} 👋</p>
          <p className="text-sm text-muted-foreground">
            نورت <span className="font-bold text-foreground">منصتك</span> 💙 — كل اللي
            محتاجه لمذاكرتك في مكان واحد: مكتبة الكتب، قنوات المدرسين، والدعم الفني.
          </p>
          <p className="pt-1 text-sm font-bold text-primary">
            تحياتنا: المطوران عمر مصطفى وعلاء عبد الحميد 💙
          </p>
          <Button className="mt-2 w-full" onClick={() => setOpen(false)}>
            يلا بينا نذاكر 🦾
          </Button>
        </div>
      </div>
    </div>
  );
}
