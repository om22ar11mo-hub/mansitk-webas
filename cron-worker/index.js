// worker صغير مستقل: بينادي مسار الأتمتة في الموقع كل ٥ دقايق.
// السر مش في الكود — بيتحط كـsecret على الـworker (CRON_SECRET).
async function run(env) {
  const url = `${env.TARGET_URL}/api/reset-cron`;
  const init = { method: "POST", headers: { "x-cron-secret": env.CRON_SECRET ?? "" } };
  // service binding الأول: fetch عادي بين workers على نفس الدومين بيرجع 1042
  const res = env.SITE ? await env.SITE.fetch(url, init) : await fetch(url, init);
  const body = await res.text();
  return { status: res.status, body: body.slice(0, 500) };
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(run(env).catch(() => undefined));
  },
  // للتشغيل اليدوي والفحص فقط — لازم نفس السر
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/run") return new Response("not found", { status: 404 });
    const given = request.headers.get("x-cron-secret") ?? "";
    if (!env.CRON_SECRET || given !== env.CRON_SECRET) {
      return new Response("forbidden", { status: 403 });
    }
    const out = await run(env);
    return Response.json({ target: env.TARGET_URL ?? null, ...out });
  },
};
