// Rate limit مشترك بين مسارات السيرفر — العدّاد في الداتابيز عشان يشتغل على كل الـisolates.
// بيرجّع true لو الطلب مسموح، وfalse لو تعدّى الحد.
export async function allowRequest(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // الدالة دي بتتضاف بالـmigration، فمش موجودة في الأنواع المولّدة
    const client = supabaseAdmin as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
    };
    const { data, error } = await client.rpc("rate_limit_hit", {
      _key: key,
      _limit: limit,
      _window_seconds: windowSeconds,
    });
    if (error) {
      // لو الدالة لسه مش موجودة على الداتابيز (قبل الـmigration) منكسرش الموقع
      if (/does not exist|PGRST202|schema cache/i.test(error.message)) return true;
      return true;
    }
    return data !== false;
  } catch {
    return true;
  }
}

/** IP العميل على Cloudflare */
export function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip") ||
    (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    "unknown"
  );
}
