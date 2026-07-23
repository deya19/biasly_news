import { analyzeArticle } from "./analysis";
import { getPendingArticles, insertAnalysis } from "@/lib/supabase/queries/articles";
import { insertLog } from "@/lib/supabase/queries/logs";

const DEFAULT_BATCH_SIZE = Number(process.env.ANALYSIS_BATCH_SIZE ?? "5");

function log(level: "info" | "warn" | "error", message: string, metadata?: Record<string, unknown>) {
  console[level](`[analyze] ${message}`, metadata ?? "");
  insertLog(level, "analyze", message, metadata ?? undefined).catch((err) => {
    console.error("[analyze] Failed to write log", err);
  });
}

export type AnalyzeSummary = {
  status: "success" | "partial" | "failed";
  analyzed: number;
  failed: number;
  skipped: number;
  totalPending: number;
  totalDurationMs: number;
  message?: string;
};

export async function runAnalysisPipeline(options?: {
  limit?: number;
  articleIds?: string[];
}): Promise<AnalyzeSummary> {
  const startTime = Date.now();
  const batchSize = DEFAULT_BATCH_SIZE > 0 ? DEFAULT_BATCH_SIZE : 5;
  const requestedLimit = options?.limit;
  const requestedIds = options?.articleIds;

  let analyzed = 0;
  let failed = 0;
  const skipped = 0;
  let totalPending = 0;
  let hasError = false;

  try {
    log("info", "Analysis run started", { requestedLimit, requestedIds });

    while (true) {
      const remainingLimit = requestedLimit ? requestedLimit - analyzed : batchSize;
      if (requestedLimit && remainingLimit <= 0) {
        break;
      }

      const currentBatchSize = Math.max(1, Math.min(batchSize, remainingLimit ?? batchSize));
      const pending = await getPendingArticles(currentBatchSize, requestedIds);

      if (pending.length === 0) {
        log("info", "No more pending articles");
        break;
      }

      totalPending += pending.length;

      for (const article of pending) {
        const result = await analyzeArticle(article);

        if (!result.ok) {
          failed += 1;
          log("error", `Failed to analyze article ${article.id}`, {
            articleId: article.id,
            title: article.title,
            error: result.error,
          });
          continue;
        }

        try {
          await insertAnalysis(result.analysis);
          analyzed += 1;
          log("info", `Analyzed article ${article.id}`, {
            articleId: article.id,
            title: article.title,
            model: result.analysis.model,
          });
        } catch (err) {
          failed += 1;
          hasError = true;
          const error = err instanceof Error ? err.message : String(err);
          log("error", `Failed to save analysis for article ${article.id}`, {
            articleId: article.id,
            title: article.title,
            error,
          });
        }
      }

      if (requestedIds) {
        break;
      }
    }
  } catch (err) {
    hasError = true;
    const message = err instanceof Error ? err.message : String(err);
    log("error", "Analysis pipeline failed", { error: message });
    return {
      status: "failed",
      analyzed,
      failed,
      skipped,
      totalPending,
      totalDurationMs: Date.now() - startTime,
      message,
    };
  }

  const status: AnalyzeSummary["status"] = hasError ? (analyzed > 0 ? "partial" : "failed") : "success";

  const summary: AnalyzeSummary = {
    status,
    analyzed,
    failed,
    skipped,
    totalPending,
    totalDurationMs: Date.now() - startTime,
  };

  log("info", "Analysis run completed", summary);

  return summary;
}
