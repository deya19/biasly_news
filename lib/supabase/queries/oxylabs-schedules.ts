import { createServiceRoleClient } from "@/lib/supabase/server";
import type { OxylabsScheduleInsert, OxylabsScheduleRow, OxylabsScheduleRunInsert, OxylabsScheduleRunRow, SourceRow } from "@/lib/supabase/types";

export type SourceWithSchedule = SourceRow & {
  schedule: OxylabsScheduleRow | null;
};

export async function getActiveSourcesWithSchedules(): Promise<SourceWithSchedule[]> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("sources")
    .select("*, oxylabs_schedules(*)")
    .eq("active", true)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load active sources with schedules: ${error.message}`);
  }

  return (data ?? []).map((row: Record<string, unknown>) => {
    const schedules = row.oxylabs_schedules as OxylabsScheduleRow[] | OxylabsScheduleRow | null | undefined;
    let schedule: OxylabsScheduleRow | null = null;
    if (Array.isArray(schedules) && schedules.length > 0) {
      schedule = schedules[0];
    } else if (schedules && typeof schedules === "object" && !Array.isArray(schedules)) {
      schedule = schedules as OxylabsScheduleRow;
    }
    const source = row as SourceRow;
    return { ...source, schedule };
  });
}

export async function getStoredOxylabsScheduleIds(): Promise<string[]> {
  const client = createServiceRoleClient();

  const { data, error } = await client.from("oxylabs_schedules").select("oxylabs_schedule_id");

  if (error) {
    throw new Error(`Failed to load stored schedule IDs: ${error.message}`);
  }

  return (data ?? []).map((row: Record<string, unknown>) => String(row.oxylabs_schedule_id));
}

export async function upsertOxylabsSchedule(insert: OxylabsScheduleInsert): Promise<OxylabsScheduleRow> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("oxylabs_schedules")
    .upsert(
      { ...insert, updated_at: new Date().toISOString() },
      { onConflict: "source_id" }
    )
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to upsert Oxylabs schedule: ${error.message}`);
  }

  return data as OxylabsScheduleRow;
}

export async function insertScheduleRun(insert: OxylabsScheduleRunInsert): Promise<OxylabsScheduleRunRow> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("oxylabs_schedule_runs")
    .insert(insert)
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to insert schedule run: ${error.message}`);
  }

  return data as OxylabsScheduleRunRow;
}

const RUN_ID_CHUNK_SIZE = 100;

export async function getProcessedRunIds(scheduleDbId: string, runIds: string[]): Promise<Set<string>> {
  const client = createServiceRoleClient();
  const processed = new Set<string>();

  if (runIds.length === 0) {
    return processed;
  }

  for (let i = 0; i < runIds.length; i += RUN_ID_CHUNK_SIZE) {
    const chunk = runIds.slice(i, i + RUN_ID_CHUNK_SIZE);

    const { data, error } = await client
      .from("oxylabs_schedule_runs")
      .select("oxylabs_run_id")
      .eq("schedule_id", scheduleDbId)
      .in("oxylabs_run_id", chunk)
      .not("processed_at", "is", null);

    if (error) {
      throw new Error(`Failed to check processed run IDs: ${error.message}`);
    }

    for (const row of data ?? []) {
      processed.add(String((row as Record<string, unknown>).oxylabs_run_id));
    }
  }

  return processed;
}

export async function markScheduleRunProcessed(
  scheduleDbId: string,
  runId: string,
  resultStatus = "done"
): Promise<void> {
  const client = createServiceRoleClient();
  const now = new Date().toISOString();

  const { data: existing } = await client
    .from("oxylabs_schedule_runs")
    .select("id")
    .eq("schedule_id", scheduleDbId)
    .eq("oxylabs_run_id", runId)
    .maybeSingle();

  if (existing) {
    const { error } = await client
      .from("oxylabs_schedule_runs")
      .update({ result_status: resultStatus, processed_at: now })
      .eq("id", (existing as Record<string, unknown>).id as string);

    if (error) {
      throw new Error(`Failed to mark schedule run processed: ${error.message}`);
    }
    return;
  }

  const insert: OxylabsScheduleRunInsert = {
    schedule_id: scheduleDbId,
    oxylabs_run_id: runId,
    result_status: resultStatus,
    processed_at: now,
  };

  const { error } = await client.from("oxylabs_schedule_runs").insert(insert);

  if (error) {
    throw new Error(`Failed to insert processed schedule run: ${error.message}`);
  }
}
