import { NextRequest, NextResponse } from "next/server";
import { runManualScrape, type ScrapeSummary } from "@/lib/scraping/pipeline";
import { getPostHogClient } from "@/lib/posthog-server";
import { z } from "zod";

const requestSchema = z.object({
  sourceIds: z.array(z.string().uuid()).optional(),
  perSourceLimit: z.number().int().min(1).max(20).optional(),
});

function validateAdminSecret(request: NextRequest): boolean {
  const adminSecret = process.env.BIASLY_ADMIN_SECRET;
  if (!adminSecret) {
    return false;
  }
  const header = request.headers.get("x-biasly-admin-secret");
  return header === adminSecret;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (request.method !== "POST") {
    return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
  }

  if (!validateAdminSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const summary: ScrapeSummary = await runManualScrape({
      sourceIds: parsed.data.sourceIds,
      perSourceLimit: parsed.data.perSourceLimit,
    });

    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: "biasly_scrape_pipeline",
      event: "scrape_run_completed",
      properties: {
        status: summary.status,
        sources_checked: summary.sourcesChecked,
        candidates_found: summary.candidatesFound,
        duplicates_skipped: summary.duplicatesSkipped,
        articles_inserted: summary.articlesInserted,
        articles_failed: summary.articlesFailed,
        total_duration_ms: summary.totalDurationMs,
      },
    });
    await posthog.flush();

    const statusCode = summary.status === "failed" ? 500 : 200;
    return NextResponse.json(summary, { status: statusCode });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[scrape] Pipeline failed:", message);
    const summary: ScrapeSummary = {
      status: "failed",
      message,
      sourcesChecked: 0,
      candidatesFound: 0,
      candidatesRejected: 0,
      duplicatesSkipped: 0,
      detailPagesScraped: 0,
      articlesInserted: 0,
      articlesRejected: 0,
      articlesFailed: 0,
      totalDurationMs: 0,
      rejectionReasons: { pipeline_failed: 1 },
      sourceSummaries: [],
    };
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: "biasly_scrape_pipeline",
      event: "scrape_run_completed",
      properties: {
        status: summary.status,
        sources_checked: summary.sourcesChecked,
        articles_inserted: summary.articlesInserted,
        articles_failed: summary.articlesFailed,
        total_duration_ms: summary.totalDurationMs,
      },
    });
    posthog.captureException(err, "biasly_scrape_pipeline");
    await posthog.flush();
    return NextResponse.json(summary, { status: 500 });
  }
}
