import { createServiceRoleClient } from "@/lib/supabase/server";
import { markArticleAnalyzed } from "./articles";
import type { AnalysisInsert, AnalysisRow } from "@/lib/supabase/types";

export async function insertAnalysis(analysis: AnalysisInsert): Promise<AnalysisRow> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("article_analyses")
    .insert(analysis)
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to insert analysis: ${error.message}`);
  }

  await markArticleAnalyzed(analysis.article_id);

  return data as AnalysisRow;
}
