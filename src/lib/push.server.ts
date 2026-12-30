// إشعارات التطبيق عبر Expo. التوكنات في جدول push_tokens، والقراءة/المسح
// بمفتاح الخدمة (السيرفر بس).
const EXPO_ENDPOINT = "https://exp.host/--/api/v2/push/send";
const BATCH = 100;

type PushMessage = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default";
  priority?: "high";
};

/** بيبعت إشعارات لمجموعة مستخدمين (أو لكل الأجهزة لو userIds فاضية). */
export async function sendPush(
  userIds: string[] | null,
  title: string,
  body: string,
  data?: Record<string, unknown>,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  let query = supabaseAdmin.from("push_tokens").select("token, user_id");
  if (userIds && userIds.length > 0) query = query.in("user_id", userIds);
  const { data: rows, error } = await query.limit(20000);
  if (error) {
    console.error("push: token lookup failed", error.message);
    return { sent: 0, failed: 0, removed: 0 };
  }

  const tokens = [...new Set((rows ?? []).map((r: any) => String(r.token)).filter(Boolean))];
  if (tokens.length === 0) return { sent: 0, failed: 0, removed: 0 };

  let sent = 0;
  let failed = 0;
  const dead: string[] = [];

  for (let i = 0; i < tokens.length; i += BATCH) {
    const chunk = tokens.slice(i, i + BATCH);
    const messages: PushMessage[] = chunk.map((to) => ({
      to,
      title: title.slice(0, 120),
      body: body.slice(0, 400),
      data: data ?? {},
      sound: "default",
      priority: "high",
    }));

    try {
      const res = await fetch(EXPO_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
        },
        body: JSON.stringify(messages),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: any[] };
      const tickets = Array.isArray(json?.data) ? json.data : [];
      tickets.forEach((t: any, idx: number) => {
        if (t?.status === "ok") {
          sent += 1;
          return;
        }
        failed += 1;
        const code = t?.details?.error;
        if (code === "DeviceNotRegistered" || code === "InvalidCredentials") {
          dead.push(chunk[idx]);
        }
      });
      if (tickets.length === 0) failed += chunk.length;
    } catch (e) {
      failed += chunk.length;
      console.error("push: batch failed", String(e).slice(0, 200));
    }
  }

  if (dead.length > 0) {
    await supabaseAdmin.from("push_tokens").delete().in("token", dead);
  }
  return { sent, failed, removed: dead.length };
}
