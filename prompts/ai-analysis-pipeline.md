# Implement the AI Article Analysis Pipeline

## Goal
Build the production-style AI analysis pipeline for Biasly. After articles are scraped and stored with `analyzed_at = null`, this pipeline sends each article's `title` and `raw_text` to an OpenAI model via the Vercel AI SDK, validates the structured response, and saves the analysis to `article_analyses`. It is triggered by `POST /api/analyze` and protected by `x-biasly-admin-secret`.

This prompt covers **section 19 of `AGENTS.md`**. Section 20 (pgvector embeddings and Related Articles) is intentionally a follow-up task.

## Skills Read
- `.agents/skills/ai-sdk` — version-matched docs in `node_modules/ai/docs/`, `generateObject` / structured output, provider setup
- `.agents/skills/supabase` — service-role client, RLS, security, query patterns, LEFT JOIN pending-detection
- `AGENTS.md` sections 5, 7, 19, 21, 22

## Existing Code Inspected
- `lib/supabase/queries/articles.ts` — `getPendingArticles` (already uses LEFT JOIN `.is("article_analyses", null)`), `markArticleAnalyzed`
- `lib/supabase/queries/logs.ts` — `insertLog`
- `lib/supabase/types.ts` — `ArticleRow`, `AnalysisRow`, `AnalysisInsert`, `ArticleWithAnalysis`
- `lib/supabase/server.ts` — `createServiceRoleClient`
- `app/api/scrape/route.ts` — admin secret guard and route handler pattern
- `supabase/schema.sql` — `article_analyses` table and `articles.analyzed_at`
- `package.json` — `ai` and `@ai-sdk/openai` are not installed yet; `zod` is present
- `.env.example` — `OPENAI_API_KEY` and `ANALYSIS_BATCH_SIZE` placeholders exist

## Decisions / Assumptions
- **Pending detection**: reuse `getPendingArticles`, which already LEFT JOINs `article_analyses` and filters to rows where the joined relation is `null`. This matches the required behavior of detecting pending articles by the absence of an `article_analyses` row, not by `analyzed_at` alone.
- **AI model**: OpenAI `gpt-4o-mini` via `@ai-sdk/openai`, referenced as `openai("gpt-4o-mini")`. The exact model string will be verified against the version-matched docs before implementation.
- **Structured output**: use `generateObject` from the Vercel AI SDK with a Zod schema. If the installed version uses a different API, the implementation will follow the bundled docs.
- **Batching**: process pending articles in batches of `ANALYSIS_BATCH_SIZE` (default 5) to avoid timeouts. A single `POST /api/analyze` call processes all pending articles by looping through batches.
- **Request shape**: accept optional `limit` (max articles) and optional `articleIds` (UUID array) to override defaults. No hardcoded limits like 10.
- **Validation**: validate AI output with Zod before saving. Invalid output is retried once; if it still fails, mark the article as failed without saving bad data.
- **Bias derivation**: compute `bias_score = (right_percentage - left_percentage) / 100` on the server before insertion.
- **Bias labels**: one of `left`, `center`, `right`, `mixed`, `unclear`, matching the AI's estimated framing.
- **Error handling**: one failed article must not stop the pipeline. Log per-article failures and continue.

## Files Likely to Change
- `package.json` — add `ai` and `@ai-sdk/openai`
- `lib/ai/openai.ts` — create provider client wrapper
- `lib/ai/analysis.ts` — prompt builder + `generateObject` call + result validation
- `lib/supabase/queries/articles.ts` — extend `getPendingArticles` to accept `articleIds`; add `insertAnalysis` helper
- `app/api/analyze/route.ts` — protected `POST /api/analyze` route

## Implementation Requirements

### 1. Install dependencies
Add `ai` and `@ai-sdk/openai` (pin versions, commit lockfile).

### 2. Create `lib/ai/openai.ts`
- Read the installed `ai` docs at `node_modules/ai/docs/` and `@ai-sdk/openai/docs/` to confirm the exact import and model API.
- Export a typed function `createOpenAIProvider()` that returns the OpenAI provider using `OPENAI_API_KEY`.
- Throw a clear error if `OPENAI_API_KEY` is missing.

