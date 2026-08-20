import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { fail, notAuthenticated, ok, supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_announcements",
  title: "List announcements",
  description: "List the latest announcements published by the platform admins.",
  inputSchema: {
    limit: z.number().int().min(1).max(50).optional().describe("Max announcements to return (default 10)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    if (!ctx.isAuthenticated()) return notAuthenticated();
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("announcements")
      .select("id,title,content,type,pinned,image_url,created_at")
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit ?? 10);
    if (error) return fail(error.message);
    return ok(data ?? []);
  },
});
