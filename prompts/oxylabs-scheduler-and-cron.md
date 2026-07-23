# Implement Oxylabs Scheduler with Vercel Cron

## Goal

Add automatic hourly scraping and analysis to Biasly using the Oxylabs Scheduler API and a Vercel Cron Job.

This prompt covers the full automatic pipeline path described in `AGENTS.md` section 18:

1. **Sync route** — `POST /api/oxylabs/schedules` creates one Oxylabs schedule per active source and deactivates orphaned schedules.
2. **List route** — `GET /api/oxylabs/schedules` returns the stored schedule rows.
3. **Process route** — `POST /api/oxylabs/scheduled-results/process` fetches completed scheduled homepage results, extracts article links, scrapes detail pages, validates, and inserts valid articles.
4. **Vercel Cron config** — `vercel.json` calls `GET /api/cron/pipeline` at :15 past every hour.
5. **Cron pipeline route** — chains scheduled-result processing and AI analysis, protected by `CRON_SECRET`.

## Skills Read

- `.agents/skills/oxylabs-web-scraper/SKILL.md` — Oxylabs Scheduler endpoints, large-integer ID precision warning, Push-Pull result retrieval.
- `.agents/skills/supabase/SKILL.md` — service-role client, schema workflow, RLS/security notes.
- `AGENTS.md` sections 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 18, 19, 21, 22.

## Existing Code Inspected

- `lib/scraping/oxylabs.ts` — realtime `scrapeUrl` helper.
- `lib/scraping/parsers.ts` — homepage link extraction, article URL filtering, article detail parsing, cleanup.
- `lib/scraping/pipeline.ts` — manual scrape orchestrator and `ScrapeSummary` shape.
- `lib/supabase/queries/articles.ts` — `checkUrlsExist`, `insertArticles`, `getPendingArticles`.
- `lib/supabase/queries/sources.ts` — `getActiveSources`.
- `lib/supabase/queries/logs.ts` — `insertLog`.
- `lib/supabase/types.ts` — `OxylabsScheduleRow`, `OxylabsScheduleRunRow`, `ScrapeSummary`.
- `lib/supabase/schema.sql` — canonical schema already has `oxylabs_schedules` and `oxylabs_schedule_runs`.
- `app/api/scrape/route.ts` — admin-secret guarded manual scrape route.
- `app/api/analyze/route.ts` — admin-secret guarded analysis route.
- `.env.example` — missing `CRON_SECRET` documentation.

## Decisions / Assumptions

- **Source selection**: the scheduler covers all active sources from the `sources` table, matching the manual pipeline default. Per-source article insert limit defaults to `5` and is configurable via `perSourceLimit` on the process route.
- **Schedule payload**: one Oxylabs schedule per active source, cron `"0 * * * *"`, items `[{ source: "universal", url: <listing_url> }]`, `end_time` far in the future (`2035-12-31T23:59:59Z`). No parse/render to minimize cost.
- **Result retrieval**: scheduled homepage results are fetched from Oxylabs Push-Pull via `GET https://data.oxylabs.io/v1/queries/{job_id}/results?type=raw`.
- **Large integer precision**: Oxylabs `schedule_id` and job `id` values exceed `Number.MAX_SAFE_INTEGER`. All Oxylabs API responses containing large IDs are parsed from raw text with a safe pre-processor that quotes integers with 16+ digits before `JSON.parse`.
- **Run de-duplication**: processed Oxylabs runs are recorded in `oxylabs_schedule_runs` with `processed_at`. Only unprocessed runs with `result_status === 'done'` are fetched and processed.
- **Pipeline reuse**: the same validation, cleanup, dedupe, URL existence chunking (≤15 URLs per `.in()`), and console/DB logging rules from manual scraping are reused for scheduler processing.
- **Cron chaining**: `/api/cron/pipeline` runs scheduled-result processing first, then AI analysis. If scraping fails, analysis still runs for any pre-existing pending articles.
- **Local testing**: the cron route skips the `CRON_SECRET` check when `CRON_SECRET` is unset so it can be tested with a normal GET request in development.

