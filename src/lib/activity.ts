import { supabase } from "@/integrations/supabase/client";

/** Records an action in the activity log (used for student & moderator monitoring). */
export async function logActivity(userId: string | undefined, event: string, detail?: string) {
  if (!userId) return;
  await supabase.from("activity").insert({ user_id: userId, event, detail: detail ?? null });
}
