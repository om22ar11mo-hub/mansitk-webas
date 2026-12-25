// شاشة الأدمن لاعتماد إشارات الكلمات اللي الطلبة بيرفعوها.
// القاعدة: مفيش اعتماد بكلمة عليها أقل من ٣ تسجيلات من ٣ مستخدمين مختلفين.
// الاعتماد/الرفض بيمس كل الصفوف المعلّقة لنفس الكلمة.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

type Row = {
  id: string;
  word: string;
  created_by: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  approved_at: string | null;
  rejection_reason: string | null;
};

type Group = {
  word: string;
  total: number;
  users: number;
  pending: number;
  approved: number;
  rejected: number;
  last: string;
  reason: string | null;
};

// الجدول لسه مش في types المولّدة من Supabase — بنستخدمه بنفس طريقة صفحة الترجمة
const db = supabase as unknown as { from: (table: string) => any };

const MIN_USERS = 3;
type Filter = "pending" | "approved" | "rejected" | "all";

function groupRows(rows: Row[]): Group[] {
  const map = new Map<string, { g: Group; users: Set<string> }>();
  for (const r of rows) {
    const key = r.word.trim().toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      entry = {
        g: { word: r.word.trim(), total: 0, users: 0, pending: 0, approved: 0, rejected: 0, last: r.created_at, reason: null },
        users: new Set<string>(),
      };
      map.set(key, entry);
    }
    const g = entry.g;
    entry.users.add(r.created_by);
    g.total += 1;
    g[r.status] += 1;
    if (r.created_at > g.last) g.last = r.created_at;
    if (r.rejection_reason) g.reason = r.rejection_reason;
  }
  const out = [...map.values()].map(({ g, users }) => ({ ...g, users: users.size }));
  out.sort((a, b) => (a.last < b.last ? 1 : -1));
  return out;
}

