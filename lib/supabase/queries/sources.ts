import { createServiceRoleClient } from "@/lib/supabase/server";
import type { SourceRow } from "@/lib/supabase/types";

export async function getActiveSources(): Promise<SourceRow[]> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("sources")
    .select("*")
    .eq("active", true)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load active sources: ${error.message}`);
  }

  return (data ?? []) as SourceRow[];
}
