import { useCallback, useEffect, useState } from "react";
import { Download, Share, Plus, MoreVertical, CheckCircle2, SquarePlus, Loader2, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };

const INSTALLED_KEY = "mansitk_pwa_installed_v1";

// بنمسك beforeinstallprompt من أول لحظة (قبل ما أي كومبوننت يتركب) عشان الزرار
// يلاقيه جاهز وينادي prompt() على طول في نفس الضغطة.
let deferredPrompt: PromptEvent | null = null;
const promptListeners = new Set<(e: PromptEvent | null) => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as PromptEvent;
    promptListeners.forEach((fn) => fn(deferredPrompt));
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    try {
      localStorage.setItem(INSTALLED_KEY, "1");
    } catch {
      /* ignore */
    }
    promptListeners.forEach((fn) => fn(null));
  });
}

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches ||
    // iOS Safari
    (window.navigator as unknown as { standalone?: boolean }).standalone === true);

type Platform = "ios" | "android" | "desktop";

function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1))
    return "ios";
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

/** متصفح جوه تطبيق (انستجرام/واتساب/فيسبوك...) — التثبيت مش متاح منه. */
function detectInApp() {
  if (typeof navigator === "undefined") return false;
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Twitter|TikTok|Snapchat|MicroMessenger/i.test(
    navigator.userAgent,
  );
}

function detectIos() {
  return detectPlatform() === "ios";
}

/** حالة التثبيت: هل نقدر نفتح دايلوج، وهل متثبت خلاص، وهل إحنا على آيفون. */
export function usePwaInstall() {
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [installed, setInstalled] = useState(true); // مانعرضش حاجة قبل ما نعرف الحالة
  const [ios, setIos] = useState(false);
  const [platform, setPlatform] = useState<Platform>("desktop");
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    setIos(detectIos());
    setPlatform(detectPlatform());
    setInApp(detectInApp());
    let already = isStandalone();
    try {
      if (localStorage.getItem(INSTALLED_KEY)) already = true;
    } catch {
      /* ignore */
    }
    setInstalled(already);

    // لو الحدث اتطلق قبل ما الكومبوننت يتركب، بنلاقيه محفوظ هنا
    if (deferredPrompt) setPrompt(deferredPrompt);
    const onPrompt = (e: PromptEvent | null) => {
      if (e) {
        setPrompt(e);
        return;
      }
      try {
        localStorage.setItem(INSTALLED_KEY, "1");
      } catch {
        /* ignore */
      }
      setInstalled(true);
      setPrompt(null);
    };
    promptListeners.add(onPrompt);
    return () => {
      promptListeners.delete(onPrompt);
    };
  }, []);

  const install = useCallback(async () => {
    if (!prompt) return "manual" as const;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice?.outcome === "accepted") {
      try {
        localStorage.setItem(INSTALLED_KEY, "1");
      } catch {
        /* ignore */
      }
      setInstalled(true);
    }
    setPrompt(null);
    return choice?.outcome === "accepted" ? ("accepted" as const) : ("dismissed" as const);
  }, [prompt]);

  return {
    prompt,
    installed,
    ios,
    platform,
    inApp,
    install,
    canInstall: Boolean(prompt),
  };
}

