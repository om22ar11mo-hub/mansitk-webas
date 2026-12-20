// worker مراقبة مستقل: كل ٥ دقايق بيسأل الموقع عن صحته، ولو فشل مرتين ورا
// بعض بيبعت رسالة تليجرام. مفيش أي مفتاح في الكود — كله secrets.
async function checkSite(env) {
  const url = `${env.TARGET_URL}/api/health-cron`;
  const init = {
    method: "POST",
    headers: { "x-cron-secret": env.CRON_SECRET ?? "" },
  };
  // service binding الأول: fetch عادي بين workers على نفس الدومين بيرجع 1042
  let res = null;
  if (env.SITE) {
    try {
      res = await env.SITE.fetch(url, init);
    } catch {
      res = null;
    }
  }
  if (!res || res.status >= 400) {
    try {
      const alt = await fetch(url, init);
      if (alt.status < 400 || !res) res = alt;
    } catch {
      /* سيب الرد الأول */
    }
  }
  if (!res) return { status: 0, data: { ok: false, raw: "site unreachable" } };
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { ok: false, raw: text.slice(0, 200) };
  }
  return { status: res.status, data };
}

function buildMessage(data) {
  const when = new Date().toLocaleString("en-GB", { timeZone: "Africa/Cairo" });
  if (data.reason === "connections_high") {
    return `⚠️ منصتك: اتصالات قاعدة البيانات وصلت ${data.connections} من ${data.maxConnections} (${when})`;
  }
  return `🚨 منصتك واقعة: آخر فحصين فشلوا (db=${data.dbOk ? "ok" : "down"}) — ${when}\nhttps://www.mansitk.workers.dev/healthz`;
}

async function sendTelegram(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return { sent: false, reason: "no_telegram_credentials" };
  }
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text,
      disable_web_page_preview: true,
    }),
  });
  return { sent: res.ok, status: res.status };
}

async function run(env) {
  const { status, data } = await checkSite(env);
  let telegram = null;
  if (data?.alert) {
    telegram = await sendTelegram(env, buildMessage(data));
  }
  return { status, data, telegram };
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(run(env).catch(() => undefined));
  },
  // تشغيل يدوي للفحص فقط — لازم نفس السر
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/run") return new Response("not found", { status: 404 });
    const given = request.headers.get("x-cron-secret") ?? "";
    if (!env.CRON_SECRET || given !== env.CRON_SECRET) {
      return new Response("forbidden", { status: 403 });
    }
    const out = await run(env);
    return Response.json({
      ...out,
      debug: {
        hasSecret: Boolean(env.CRON_SECRET),
        secretLen: (env.CRON_SECRET ?? "").length,
        hasSiteBinding: Boolean(env.SITE),
        hasTelegram: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
      },
    });
  },
};