## Files Likely to Change

1. `.env.example` — add `CRON_SECRET` documentation line (empty value; Vercel injects it in production).
2. `vercel.json` — new Vercel Cron config registering `GET /api/cron/pipeline` at `15 * * * *`.
3. `lib/supabase/queries/oxylabs-schedules.ts` — schedule/run CRUD and source+schedule join query.
4. `lib/scraping/oxylabs-scheduler.ts` — Oxylabs Scheduler API client (create/list/deactivate schedules, get runs, fetch job results) with safe big-int parsing.
5. `lib/scraping/pipeline.ts` — refactor `processSource` to accept homepage HTML(s), add `runScheduledScrape`.
6. `lib/ai/pipeline.ts` — new shared analysis orchestrator extracted from `app/api/analyze/route.ts`.
7. `app/api/analyze/route.ts` — delegate to `lib/ai/pipeline.ts`.
8. `app/api/oxylabs/schedules/route.ts` — `POST` (sync/create + orphan deactivation) and `GET` (list stored schedules).
9. `app/api/oxylabs/scheduled-results/process/route.ts` — `POST` runs `runScheduledScrape`.
10. `app/api/cron/pipeline/route.ts` — `GET` chains scrape and analysis, protected by `CRON_SECRET`.

## Implementation Requirements

### 1. Environment variable documentation

- Add `CRON_SECRET=` to `.env.example` with a comment that Vercel injects it and it must not be committed to `.env.local`.

### 2. Supabase schedule queries (`lib/supabase/queries/oxylabs-schedules.ts`)

- `getActiveSourcesWithSchedules(): Promise<Array<SourceRow & { schedule: OxylabsScheduleRow | null }>>` — left join active sources to `oxylabs_schedules`.
- `getStoredOxylabsScheduleIds(): Promise<string[]>` — returns all `oxylabs_schedule_id` values currently in `oxylabs_schedules`.
- `upsertOxylabsSchedule(insert: OxylabsScheduleInsert): Promise<OxylabsScheduleRow>` — insert or update on `source_id` conflict.
- `insertScheduleRun(insert: OxylabsScheduleRunInsert): Promise<OxylabsScheduleRunRow>`.
- `getProcessedRunIds(scheduleDbId: string, runIds: string[]): Promise<Set<string>>` — query `oxylabs_schedule_runs` for rows where `schedule_id = scheduleDbId` and `oxylabs_run_id` is in the provided list and `processed_at` is not null. Returns the set of already-processed run IDs.
- `markScheduleRunProcessed(scheduleDbId: string, runId: string): Promise<void>` — upsert a row into `oxylabs_schedule_runs` with `processed_at = now()`. Use `source_id` (the DB schedule UUID) foreign key, `oxylabs_run_id` (Oxylabs run ID as string), `result_status = 'done'`, and `processed_at = now()`.

### 3. Oxylabs Scheduler API client (`lib/scraping/oxylabs-scheduler.ts`)

All functions use Basic Auth with `OXY_WSA_USERNAME` / `OXY_WSA_PASSWORD` against `https://data.oxylabs.io`.

- `safeParseOxylabsJson(text: string): unknown` — before `JSON.parse`, replace bare positive integers with 16+ digits with quoted strings using a regex that avoids matches inside quoted strings. This preserves precision for `schedule_id`, job `id`, and schedule list values.
- `createScheduleForSource(source: SourceRow): Promise<{ oxylabsScheduleId: string; targetUrl: string }>` — `POST /v1/schedules` with `{ cron: "0 * * * *", items: [{ source: "universal", url: source.listing_url }], end_time: "2035-12-31T23:59:59Z" }`. Extract the `schedule_id` from the raw response text as a string and return it.
- `listOxylabsScheduleIds(): Promise<string[]>` — `GET /v1/schedules`, parse the `schedules` array as strings.
- `deactivateOxylabsSchedule(oxylabsScheduleId: string): Promise<void>` — `PUT /v1/schedules/{id}/state` with `{ active: false }`. Log but do not throw on failure.
- `getScheduleRuns(oxylabsScheduleId: string): Promise<Array<{ runId: string; jobs: Array<{ id: string; resultStatus: string; resultCreatedAt?: string }> }>>` — `GET /v1/schedules/{id}/runs`. Return run ID and each job ID/status. Only job `id` and `result_status` are needed.
- `fetchJobResult(jobId: string): Promise<{ html: string; statusCode: number; url: string }>` — `GET /v1/queries/{jobId}/results?type=raw`. Parse the `results[0]` content as HTML, status code, and URL. Throw if no usable HTML.