### 3. Create `lib/ai/analysis.ts`
- Define a Zod schema for AI output:
  ```ts
  {
    summary: string;
    sentimentScore: number; // -1 to 1
    sentimentLabel: "positive" | "neutral" | "negative";
    leftPercentage: number; // 0-100
    centerPercentage: number; // 0-100
    rightPercentage: number; // 0-100
    biasLabel: "left" | "center" | "right" | "mixed" | "unclear";
    confidence: number; // 0 to 1
    framingNotes: string;
    loadedTerms: string; // comma-separated string
    disclaimer: string;
  }
  ```
- Use `generateObject` (or current SDK equivalent) with system + user prompt.
- System prompt must instruct the model to:
  - produce a neutral summary
  - estimate sentiment score and label
  - estimate political framing as left/center/right percentages that sum to 100
  - choose a bias label matching the strongest percentage unless evidence is weak
  - provide framing notes and loaded terms based on article text only, not source name
  - include a disclaimer that the framing is AI-estimated
- User prompt includes article `title` and `raw_text`.
- Validate AI output with Zod; if invalid, retry once.
- Convert to `AnalysisInsert` shape with `bias_score` derived as `(right - left) / 100`.
- Return `AnalysisInsert` or a failure reason.

### 4. Extend `lib/supabase/queries/articles.ts`
- Update `getPendingArticles(limit = 5, articleIds?: string[])` to optionally filter by IDs.
- Add `insertAnalysis(analysis: AnalysisInsert): Promise<AnalysisRow>`.
- Keep using service role client.

### 5. Create `app/api/analyze/route.ts`
- Copy the admin secret guard pattern from `app/api/scrape/route.ts`.
- Request body schema with optional `limit` and `articleIds`.
- For each batch:
  1. Load pending articles via `getPendingArticles`.
  2. For each article, call the AI analyzer.
  3. On success, insert analysis and mark `analyzed_at`.
  4. On failure, log failure and continue.
  5. Log per-batch summary.
- Return a JSON summary: `status`, `analyzed`, `failed`, `skipped`, `totalPending`, `totalDurationMs`.

### 6. Logging
- Use `insertLog` for each analyzed, failed, and skipped article.
- Log neat console messages for batch progress.

## Security Requirements
- `OPENAI_API_KEY` is server-side only (no `NEXT_PUBLIC_` prefix).
- `POST /api/analyze` requires `x-biasly-admin-secret` matching `BIASLY_ADMIN_SECRET`.
- Use service role Supabase client for all database writes.
- Validate request body with Zod.

## Acceptance Criteria
- [ ] `npm run typecheck` passes.
- [ ] `npm run lint` passes.
- [ ] `npm run build` passes.
- [ ] `POST /api/analyze` without the admin secret returns `401`.
- [ ] With the secret and pending articles, the route analyzes all pending articles in batches and returns a summary.
- [ ] Valid analyses are inserted into `article_analyses` and `articles.analyzed_at` is set.
- [ ] Invalid AI output is retried once; persistent failures are logged but do not crash the pipeline.
- [ ] Home page can display newly analyzed articles after the pipeline runs.

## Checks to Run
```bash
npm run typecheck
npm run lint
npm run build
```

## Manual Test Steps
1. Ensure `.env.local` has `OPENAI_API_KEY`, `BIASLY_ADMIN_SECRET`, and Supabase keys.
2. Run `npm install` after `package.json` changes.
3. Start dev server: `npm run dev`
4. Trigger analysis:
   ```bash
   curl -X POST http://localhost:3000/api/analyze \
     -H "Content-Type: application/json" \
     -H "x-biasly-admin-secret: <BIASLY_ADMIN_SECRET>" \
     -d '{}'
   ```
5. With 4 scraped articles, expect `analyzed: 4` and `failed: 0`.
6. Verify rows in `article_analyses` and `analyzed_at` set on `articles`.
7. Open the home page and confirm cards show sentiment and framing labels.
8. Test limiting:
   ```bash
   curl -X POST http://localhost:3000/api/analyze \
     -H "Content-Type: application/json" \
     -H "x-biasly-admin-secret: <BIASLY_ADMIN_SECRET>" \
     -d '{"limit": 1}'
   ```
9. Test the unauthorized guard:
   ```bash
   curl -X POST http://localhost:3000/api/analyze -H "Content-Type: application/json" -d '{}'
   ```
   Should return `401`.
