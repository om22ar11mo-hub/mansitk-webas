/** بيجيب توكن صالح للجلسة، ولو الطلب رجع 401 بيجدّد ويحاول تاني. */
export async function ownerGateFetch(path: string): Promise<{ ok: boolean; owner: boolean }> {
  const call = async (token?: string) => {
    const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const j = (await res.json().catch(() => ({}))) as { owner?: boolean };
    return { status: res.status, owner: Boolean(j.owner) };
  };
  const { supabase } = await import("@/integrations/supabase/client");
  let { data } = await supabase.auth.getSession();
  let token = data?.session?.access_token;
  let r = await call(token);
  if (r.status === 401) {
    const refreshed = await supabase.auth.refreshSession().catch(() => null);
    token = refreshed?.data?.session?.access_token ?? token;
    r = await call(token);
  }
  return { ok: r.status === 200, owner: r.owner };
}
