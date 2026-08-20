import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { fail, notAuthenticated, ok, supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_books",
  title: "List books",
  description: "List the PDF books available in the library, optionally filtered by subject or title search.",
  inputSchema: {
    subject: z.string().trim().optional().describe("Filter by subject name, e.g. رياضة."),
    search: z.string().trim().optional().describe("Case-insensitive search in the book title."),
    limit: z.number().int().min(1).max(100).optional().describe("Max rows to return (default 25)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ subject, search, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return notAuthenticated();
    const supabase = supabaseForUser(ctx);
    let query = supabase
      .from("books")
      .select("id,title,subject,view_count,download_count,created_at")
      .order("created_at", { ascending: false })
      .limit(limit ?? 25);
    if (subject) query = query.ilike("subject", `%${subject}%`);
    if (search) query = query.ilike("title", `%${search}%`);
    const { data, error } = await query;
    if (error) return fail(error.message);
    return ok(data ?? []);
  },
});
