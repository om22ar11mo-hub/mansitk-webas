// فلاج بسيط (مش توكن) في كوكي: "فيه جلسة على الجهاز ده".
// الهدف إن السيرفر يعرف يرسم هيكل التطبيق بدل الصفحة العامة لما اليوزر مسجّل،
// فمايحصلش تبديل كامل للصفحة بعد الهايدريشن (ده كان بيضيّع ثانية كاملة على الموبايل).
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

export const AUTH_FLAG_COOKIE = "ms_auth";

export const hasAuthCookie = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const req = getRequest();
    const cookie = req?.headers?.get("cookie") || "";
    return new RegExp(`(?:^|;\\s*)${AUTH_FLAG_COOKIE}=1(?:;|$)`).test(cookie);
  } catch {
    return false;
  }
});
