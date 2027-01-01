// أول كروت المكتبة بتترندر من السيرفر بنفس شكل وحجم الكارت النهائي،
// عشان القايمة تبان من أول رسمة ومفيش قفزة لما الكومبوننت الحقيقي يوصل.
type SsrBook = {
  id: string;
  title: string;
  subject?: string | null;
  grade?: string | null;
  material_type?: string | null;
};

export function LibraryFirstCards({ books, count = 12 }: { books: SsrBook[]; count?: number }) {
  const rows = books.slice(0, count);
  if (!rows.length) return null;
  return (
    <div className="g4 -mx-4 md:-mx-6 lg:-mx-8">
      <div className="mx-auto max-w-5xl px-4 pt-4 md:px-6 lg:px-8">
        <div className="mb-3 h-[54px]" aria-hidden="true" />
        <div className="mb-3 h-[46px]" aria-hidden="true" />
        <div className="space-y-5" aria-hidden="true">
          {rows.map((b) => (
            <div key={b.id} className="g4-card g4-tab relative p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="line-clamp-2 text-[15px] font-extrabold leading-snug text-[#2a2018]">
                    {b.title}
                  </p>
                  {b.material_type && b.material_type !== "كتاب" && (
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
                      {b.material_type}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11.5px] font-semibold text-[#8b7a68]">
                  {[b.subject, b.grade].filter(Boolean).join(" · ")}
                </p>
                {/* نفس ارتفاع صف الأزرار في الكارت الحقيقي */}
                <div className="mt-3 flex h-9 gap-2">
                  <span className="h-9 w-24 rounded-xl bg-[#fbf4e8]" />
                  <span className="h-9 w-20 rounded-xl bg-[#fbf4e8]" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
