import { defineTool } from "@lovable.dev/mcp-js";
import { fail, notAuthenticated, ok, supabaseForUser } from "../supabase";

export default defineTool({
  name: "my_support_tickets",
  title: "My support tickets",
  description: "List the signed-in student's support tickets with their status and any admin reply.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return notAuthenticated();
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("support_tickets")
      .select("id,subject,message,status,admin_reply,replied_at,created_at")
      .eq("user_id", ctx.getUserId()!)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return fail(error.message);
    return ok(data ?? []);
  },
});