export function SignPrototypesAdmin() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [filter, setFilter] = useState<Filter>("pending");
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ["sign-prototypes", "admin"],
    queryFn: async () => {
      const { data, error } = await db
        .from("sign_prototypes")
        .select("id, word, created_by, status, created_at, approved_at, rejection_reason")
        .order("created_at", { ascending: false })
        .limit(2000);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const groups = useMemo(() => groupRows(rows), [rows]);
  const shown = useMemo(() => {
    if (filter === "all") return groups;
    return groups.filter((g) => g[filter] > 0);
  }, [groups, filter]);

  const stats = useMemo(
    () => ({
      pendingWords: groups.filter((g) => g.pending > 0).length,
      approvedWords: groups.filter((g) => g.approved > 0).length,
      rejectedWords: groups.filter((g) => g.rejected > 0).length,
      recordings: rows.length,
    }),
    [groups, rows.length],
  );

  const refresh = () => qc.invalidateQueries({ queryKey: ["sign-prototypes"] });

  const approve = async (g: Group) => {
    if (g.users < MIN_USERS) {
      toast.error(`محتاج ${MIN_USERS} تسجيلات مختلفة على الأقل — الكلمة دي عليها ${g.users}`);
      return;
    }
    setBusy(g.word);
    const { error } = await db
      .from("sign_prototypes")
      .update({
        status: "approved",
        approved_by: user?.id ?? null,
        approved_at: new Date().toISOString(),
        rejection_reason: null,
      })
      .ilike("word", g.word)
      .eq("status", "pending");
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`«${g.word}» اتعمدت`);
    refresh();
  };

  const reject = async (g: Group) => {
    const why = reason.trim();
    if (why.length < 3) {
      toast.error("اكتب سبب الرفض الأول");
      return;
    }
    setBusy(g.word);
    const { error } = await db
      .from("sign_prototypes")
      .update({
        status: "rejected",
        approved_by: user?.id ?? null,
        rejection_reason: why,
      })
      .ilike("word", g.word)
      .eq("status", "pending");
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`«${g.word}» اترفضت`);
    setRejecting(null);
    setReason("");
    refresh();
  };

  const chips: { key: Filter; label: string; n: number }[] = [
    { key: "pending", label: "معلّقة", n: stats.pendingWords },
    { key: "approved", label: "معتمدة", n: stats.approvedWords },
    { key: "rejected", label: "مرفوضة", n: stats.rejectedWords },
    { key: "all", label: "الكل", n: groups.length },
  ];

  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-4">
        <h3 className="font-extrabold">✋ إشارات الكلمات</h3>
        <p className="text-[11px] leading-5 text-muted-foreground">
          كل كلمة بتظهر للطلبة لما تتعمد من هنا. مفيش اعتماد تلقائي: الاعتماد محتاج {MIN_USERS} تسجيلات
          مختلفة على الأقل، والرفض محتاج سبب مكتوب.
        </p>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-xl bg-surface px-3 py-2">
            <div className="text-muted-foreground">كلمات معلّقة</div>
            <div className="font-extrabold">{stats.pendingWords}</div>
          </div>
          <div className="rounded-xl bg-surface px-3 py-2">
            <div className="text-muted-foreground">كلمات معتمدة</div>
            <div className="font-extrabold">{stats.approvedWords}</div>
          </div>
          <div className="rounded-xl bg-surface px-3 py-2">
            <div className="text-muted-foreground">كلمات مرفوضة</div>
            <div className="font-extrabold">{stats.rejectedWords}</div>
          </div>
          <div className="rounded-xl bg-surface px-3 py-2">
            <div className="text-muted-foreground">إجمالي التسجيلات</div>
            <div className="font-extrabold">{stats.recordings}</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {chips.map((c) => (
            <Button
              key={c.key}
              size="sm"
              variant={filter === c.key ? "default" : "secondary"}
              className="text-xs"
              onClick={() => setFilter(c.key)}
            >
              {c.label} ({c.n})
            </Button>
          ))}
          <Button size="sm" variant="ghost" className="text-xs" onClick={refresh}>
            تحديث
          </Button>
        </div>
      </Card>

      {isLoading && <p className="text-xs text-muted-foreground">بيحمّل…</p>}
      {error && <p className="text-xs text-destructive">{(error as Error).message}</p>}
      {!isLoading && shown.length === 0 && (
        <p className="rounded-2xl bg-card p-4 text-center text-xs text-muted-foreground">
          مفيش كلمات في القسم ده.
        </p>
      )}

      {shown.map((g) => {
        const enough = g.users >= MIN_USERS;
        return (
          <Card key={g.word} className="space-y-2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-extrabold">{g.word}</span>
                <Badge variant="secondary" className="text-[10px]">
                  {g.users} مستخدمين · {g.total} تسجيل
                </Badge>
                {g.pending > 0 && (
                  <Badge className="bg-amber-500/15 text-[10px] text-amber-700 dark:text-amber-300">
                    {g.pending} معلّق
                  </Badge>
                )}
                {g.approved > 0 && (
                  <Badge className="bg-emerald-500/15 text-[10px] text-emerald-700 dark:text-emerald-300">
                    معتمدة
                  </Badge>
                )}
                {g.rejected > 0 && (
                  <Badge className="bg-destructive/15 text-[10px] text-destructive">مرفوضة</Badge>
                )}
              </div>
              <span className="text-[10px] text-muted-foreground">
                آخر تسجيل: {new Date(g.last).toLocaleDateString("ar-EG")}
              </span>
            </div>

            {g.reason && <p className="text-[11px] text-muted-foreground">سبب الرفض: {g.reason}</p>}

            {g.pending > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  className="text-xs"
                  disabled={!enough || busy === g.word}
                  onClick={() => approve(g)}
                >
                  اعتماد
                </Button>
                {!enough && (
                  <span className="text-[10px] text-muted-foreground">
                    محتاج {MIN_USERS - g.users} تسجيل كمان قبل الاعتماد
                  </span>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  className="text-xs"
                  onClick={() => {
                    setRejecting(rejecting === g.word ? null : g.word);
                    setReason("");
                  }}
                >
                  رفض
                </Button>
              </div>
            )}

            {rejecting === g.word && (
              <div className="space-y-2">
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="سبب الرفض (بيتشال مع الكلمة، وبيظهر هنا بس)"
                  className="text-xs"
                  rows={2}
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="destructive"
                    className="text-xs"
                    disabled={busy === g.word}
                    onClick={() => reject(g)}
                  >
                    تأكيد الرفض
                  </Button>
                  <Button size="sm" variant="ghost" className="text-xs" onClick={() => setRejecting(null)}>
                    إلغاء
                  </Button>
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
