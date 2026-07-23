import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runAnalysisPipeline, type AnalyzeSummary } from "@/lib/ai/pipeline";
import { getPostHogClient } from "@/lib/posthog-server";

const requestSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  articleIds: z.array(z.string().uuid()).optional(),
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
    const summary: AnalyzeSummary = await runAnalysisPipeline({
      limit: parsed.data.limit,
      articleIds: parsed.data.articleIds,
    });

    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: "biasly_analysis_pipeline",
      event: "analysis_run_completed",
      properties: summary,
    });
    await posthog.flush();

    return NextResponse.json(summary, { status: summary.status === "failed" ? 500 : 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const summary: AnalyzeSummary = {
      status: "failed",
      analyzed: 0,
      failed: 0,
      skipped: 0,
      totalPending: 0,
      totalDurationMs: 0,
      message,
    };
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: "biasly_analysis_pipeline",
      event: "analysis_run_completed",
      properties: summary,
    });
    posthog.captureException(err, "biasly_analysis_pipeline");
    await posthog.flush();
    return NextResponse.json(summary, { status: 500 });
  }
}
