import { NextRequest, NextResponse } from "next/server";
import { runScheduledScrape, type ScrapeSummary } from "@/lib/scraping/pipeline";
import { runAnalysisPipeline, type AnalyzeSummary } from "@/lib/ai/pipeline";
import { insertLog } from "@/lib/supabase/queries/logs";

function validateCronSecret(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.warn("[cron] CRON_SECRET not set; allowing request for local development");
    return true;
  }

  const auth = request.headers.get("authorization") ?? "";
  const parts = auth.split(" ");
  const bearer = parts.length === 2 && parts[0].toLowerCase() === "bearer" ? parts[1] : "";
  return bearer === cronSecret;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (request.method !== "GET") {
    return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
  }

  if (!validateCronSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startTime = Date.now();
  await insertLog("info", "cron", "Cron pipeline started").catch(() => {});

  let scrapeSummary: ScrapeSummary | { status: "failed"; error: string };
  try {
    scrapeSummary = await runScheduledScrape();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    scrapeSummary = { status: "failed", error: message };
    await insertLog("error", "cron", "Scheduled scrape failed in cron", { error: message }).catch(() => {});
  }

  let analysisSummary: AnalyzeSummary;
  try {
    analysisSummary = await runAnalysisPipeline();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    analysisSummary = {
      status: "failed",
      analyzed: 0,
      failed: 0,
      skipped: 0,
      totalPending: 0,
      totalDurationMs: 0,
      message,
    };
    await insertLog("error", "cron", "Analysis failed in cron", { error: message }).catch(() => {});
  }

  const totalDurationMs = Date.now() - startTime;
  await insertLog("info", "cron", "Cron pipeline completed", { totalDurationMs }).catch(() => {});

  return NextResponse.json({ scrape: scrapeSummary, analysis: analysisSummary, totalDurationMs });
}
