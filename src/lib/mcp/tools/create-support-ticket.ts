import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { fail, notAuthenticated, ok, supabaseForUser } from "../supabase";

export default defineTool({
  name: "create_support_ticket",
  title: "Create support ticket",
  description: "Open a technical-support ticket on behalf of the signed-in student.",
  inputSchema: {
    subject: z.string().trim().min(2).max(120).describe("Short subject of the ticket."),
    message: z.string().trim().min(5).max(4000).describe("Full description of the problem."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ subject, message }, ctx) => {
    if (!ctx.isAuthenticated()) return notAuthenticated();
    const supabase = supabaseForUser(ctx);
    const userId = ctx.getUserId()!;
    const { data: profile } = await supabase
      .from("profiles")
      .select("name")
      .eq("id", userId)
      .maybeSingle();
    const { data, error } = await supabase
      .from("support_tickets")
      .insert({
        user_id: userId,
        student_name: profile?.name ?? "طالب",
        subject,
        message,
        status: "open",
      })
      .select("id,subject,status,created_at")
      .maybeSingle();
    if (error) return fail(error.message);
    return ok(data);
  },
});
