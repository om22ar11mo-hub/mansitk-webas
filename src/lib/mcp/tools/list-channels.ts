import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { fail, notAuthenticated, ok, supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_channels",
  title: "List teacher channels",
  description: "List the teachers' YouTube channels published on the platform, optionally filtered by subject.",
  inputSchema: {
    subject: z.string().trim().optional().describe("Filter by subject name."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ subject }, ctx) => {
    if (!ctx.isAuthenticated()) return notAuthenticated();
    const supabase = supabaseForUser(ctx);
    let query = supabase
      .from("youtube_links")
      .select("id,name,subject,url,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (subject) query = query.ilike("subject", `%${subject}%`);
    const { data, error } = await query;
    if (error) return fail(error.message);
    return ok(data ?? []);
  },
});