function IosSteps() {
  const steps = [
    {
      icon: <Share className="size-6" />,
      title: "دوس زرار المشاركة",
      body: "الزرار اللي في النص تحت في سفاري (مربع وطالع منه سهم).",
    },
    {
      icon: <SquarePlus className="size-6" />,
      title: "اختار «إضافة إلى الشاشة الرئيسية»",
      body: "اسحب القائمة لتحت لحد ما تلاقي الاختيار ده.",
    },
    {
      icon: <Plus className="size-6" />,
      title: "دوس «إضافة»",
      body: "فوق على اليمين. كده خلصت.",
    },
    {
      icon: <Download className="size-6" />,
      title: "افتحها من الشاشة الرئيسية",
      body: "هتلاقي أيقونة «منصتك» زي أي تطبيق تاني.",
    },
  ];
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => (
        <li key={s.title} className="flex items-start gap-3 rounded-xl bg-surface p-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            {s.icon}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold">
              {i + 1}. {s.title}
            </p>
            <p className="text-[11px] leading-5 text-muted-foreground">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function AndroidSteps() {
  return (
    <ol className="space-y-2">
      <li className="flex items-start gap-3 rounded-xl bg-surface p-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <MoreVertical className="size-6" />
        </span>
        <div>
          <p className="text-sm font-extrabold">١. افتح قائمة المتصفح</p>
          <p className="text-[11px] leading-5 text-muted-foreground">التلات نقط فوق على اليمين.</p>
        </div>
      </li>
      <li className="flex items-start gap-3 rounded-xl bg-surface p-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <Download className="size-6" />
        </span>
        <div>
          <p className="text-sm font-extrabold">٢. اختار «تثبيت التطبيق» / «Install app»</p>
          <p className="text-[11px] leading-5 text-muted-foreground">
            مش «إضافة إلى الشاشة الرئيسية» — دي بتعمل اختصار بس، ويفتح في المتصفح.
          </p>
        </div>
      </li>
      <li className="flex items-start gap-3 rounded-xl bg-surface p-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <CheckCircle2 className="size-6" />
        </span>
        <div>
          <p className="text-sm font-extrabold">٣. افتحه من الأيقونة</p>
          <p className="text-[11px] leading-5 text-muted-foreground">
            هيفتح لوحده من غير شريط المتصفح. لو مش لاقي «تثبيت التطبيق» في القائمة، دوّر على أيقونة
            التثبيت جنب عنوان الموقع فوق.
          </p>
        </div>
      </li>
    </ol>
  );
}

function DesktopSteps() {
  const steps = [
    {
      icon: <Download className="size-6" />,
      title: "بُص على شريط العنوان",
      body: "فوق جنب عنوان الموقع هتلاقي أيقونة تثبيت (شاشة عليها سهم لتحت).",
    },
    {
      icon: <Plus className="size-6" />,
      title: "دوس «تثبيت»",
      body: "أو من قائمة المتصفح ⋮ ← «تثبيت منصتك» / «Install».",
    },
    {
      icon: <CheckCircle2 className="size-6" />,
      title: "هتفتح في نافذة لوحدها",
      body: "وتلاقيها في قائمة البرامج زي أي تطبيق.",
    },
  ];
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => (
        <li key={s.title} className="flex items-start gap-3 rounded-xl bg-surface p-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            {s.icon}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold">
              {i + 1}. {s.title}
            </p>
            <p className="text-[11px] leading-5 text-muted-foreground">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** زرار التثبيت. variant="header" بيبان في الهيدر بكلام مكتوب، variant="card" في «حسابي». */
export function InstallButton({
  variant = "header",
  className,
}: {
  variant?: "header" | "card" | "g4";
  className?: string;
}) {
  const { installed, platform, inApp, canInstall, install } = usePwaInstall();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onClick() {
    if (busy) return;
    // آيفون مفيش فيه دايلوج تثبيت أصلاً — تعليمات على طول
    // ولو المتصفح عنده دايلوج تثبيت حقيقي، نستخدمه
    if (canInstall && platform !== "ios") {
      setBusy(true);
      try {
        const result = await install();
        if (result === "accepted") return; // اتثبتت خلاص
      } finally {
        setBusy(false);
      }
      // لو الدايلوج مااتعرضش أو المستخدم قفله، بنوريه الخطوات برضه
      // عشان الزرار مايبقاش من غير أي نتيجة
    }
    // مفيش دايلوج → تعليمات على طول
    setOpen(true);
  }

  const busyLabel = (
    <>
      <Loader2 className="size-4 animate-spin" /> جاري التثبيت…
    </>
  );

  if (installed) {
    if (variant === "card") {
      return (
        <p className="flex items-center justify-center gap-2 rounded-xl bg-success/15 px-3 py-2 text-sm font-bold text-success">
          <CheckCircle2 className="size-4" /> التطبيق متثبت ✓
        </p>
      );
    }
    return null;
  }

  return (
    <>
      {variant === "g4" ? (
        <button
          type="button"
          onClick={onClick}
          disabled={busy}
          aria-label="ثبّت التطبيق"
          className="g4-hbtn"
        >
          {busy ? <Loader2 className="size-5 animate-spin text-[#1d5557]" /> : <Download className="size-5 text-[#1d5557]" />}
        </button>
      ) : variant === "header" ? (
        <button
          type="button"
          onClick={onClick}
          disabled={busy}
          className="flex h-10 items-center gap-1.5 rounded-full bg-primary-foreground px-3 text-xs font-extrabold text-primary shadow-card transition-transform active:scale-95 disabled:opacity-80"
        >
          {busy ? busyLabel : (
            <>
              <Download className="size-4" /> ثبّت التطبيق
            </>
          )}
        </button>
      ) : (
        <Button className={className ?? "w-full"} onClick={onClick} disabled={busy}>
          {busy ? busyLabel : (
            <>
              <Download className="size-4" /> ثبّت التطبيق
            </>
          )}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>ثبّت «منصتك» على جهازك</DialogTitle>
            <DialogDescription>
              هتفتح في شاشة كاملة زي أي تطبيق، وتقدر تحمّل الكتب وتفتحها من غير نت.
            </DialogDescription>
          </DialogHeader>
          {inApp && (
            <p className="rounded-xl bg-warning/15 p-3 text-[11px] leading-5 text-warning">
              إنت فاتح الصفحة من جوه تطبيق تاني (واتساب/انستجرام…). افتح الرابط في كروم أو سفاري
              الأول، وبعدين اضغط «ثبّت التطبيق» تاني.
            </p>
          )}
          {platform === "ios" ? <IosSteps /> : platform === "android" ? <AndroidSteps /> : <DesktopSteps />}
          <Button variant="secondary" className="mt-1 w-full" onClick={() => setOpen(false)}>
            تمام
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

const TIP_KEY = "mansitk_pwa_tip_v2";

/**
 * رسالة تعريف مرة واحدة بس: بتظهر لأول مرة، ولو المستخدم قفلها أو ثبّت التطبيق
 * مش بترجع تاني (الحالة متخزنة في المتصفح). ولو التطبيق شغال مثبّت أصلاً مش بتظهر.
 */
export function PwaTip() {
  const [show, setShow] = useState(false);
  const { installed } = usePwaInstall();

  useEffect(() => {
    if (installed) return;
    try {
      if (localStorage.getItem(TIP_KEY)) return;
    } catch {
      return;
    }
    const t = setTimeout(() => setShow(true), 2500);
    return () => clearTimeout(t);
  }, [installed]);

  function dismiss() {
    try {
      localStorage.setItem(TIP_KEY, "dismissed");
    } catch {
      /* ignore */
    }
    setShow(false);
  }

  if (!show || installed) return null;

  // شريط رفيع بسطر واحد — مش كارت كبير بياخد أول الشاشة
  return (
    <div className="mx-4 mt-2 flex items-center gap-2 rounded-full border border-primary/25 bg-card/70 px-3 py-1.5 backdrop-blur">
      <Smartphone className="size-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-foreground">
        إنت فاتحه في المتصفح — ثبّته عشان يفتح من غير شريط المتصفح
      </span>
      <button
        type="button"
        onClick={dismiss}
        className="shrink-0 rounded-full bg-primary/12 px-2.5 py-1 text-[11px] font-extrabold text-primary"
      >
        تمام
      </button>
      <button
        type="button"
        aria-label="إغلاق"
        onClick={dismiss}
        className="shrink-0 rounded-full p-0.5 text-muted-foreground"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
