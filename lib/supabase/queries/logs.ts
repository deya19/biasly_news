import { createServiceRoleClient } from "@/lib/supabase/server";
import type { LogInsert, LogRow } from "@/lib/supabase/types";

export async function insertLog(
  level: LogInsert["level"],
  source: LogInsert["source"],
  message: LogInsert["message"],
  metadata?: Record<string, unknown>
): Promise<LogRow> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("logs")
    .insert({ level, source, message, metadata })
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to insert log: ${error.message}`);
  }

  return data as LogRow;
}

export async function getRecentLogs(limit = 100): Promise<LogRow[]> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Failed to load recent logs: ${error.message}`);
  }

  return (data ?? []) as LogRow[];
}
