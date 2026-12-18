import { useEffect, useState } from "react";
import { Download, Share, Plus, MoreVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };

const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches ||
    // iOS Safari
    (window.navigator as unknown as { standalone?: boolean }).standalone === true);

/** زرار «ثبّت التطبيق» — بيظهر لما المتصفح يسمح، وعلى iOS بيعرض خطوات. */
export function InstallPwa() {
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [open, setOpen] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    setInstalled(isStandalone());
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIos(ios);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as PromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
      setOpen(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;
  // على الأندرويد/الكروم الزرار بيظهر لما المتصفح يجهّز البرومبت، وعلى iOS دايمًا (خطوات)
  if (!prompt && !isIos) return null;

  async function handleClick() {
    if (prompt) {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice?.outcome === "accepted") setInstalled(true);
      setPrompt(null);
      return;
    }
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="ثبّت التطبيق على جهازك"
        className="flex size-10 items-center justify-center rounded-full bg-primary-foreground/15 text-primary-foreground transition-colors hover:bg-primary-foreground/25"
      >
        <Download className="size-5" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>ثبّت «منصتك» على جهازك</DialogTitle>
            <DialogDescription>
              لما تثبّتها بتفتح في شاشة كاملة زي أي تطبيق، وتلاقيها في الشاشة الرئيسية.
            </DialogDescription>
          </DialogHeader>

          {isIos ? (
            <ol className="space-y-3 text-sm">
              <li className="flex items-start gap-2">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                  ١
                </span>
                <span>
                  افتح الصفحة دي من متصفح <b>Safari</b> (مش من داخل أي تطبيق تاني).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                  ٢
                </span>
                <span className="flex items-center gap-1">
                  دوس زرار المشاركة <Share className="size-4" /> اللي تحت في النص.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                  ٣
                </span>
                <span className="flex items-center gap-1">
                  اختار «إضافة إلى الشاشة الرئيسية» <Plus className="size-4" />.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                  ٤
                </span>
                <span>دوس «إضافة» — هتلاقي أيقونة «منصتك» على الشاشة.</span>
              </li>
            </ol>
          ) : (
            <ol className="space-y-3 text-sm">
              <li className="flex items-start gap-2">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                  ١
                </span>
                <span className="flex items-center gap-1">
                  افتح قائمة المتصفح <MoreVertical className="size-4" /> (التلات نقط).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                  ٢
                </span>
                <span>اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</span>
              </li>
            </ol>
          )}

          <Button variant="secondary" className="mt-2 w-full" onClick={() => setOpen(false)}>
            تمام
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
