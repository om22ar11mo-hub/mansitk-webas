// هيكل الشل المسجّل اللي بيترندر من السيرفر: هيدر + مساحة المحتوى + الشريط السفلي.
// الهدف إن الطالب يشوف شكل الصفحة من أول رسمة، مش شاشة فاضية لحد الهايدريشن.
import { SavedElsewhereNotice } from "@/components/SavedElsewhereNotice";

export function AppShellSkeleton({ children }: { children?: React.ReactNode }) {
  return (
    <div className="min-h-screen pb-[calc(5rem+env(safe-area-inset-bottom))]" dir="rtl" aria-busy="true">
      {/* هيدر بنفس ارتفاع هيدر التصميم الجديد */}
      <header className="g4-appheader sticky top-0 z-30 px-4 py-2.5">
        <div className="mx-auto flex h-[40px] max-w-3xl items-center justify-between md:max-w-5xl lg:max-w-6xl">
          <span className="h-9 w-[92px] rounded-lg bg-white/25" aria-hidden="true" />
          <span className="size-10 rounded-full bg-white/25" aria-hidden="true" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-4 md:max-w-5xl md:px-6 lg:max-w-6xl lg:px-8 lg:py-6">
        {children ?? (
          // نفس ترتيب وارتفاع بلوكات الرئيسية الحقيقية بالظبط (مقيسة من الصفحة)
          <div className="mx-auto max-w-5xl pb-8 pt-2" aria-hidden="true">
            {/* مكان شريط الإشعار (40px) — بيظهر فوق المحتوى بعد الهايدريشن */}
            <div className="mb-2.5 h-10 w-full rounded-full bg-black/5" />
            {/* تنبيه «كتاب محفوظ على جهاز تاني» الحقيقي — بيرسم نفسه أو ما بيرسمش،
                فالمساحة بتاعته مطابقة بالظبط بدل ما تكون تخمين */}
            <SavedElsewhereNotice />
            <div className="h-12 w-full rounded-xl bg-black/5" />
            <div className="mt-[10px] h-[46px] rounded-xl bg-black/5" />
            <div className="mt-4 h-[152px] rounded-2xl bg-black/5" />
            <div className="mt-4 h-[208px] rounded-[22px] bg-black/5" />
            <div className="mt-4 grid grid-cols-2 gap-[11px] lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-[114px] rounded-2xl bg-black/5" />
              ))}
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="mx-auto h-14 w-full max-w-[76px] rounded-full bg-black/5" />
              ))}
            </div>
            <div className="mt-4 h-[80px] rounded-3xl bg-black/5" />
            <div className="mt-6 h-[35px] w-2/3 rounded-lg bg-black/5" />
            <div className="mt-2 h-[23px] w-1/2 rounded-lg bg-black/5" />
            <div className="mt-2 grid grid-cols-2 gap-[11px] lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-[119px] rounded-2xl bg-black/5" />
              ))}
            </div>
          </div>
        )}
      </main>

      {/* شريط سفلي بنفس الارتفاع */}
      <div className="fixed inset-x-0 bottom-0 z-30 px-2 pb-[max(0.4rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="mx-auto flex h-[60px] max-w-3xl items-center justify-around rounded-full bg-black/5 md:max-w-5xl">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="size-6 rounded-md bg-black/10" aria-hidden="true" />
          ))}
        </div>
      </div>
    </div>
  );
}
