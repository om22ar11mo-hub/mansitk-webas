import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { fail, notAuthenticated, ok, supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_islamic_content",
  title: "List Quran verses and hadiths",
  description: "List the Quran verses and/or prophetic hadiths published on the platform, newest first.",
  inputSchema: {
    kind: z.enum(["quran", "hadith", "both"]).optional().describe("Which content to return (default both)."),
    limit: z.number().int().min(1).max(50).optional().describe("Max rows per kind (default 10)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ kind, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return notAuthenticated();
    const supabase = supabaseForUser(ctx);
    const want = kind ?? "both";
    const take = limit ?? 10;
    const result: Record<string, unknown> = {};
    if (want === "quran" || want === "both") {
      const { data, error } = await supabase
        .from("quran_verses")
        .select("id,ref,text,tafsir,created_at")
        .order("created_at", { ascending: false })
        .limit(take);
      if (error) return fail(error.message);
      result.quran_verses = data ?? [];
    }
    if (want === "hadith" || want === "both") {
      const { data, error } = await supabase
        .from("hadiths")
        .select("id,ref,text,tafsir,created_at")
        .order("created_at", { ascending: false })
        .limit(take);
      if (error) return fail(error.message);
      result.hadiths = data ?? [];
    }
    return ok(result);
  },
});
