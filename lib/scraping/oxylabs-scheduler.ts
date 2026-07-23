import { z } from "zod";

const OXYLABS_SCHEDULER_BASE = "https://data.oxylabs.io";

function getCredentials(): { username: string; password: string } {
  const username = process.env.OXY_WSA_USERNAME;
  const password = process.env.OXY_WSA_PASSWORD;

  if (!username || !password) {
    throw new Error("Missing OXY_WSA_USERNAME or OXY_WSA_PASSWORD environment variables");
  }

  return { username, password };
}

function encodeBasicAuth(username: string, password: string): string {
  return Buffer.from(`${username}:${password}`).toString("base64");
}

function safeParseOxylabsJson(text: string): unknown {
  // Oxylabs schedule_id and job id values are 64-bit integers that exceed
  // JavaScript's Number.MAX_SAFE_INTEGER. We quote any bare integer with 16+
  // digits before parsing so they remain precise strings. The lookbehind/
  // lookahead avoid matches inside already-quoted strings, next to word/dot
  // characters, or next to path separators so URL segments are left alone.
  const sanitized = text.replace(/(?<![/\-\w".\d])(\d{16,})(?![/\-\w".\d])/g, '"$1"');
  return JSON.parse(sanitized);
}

async function oxylabsFetch(path: string, init?: RequestInit): Promise<Response> {
  const { username, password } = getCredentials();
  const url = `${OXYLABS_SCHEDULER_BASE}${path}`;

  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${encodeBasicAuth(username, password)}`,
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Oxylabs scheduler request failed: ${response.status} ${response.statusText} ${text}`);
  }

  return response;
}

export type ScheduleCreation = {
  oxylabsScheduleId: string;
  targetUrl: string;
};

const createScheduleResponseSchema = z.object({
  schedule_id: z.string(),
});

export async function createScheduleForSource(source: {
  id: string;
  name: string;
  listing_url: string;
}): Promise<ScheduleCreation> {
  const payload = {
    cron: "0 * * * *",
    items: [{ source: "universal", url: source.listing_url }],
    end_time: "2035-12-31T23:59:59Z",
  };

  const response = await oxylabsFetch("/v1/schedules", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  const parsed = safeParseOxylabsJson(text);
  const result = createScheduleResponseSchema.parse(parsed);

  return {
    oxylabsScheduleId: result.schedule_id,
    targetUrl: source.listing_url,
  };
}

const listSchedulesResponseSchema = z.object({
  schedules: z.array(z.string()),
});

export async function listOxylabsScheduleIds(): Promise<string[]> {
  const response = await oxylabsFetch("/v1/schedules");
  const text = await response.text();
  const parsed = safeParseOxylabsJson(text);
  const result = listSchedulesResponseSchema.parse(parsed);
  return result.schedules;
}

export async function deactivateOxylabsSchedule(oxylabsScheduleId: string): Promise<void> {
  await oxylabsFetch(`/v1/schedules/${oxylabsScheduleId}/state`, {
    method: "PUT",
    body: JSON.stringify({ active: false }),
  });
}

export type ScheduleRunInfo = {
  runId: string;
  jobs: Array<{ id: string; resultStatus: string; resultCreatedAt?: string }>;
};

const getRunsResponseSchema = z.object({
  runs: z.array(
    z.object({
      run_id: z.string(),
      jobs: z.array(
        z.object({
          id: z.string(),
          result_status: z.string(),
          result_created_at: z.string().optional(),
        })
      ),
    })
  ),
});

export async function getScheduleRuns(oxylabsScheduleId: string): Promise<ScheduleRunInfo[]> {
  const response = await oxylabsFetch(`/v1/schedules/${oxylabsScheduleId}/runs`);
  const text = await response.text();
  const parsed = safeParseOxylabsJson(text);
  const result = getRunsResponseSchema.parse(parsed);

  return result.runs.map((run) => ({
    runId: run.run_id,
    jobs: run.jobs.map((job) => ({
      id: job.id,
      resultStatus: job.result_status,
      resultCreatedAt: job.result_created_at,
    })),
  }));
}

const jobResultResponseSchema = z.object({
  results: z.array(
    z.object({
      content: z.string(),
      status_code: z.number().int(),
      url: z.string(),
    })
  ).min(1),
});

export async function fetchJobResult(jobId: string): Promise<{ html: string; statusCode: number; url: string }> {
  const response = await oxylabsFetch(`/v1/queries/${jobId}/results?type=raw`);
  const text = await response.text();
  const parsed = safeParseOxylabsJson(text);
  const result = jobResultResponseSchema.parse(parsed);
  const first = result.results[0];

  if (!first.content || first.content.trim().length === 0) {
    throw new Error(`Job ${jobId} result did not contain usable HTML content`);
  }

  return {
    html: first.content,
    statusCode: first.status_code,
    url: first.url,
  };
}
