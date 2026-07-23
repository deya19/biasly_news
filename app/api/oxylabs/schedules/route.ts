import { NextRequest, NextResponse } from "next/server";
import { syncOxylabsSchedules } from "@/lib/scraping/pipeline";
import { getActiveSourcesWithSchedules } from "@/lib/supabase/queries/oxylabs-schedules";
import { getPostHogClient } from "@/lib/posthog-server";

function validateAdminSecret(request: NextRequest): boolean {
  const adminSecret = process.env.BIASLY_ADMIN_SECRET;
  if (!adminSecret) {
    return false;
  }
  const header = request.headers.get("x-biasly-admin-secret");
  return header === adminSecret;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (request.method !== "GET") {
    return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
  }

  if (!validateAdminSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const schedules = await getActiveSourcesWithSchedules();
    return NextResponse.json({ schedules });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: "Failed to load schedules", message }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (request.method !== "POST") {
    return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
  }

  if (!validateAdminSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await syncOxylabsSchedules();
    const schedules = await getActiveSourcesWithSchedules();

    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: "biasly_scheduler",
      event: "schedules_sync_completed",
      properties: summary,
    });
    await posthog.flush();

    return NextResponse.json({ summary, schedules });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const posthog = getPostHogClient();
    posthog.captureException(err, "biasly_scheduler");
    await posthog.flush();
    return NextResponse.json({ error: "Schedule sync failed", message }, { status: 500 });
  }
}
