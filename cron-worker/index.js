// worker صغير مستقل: بينادي مسار الأتمتة في الموقع كل ٥ دقايق.
// السر مش في الكود — بيتحط كـsecret على الـworker (CRON_SECRET).
export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      fetch(`${env.TARGET_URL}/api/reset-cron`, {
        method: "POST",
        headers: { "x-cron-secret": env.CRON_SECRET ?? "" },
      }).catch(() => undefined),
    );
  },
};