### 4. Pipeline refactor (`lib/scraping/pipeline.ts`)

- Refactor `processSource` so it accepts an array of homepage HTML objects instead of always fetching the homepage live:
  ```ts
  type HomepageInput = { html: string; statusCode?: number; source?: "live" | "scheduled" };
  ```
  Use the first provided HTML for link extraction. If multiple scheduled HTMLs exist, combine candidate links, dedupe, and run the same detail pipeline against the combined candidate set while respecting the per-source limit.
- Keep `runManualScrape` behavior unchanged (fetches each homepage live and calls the shared processor).
- Add `runScheduledScrape(options?: { perSourceLimit?: number }): Promise<ScrapeSummary>`:
  1. Call `syncOxylabsSchedules()` (described below) so schedules are up to date and orphans deactivated.
  2. Load active sources with their stored schedules via `getActiveSourcesWithSchedules()`.
  3. For each source that has a stored schedule:
     - Fetch runs via `getScheduleRuns`.
     - Filter runs to unprocessed done jobs (use `getProcessedRunIds`).
     - Fetch result HTML for each done job via `fetchJobResult`.
     - Call the shared processor with the collected homepage HTMLs.
     - Mark all runs whose results were loaded as processed via `markScheduleRunProcessed`.
  4. Return the same `ScrapeSummary` shape, with logging to console and the `logs` table.
  5. If a source has no schedule or no completed runs, log and continue.

- Implement `syncOxylabsSchedules()` inside `lib/scraping/pipeline.ts` or `lib/scraping/oxylabs-scheduler.ts`:
  1. Load active sources and existing stored schedules.
  2. For each active source:
     - If a stored schedule exists with matching `target_url` and `status = 'active'`, keep it.
     - If a stored schedule exists but `target_url` differs or status is not `'active'`, call `deactivateOxylabsSchedule` on the old ID, then create a new schedule and upsert the DB row.
     - If no stored schedule exists, create a new schedule and upsert the DB row.
  3. After all upserts, call `listOxylabsScheduleIds` and `deactivateOxylabsSchedule` for every Oxylabs schedule ID not present in the DB.
  4. Return a concise sync summary `{ created: number, unchanged: number, deactivated: number }`.

### 5. Shared analysis pipeline (`lib/ai/pipeline.ts`)

- Move the core analysis loop from `app/api/analyze/route.ts` into `export async function runAnalysisPipeline(options?: { limit?: number; articleIds?: string[] }): Promise<AnalyzeSummary>`.
- Preserve batching, pending detection via `getPendingArticles`, `analyzeArticle`, `insertAnalysis` + `markArticleAnalyzed`, logging, and the final summary object.
- Update `app/api/analyze/route.ts` to call `runAnalysisPipeline` and return its result.

### 6. API routes

#### `app/api/oxylabs/schedules/route.ts`

- `GET`: require `x-biasly-admin-secret`, return the stored `oxylabs_schedules` rows joined to source names.
- `POST`: require `x-biasly-admin-secret`, call `syncOxylabsSchedules()`, return the sync summary and stored rows.
- Use `405` for wrong methods.

#### `app/api/oxylabs/scheduled-results/process/route.ts`

- `POST`: require `x-biasly-admin-secret`, call `runScheduledScrape()`, return `ScrapeSummary`.
- Support optional JSON body `{ perSourceLimit?: number }` (1–20).
- Use `405` for wrong methods.

#### `app/api/cron/pipeline/route.ts`

