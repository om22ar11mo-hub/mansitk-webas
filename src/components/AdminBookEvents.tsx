import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type EventRow = {
  book_id: string;
  user_id: string;
  event_type: string;
  created_at: string;
};

type BookRow = {
  id: string;
  title: string;
  subject: string;
  grade: string | null;
  book_type: string | null;
  material_type: string | null;
  view_count: number;
  download_count: number;
};

type Profile = { id: string; name: string; phone: string | null; grade: string | null };

const DAYS = 30;

function since(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

// التاريخ والوقت بتوقيت القاهرة، بأرقام لاتينية وترتيب ثابت عشان يبان صح في RTL
function when(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function dayKey(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
}

export function AdminBookEvents() {
  const [q, setQ] = useState("");
  const [openBook, setOpenBook] = useState<string | null>(null);
  const [openStudent, setOpenStudent] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["book-events", DAYS],
    staleTime: 60 * 1000,
    queryFn: async () => {
      const events = await fetchAllRows<EventRow>(() =>
        supabase
          .from("book_events")
          .select("book_id, user_id, event_type, created_at")
          .gte("created_at", since(DAYS))
          .order("created_at", { ascending: false }),
      );
      const books = await fetchAllRows<BookRow>(() =>
        supabase
          .from("books")
          .select("id, title, subject, grade, book_type, material_type, view_count, download_count")
          .order("title"),
      );
      const ids = [...new Set(events.map((e) => e.user_id))];
      const profiles: Profile[] = [];
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        const { data: rows, error: pErr } = await supabase
          .from("profiles")
          .select("id, name, phone, grade")
          .in("id", chunk);
        if (pErr) throw pErr;
        profiles.push(...((rows ?? []) as Profile[]));
      }
      return { events, books, profiles };
    },
  });

  const model = useMemo(() => {
    const events = data?.events ?? [];
    const books = new Map((data?.books ?? []).map((b) => [b.id, b]));
    const people = new Map((data?.profiles ?? []).map((p) => [p.id, p]));

    const today = dayKey(new Date().toISOString());
    const week = since(7);
    const month = since(DAYS);

    const stat = { viewsToday: 0, viewsWeek: 0, viewsMonth: 0, dlToday: 0, dlWeek: 0, dlMonth: 0 };
    const activeToday = new Set<string>();
    const activeWeek = new Set<string>();
    const activeMonth = new Set<string>();

    type Agg = {
      views: number;
      downloads: number;
      last: string;
      people: Map<string, { views: number; downloads: number; last: string }>;
    };
    const byBook = new Map<string, Agg>();
    const byUser = new Map<string, { views: number; downloads: number; last: string; books: Map<string, { views: number; downloads: number; last: string }> }>();

    for (const e of events) {
      const isView = e.event_type === "view";
      const inWeek = e.created_at >= week;
      if (isView) {
        stat.viewsMonth += 1;
        if (inWeek) stat.viewsWeek += 1;
        if (dayKey(e.created_at) === today) stat.viewsToday += 1;
      } else {
        stat.dlMonth += 1;
        if (inWeek) stat.dlWeek += 1;
        if (dayKey(e.created_at) === today) stat.dlToday += 1;
      }
      activeMonth.add(e.user_id);
      if (inWeek) activeWeek.add(e.user_id);
      if (dayKey(e.created_at) === today) activeToday.add(e.user_id);

      const b = byBook.get(e.book_id) ?? { views: 0, downloads: 0, last: e.created_at, people: new Map() };
      if (isView) b.views += 1;
      else b.downloads += 1;
      if (e.created_at > b.last) b.last = e.created_at;
      const bp = b.people.get(e.user_id) ?? { views: 0, downloads: 0, last: e.created_at };
      if (isView) bp.views += 1;
      else bp.downloads += 1;
      if (e.created_at > bp.last) bp.last = e.created_at;
      b.people.set(e.user_id, bp);
      byBook.set(e.book_id, b);

      const u = byUser.get(e.user_id) ?? { views: 0, downloads: 0, last: e.created_at, books: new Map() };
      if (isView) u.views += 1;
      else u.downloads += 1;
      if (e.created_at > u.last) u.last = e.created_at;
      const ub = u.books.get(e.book_id) ?? { views: 0, downloads: 0, last: e.created_at };
      if (isView) ub.views += 1;
      else ub.downloads += 1;
      if (e.created_at > ub.last) ub.last = e.created_at;
      u.books.set(e.book_id, ub);
      byUser.set(e.user_id, u);
    }

    const topBooks = [...byBook.entries()]
      .sort((a, b) => b[1].views + b[1].downloads - (a[1].views + a[1].downloads))
      .slice(0, 10)
      .map(([id, agg]) => ({ book: books.get(id), agg }));

    return { events, books, bookCount: (data?.books ?? []).length, people, stat, activeToday, activeWeek, activeMonth, byBook, byUser, topBooks };
  }, [data]);

  const name = (id: string) => model.people.get(id)?.name?.trim() || "طالب محذوف";
  const phone = (id: string) => model.people.get(id)?.phone ?? "—";
  const bookTitle = (id: string) => model.books.get(id)?.title ?? "كتاب محذوف";

  const card = (label: string, today: number, week: number, month: number, tone: string) => (
    <div className="rounded-xl bg-surface p-3">
      <p className="text-xs font-extrabold text-muted-foreground">{label}</p>
      <p className={`mt-1 text-xl font-extrabold ${tone}`}>{month}</p>
      <p className="text-[11px] text-muted-foreground">آخر ٣٠ يوم</p>
      <div className="mt-2 flex gap-3 text-[11px] text-muted-foreground">
        <span>النهاردة: <b className="text-foreground">{today}</b></span>
        <span>٧ أيام: <b className="text-foreground">{week}</b></span>
      </div>
    </div>
  );

  if (isLoading) return <p className="p-4 text-sm text-muted-foreground">جاري تحميل الإحصائيات...</p>;
  if (error)
    return <p className="p-4 text-sm text-destructive">تعذّر تحميل الإحصائيات، جرّب تحديث الصفحة.</p>;

  const needle = q.trim();
  const matchText = (s: string) => !needle || s.includes(needle);

  const bookRows = [...model.byBook.entries()]
    .map(([id, agg]) => ({ id, agg, book: model.books.get(id) }))
    .filter((r) => matchText(r.book?.title ?? "") || matchText(r.book?.subject ?? ""))
    .sort((a, b) => b.agg.views + b.agg.downloads - (a.agg.views + a.agg.downloads));

  const studentRows = [...model.byUser.entries()]
    .map(([id, agg]) => ({ id, agg }))
    .filter((r) => matchText(name(r.id)) || matchText(phone(r.id) ?? ""))
    .sort((a, b) => (a.agg.last < b.agg.last ? 1 : -1));

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-card p-4 shadow-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-extrabold">📈 إحصائيات الكتب والمراجعات</h3>
          <span className="text-[11px] text-muted-foreground">
            آخر {DAYS} يوم · {model.events.length} حدث · بتتسجل من السيرفر
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {card("مشاهدات", model.stat.viewsToday, model.stat.viewsWeek, model.stat.viewsMonth, "text-sky-600 dark:text-sky-400")}
          {card("تحميلات", model.stat.dlToday, model.stat.dlWeek, model.stat.dlMonth, "text-emerald-600 dark:text-emerald-400")}
          {card(
            "طلبة نشطين",
            model.activeToday.size,
            model.activeWeek.size,
            model.activeMonth.size,
            "text-purple-600 dark:text-purple-400",
          )}
          <div className="rounded-xl bg-surface p-3">
            <p className="text-xs font-extrabold text-muted-foreground">كتب اتفتحت</p>
            <p className="mt-1 text-xl font-extrabold">{model.byBook.size}</p>
            <p className="text-[11px] text-muted-foreground">من إجمالي {model.bookCount} كتاب</p>
          </div>
        </div>

        <div className="mt-3 rounded-xl bg-surface p-3">
          <p className="mb-2 text-xs font-extrabold text-muted-foreground">أكتر ١٠ كتب (مشاهدات + تحميلات)</p>
          {model.topBooks.length === 0 ? (
            <p className="text-xs text-muted-foreground">لسه مفيش نشاط.</p>
          ) : (
            <div className="space-y-1.5">
              {model.topBooks.map(({ book, agg }, i) => {
                const total = agg.views + agg.downloads;
                const max = model.topBooks[0] ? model.topBooks[0].agg.views + model.topBooks[0].agg.downloads : 1;
                return (
                  <div key={book?.id ?? i} className="flex items-center gap-2 text-xs">
                    <span className="w-4 shrink-0 text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{book?.title ?? "كتاب محذوف"}</span>
                    <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted sm:w-28">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${Math.max(6, Math.round((total / max) * 100))}%` }}
                      />
                    </span>
                    <span className="w-14 shrink-0 text-left font-bold tabular-nums">
                      {agg.views} / {agg.downloads}
                    </span>
                  </div>
                );
              })}
              <p className="pt-1 text-[10px] text-muted-foreground">الأرقام: مشاهدات / تحميلات</p>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-2xl bg-card p-3 shadow-card">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="دوّر باسم كتاب أو طالب أو رقم"
          className="h-9"
        />
      </div>

      <Tabs defaultValue="books" className="space-y-3">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="books" className="shrink-0 px-3">لكل كتاب</TabsTrigger>
          <TabsTrigger value="students" className="shrink-0 px-3">لكل طالب</TabsTrigger>
        </TabsList>

        <TabsContent value="books" className="space-y-2">
          {bookRows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">مفيش كتب فيها نشاط في الفترة دي.</p>
          ) : (
            <div className="space-y-2">
              {bookRows.map(({ id, agg, book }) => {
                const open = openBook === id;
                const people = [...agg.people.entries()].sort((a, b) => (a[1].last < b[1].last ? 1 : -1));
                return (
                  <div key={id} className="rounded-xl bg-card p-3 shadow-card">
                    <button
                      type="button"
                      onClick={() => setOpenBook(open ? null : id)}
                      className="flex w-full items-center gap-2 text-right"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-extrabold">{book?.title ?? "كتاب محذوف"}</span>
                        <span className="block text-[11px] text-muted-foreground">
                          {[book?.grade, book?.subject, book?.book_type].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] leading-tight text-muted-foreground">
                        <span className="block">👁️ {agg.views} مشاهدة</span>
                        <span className="block">⬇️ {agg.downloads} تحميل</span>
                      </span>
                      {open ? <ChevronUp className="size-4 shrink-0" /> : <ChevronDown className="size-4 shrink-0" />}
                    </button>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      العدّاد القديم (من أول السنة): {book?.view_count ?? 0} مشاهدة · {book?.download_count ?? 0} تحميل
                    </p>
                    {open && (
                      <div className="mt-2 space-y-1 border-t border-border pt-2">
                        {people.map(([uid, p]) => (
                          <div key={uid} className="flex items-center justify-between gap-2 text-xs">
                            <span className="min-w-0 truncate">
                              {name(uid)} <span className="text-muted-foreground" dir="ltr">{phone(uid)}</span>
                            </span>
                            <span className="shrink-0 text-[10px] text-muted-foreground">
                              {p.views ? `👁️ ${p.views} ` : ""}
                              {p.downloads ? `⬇️ ${p.downloads} ` : ""}
                              {when(p.last)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="students" className="space-y-2">
          {studentRows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">مفيش طلبة عندهم نشاط في الفترة دي.</p>
          ) : (
            <div className="space-y-2">
              {studentRows.map(({ id, agg }) => {
                const open = openStudent === id;
                const items = [...agg.books.entries()].sort((a, b) => (a[1].last < b[1].last ? 1 : -1));
                return (
                  <div key={id} className="rounded-xl bg-card p-3 shadow-card">
                    <button
                      type="button"
                      onClick={() => setOpenStudent(open ? null : id)}
                      className="flex w-full items-center gap-2 text-right"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-extrabold">{name(id)}</span>
                        <span className="block text-[11px] text-muted-foreground" dir="ltr">
                          {phone(id)}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] leading-tight text-muted-foreground">
                        <span className="block">👁️ {agg.views} · ⬇️ {agg.downloads}</span>
                        <span className="block">{items.length} كتاب</span>
                      </span>
                      {open ? <ChevronUp className="size-4 shrink-0" /> : <ChevronDown className="size-4 shrink-0" />}
                    </button>
                    <p className="mt-1 text-[10px] text-muted-foreground">آخر نشاط: {when(agg.last)}</p>
                    {open && (
                      <div className="mt-2 space-y-1 border-t border-border pt-2">
                        {items.map(([bid, v]) => (
                          <div key={bid} className="flex items-center justify-between gap-2 text-xs">
                            <span className="min-w-0 truncate">{bookTitle(bid)}</span>
                            <span className="shrink-0 text-[10px] text-muted-foreground">
                              {v.views ? `👁️ ${v.views} ` : ""}
                              {v.downloads ? `⬇️ ${v.downloads} ` : ""}
                              {when(v.last)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
