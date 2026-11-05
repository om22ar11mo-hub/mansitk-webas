import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * دالة آمنة لا تكشف بيانات المسجلين خارجياً
 */
export const checkHealth = createServerFn({ method: "GET" }).handler(async () => {
  return { status: "ok" };
});