- `GET` only.
- Validate `CRON_SECRET`:
  - If `process.env.CRON_SECRET` is set, require the `authorization` header with `Bearer <CRON_SECRET>`.
  - If `CRON_SECRET` is unset (local dev), allow the request and log a warning.
  - Reject invalid/missing secrets with `401`.
- Execute in sequence:
  1. `runScheduledScrape()` — catch errors so the cron still attempts analysis.
  2. `runAnalysisPipeline()` — process all pending articles.
- Return a combined JSON object `{ scrape: ScrapeSummary | { status: "failed", error: string }, analysis: AnalyzeSummary }`.
- Log each step to console and the `logs` table.

### 7. Vercel Cron config (`vercel.json`)

```json
{
  "crons": [
    {
      "path": "/api/cron/pipeline",
      "schedule": "15 * * * *"
    }
  ]
}
```

### 8. Security

- `OXY_WSA_USERNAME`, `OXY_WSA_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY`, `BIASLY_ADMIN_SECRET`, and `CRON_SECRET` are server-only.
- Admin routes require the `x-biasly-admin-secret` header.
- The cron route uses `CRON_SECRET` and is not reachable by normal users when the secret is configured.
- Never return raw Oxylabs responses, job result HTML, or credentials in API responses.

## Acceptance Criteria

- [ ] `CRON_SECRET` is documented in `.env.example`.
- [ ] `vercel.json` registers `/api/cron/pipeline` at `15 * * * *`.
- [ ] `lib/scraping/oxylabs-scheduler.ts` safely handles large Oxylabs IDs as strings.
- [ ] `POST /api/oxylabs/schedules` creates one active schedule per active source and deactivates orphaned schedules.
- [ ] `GET /api/oxylabs/schedules` lists stored schedules.
- [ ] `POST /api/oxylabs/scheduled-results/process` fetches completed scheduled homepage results and inserts valid articles.
- [ ] `GET /api/cron/pipeline` chains scheduled processing and AI analysis and is protected by `CRON_SECRET`.
- [ ] The scheduler pipeline reuses the same dedupe, validation, cleanup, and logging as manual scraping.
- [ ] `npm run typecheck`, `npm run lint`, and `npm run build` pass.
- [ ] Manual test steps are provided with exact curl commands.

## Checks to Run

- `npm run typecheck`
- `npm run lint`
- `npm run build`

## Manual Test Steps

1. Ensure `.env.local` has `OXY_WSA_USERNAME`, `OXY_WSA_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY`, `BIASLY_ADMIN_SECRET`, and optionally `ANALYSIS_BATCH_SIZE`. Do **not** add `CRON_SECRET`.
2. Run `npm run dev`.
3. Sync schedules:
   ```bash
   curl -X POST http://localhost:3000/api/oxylabs/schedules \
     -H "Content-Type: application/json" \
     -H "x-biasly-admin-secret: <BIASLY_ADMIN_SECRET>"
   ```
4. List schedules:
   ```bash
   curl http://localhost:3000/api/oxylabs/schedules \
     -H "x-biasly-admin-secret: <BIASLY_ADMIN_SECRET>"
   ```
5. After Oxylabs has completed a scheduled run, process scheduled results:
   ```bash
   curl -X POST http://localhost:3000/api/oxylabs/scheduled-results/process \
     -H "Content-Type: application/json" \
     -H "x-biasly-admin-secret: <BIASLY_ADMIN_SECRET>" \
     -d '{"perSourceLimit": 2}'
   ```
6. Test the cron pipeline locally (no `CRON_SECRET`):
   ```bash
   curl http://localhost:3000/api/cron/pipeline
   ```
7. Verify new articles appear in Supabase with `analyzed_at = null`, then with analyses after the analysis step.
8. Test admin-secret guards by omitting the header on `POST /api/oxylabs/schedules` and `POST /api/oxylabs/scheduled-results/process`; expect `401`.
9. In production, Vercel injects `CRON_SECRET`; test with:
   ```bash
   curl https://<your-domain>/api/cron/pipeline \
     -H "Authorization: Bearer <CRON_SECRET>"
   ```
