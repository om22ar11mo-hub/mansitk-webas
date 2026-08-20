import { defineTool } from "@lovable.dev/mcp-js";
import { fail, notAuthenticated, ok, supabaseForUser } from "../supabase";

export default defineTool({
  name: "my_profile",
  title: "My profile",
  description:
    "Get the signed-in student's profile on منصة ابدأ للتعلم: name, grade, education track, study path and elective subject.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return notAuthenticated();
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("profiles")
      .select("id,name,grade,track,study_path,elective,avatar_url,created_at")
      .eq("id", ctx.getUserId()!)
      .maybeSingle();
    if (error) return fail(error.message);
    if (!data) return fail("No profile found for this account.");
    return ok(data);
  },
});
