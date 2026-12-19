import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const getProfile = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("users")
    .select("id, name, nickname, role, avatar_url")
    .eq("id", userId)
    .single();

  return profile ?? null;
});
