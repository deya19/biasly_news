# Supabase Database and Data Access Implementation Prompt

## Goal
Set up the Supabase-backed persistence layer for **biasly**: define the canonical SQL schema, install the Supabase client libraries, create typed server/browser clients, and implement the core data-access functions used by the UI and the future scraping/analysis pipeline.

## Skills Read
- `.agents/skills/supabase`
- `AGENTS.md` sections 5–7, 9–13, 19–21

## Existing Code Inspected
- `package.json` — Next.js 16.2.10, React 19.2.4, Tailwind CSS v4, Clerk installed, no Supabase packages yet.
- `app/page.tsx` — static article cards with mock data; needs to read real articles from Supabase.
- `app/news/[slug]/page.tsx` — static detail page; needs to look up an article + analysis by slug.
- `app/layout.tsx` — root layout with Clerk provider only.
- `.env.local` exists and is gitignored (cannot be read by tools); user has it open in the IDE.
- No `.env.example`, `supabase/schema.sql`, or `lib/supabase/*` files exist yet.

## Decisions / Assumptions
- Use `@supabase/ssr` for both browser and server clients (standard Next.js App Router pattern).
- Schema follows `AGENTS.md` section 7 exactly for the initial tables. The `embedding vector(1536)` column is intentionally omitted because pgvector is added later (section 20).
- Articles need a `slug` column so the existing `/news/[slug]` route can route by human-readable URL; generate it deterministically from the title plus a short hash.
- RLS is enabled on every table. Public read access is granted to `anon`/`authenticated` for `sources`, `articles`, and `article_analyses`. Pipeline/log tables are not exposed to public roles.
- Service-role client is used for all writes and pipeline reads; it bypasses RLS and stays server-only by only being imported in API routes and React Server Components.
- Data-access functions live under `lib/supabase/queries/` and return typed objects aligned with the UI's current shape.
- The user will run `supabase/schema.sql` in the Supabase Dashboard SQL Editor; this task does not execute SQL directly.

## Files Likely to Change
1. `package.json` — add `@supabase/ssr` and `supabase` dependencies.
2. `.env.example` — new file with all required env vars.
3. `supabase/schema.sql` — new canonical schema for `sources`, `articles`, `article_analyses`, `logs`, `oxylabs_schedules`, `oxylabs_schedule_runs`.
4. `lib/supabase/types.ts` — TypeScript database types inferred from the schema.
5. `lib/supabase/client.ts` — browser client using `createBrowserClient`.
6. `lib/supabase/server.ts` — server/service-role client helper.
7. `lib/supabase/queries/articles.ts` — article read/write helpers.
8. `lib/supabase/queries/sources.ts` — source read helpers.
9. `lib/supabase/queries/logs.ts` — pipeline logging helpers.
10. `lib/utils/slug.ts` — deterministic slug generator (new utility).

## Implementation Requirements

### 1. Install packages
```bash
npm install @supabase/ssr supabase
```

### 2. Environment variables
Create `.env.example`:
```
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/
NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/

NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

OXY_WSA_USERNAME=
OXY_WSA_PASSWORD=
OPENAI_API_KEY=
BIASLY_ADMIN_SECRET=
ANALYSIS_BATCH_SIZE=5
```
User must add real `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to `.env.local`.

### 3. Schema (`supabase/schema.sql`)
Create all core tables with:
- `sources` — `id` (uuid PK), `name` (text), `listing_url` (text unique), `parser_strategy` (text nullable), `active` (boolean default true), `logo_url` (text nullable), `created_at`, `updated_at`.
- `articles` — `id` (uuid PK), `source_id` (uuid FK → sources), `original_url` (text unique), `canonical_url` (text nullable), `slug` (text unique), `title` (text), `image_url` (text), `published_date` (timestamptz), `raw_text` (text), `scraped_at` (timestamptz default now()), `analyzed_at` (timestamptz nullable), `created_at`, `updated_at`.
- `article_analyses` — `id` (uuid PK), `article_id` (uuid FK → articles unique), `summary` (text), `sentiment_score` (real), `sentiment_label` (text), `bias_score` (real), `bias_label` (text), `left_percentage` (int), `center_percentage` (int), `right_percentage` (int), `confidence` (real), `framing_notes` (text nullable), `loaded_terms` (text nullable), `disclaimer` (text nullable), `model` (text), `created_at`, `updated_at`.
- `logs` — `id` (uuid PK), `level` (text), `source` (text), `message` (text), `metadata` (jsonb nullable), `created_at`.
- `oxylabs_schedules` — `id` (uuid PK), `source_id` (uuid FK → sources unique), `oxylabs_schedule_id` (text unique), `target_url` (text), `status` (text), `created_at`, `updated_at`.
- `oxylabs_schedule_runs` — `id` (uuid PK), `schedule_id` (uuid FK → oxylabs_schedules), `oxylabs_run_id` (text), `result_status` (text), `result_url` (text nullable), `processed_at` (timestamptz nullable), `created_at`.

Add indexes for performance:
- `articles_source_id_idx`
- `articles_published_date_idx`
- `articles_slug_idx`
- `article_analyses_article_id_idx`
- `logs_created_at_idx`
- `oxylabs_schedule_runs_schedule_id_idx`
- `oxylabs_schedule_runs_created_at_idx`

Enable RLS on every table and add policies:
- `sources`, `articles`, `article_analyses`: `SELECT` for `anon` and `authenticated`.
- All tables: no public `INSERT`/`UPDATE`/`DELETE` policies (service role bypasses RLS).

Grant Data API access:
```sql
grant usage on schema public to anon, authenticated;
grant select on public.sources, public.articles, public.article_analyses to anon, authenticated;
```

### 4. Type definitions (`lib/supabase/types.ts`)
Define TypeScript types for all tables, including insert/select/update shapes. Include helper types:
- `ArticleWithAnalysis` (article joined with analysis and source)
- `HomeArticleCard` (subset used by the home page)
- `LogInsert`
- `SourceRow`

### 5. Supabase clients
- `lib/supabase/client.ts`: export `createClient()` returning `createBrowserClient` using `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Safe for client components.
- `lib/supabase/server.ts`: export `createServiceRoleClient()` returning a Supabase client created from `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. This helper is intended only for server-side code (API routes, RSCs, server actions).

### 6. Data-access functions

#### `lib/supabase/queries/sources.ts`
- `getActiveSources()` — returns active sources ordered by name.

#### `lib/supabase/queries/articles.ts`
- `getArticlesForHome(limit?)` — returns analyzed articles joined with sources and analyses, ordered by `published_date` desc, with fields: id, slug, title, imageUrl, publishedDate, sourceName, sourceLocation (use `sources.name` as category for now), sentimentLabel, biasLabel, left, center, right, confidence. Limit defaults to 20.
- `getArticleBySlug(slug)` — returns full article + source + analysis row or `null`.
- `getArticleById(id)` — returns article row or `null`.
- `getPendingArticles(limit?)` — returns articles without an `article_analyses` row (LEFT JOIN), ordered by `published_date` desc. Limit defaults to 5.
- `checkUrlsExist(urls)` — chunk URLs into groups of ≤15 and query `original_url`/`canonical_url`; returns a `Set<string>` of normalized URLs that already exist. Never pass more than 15 values to a single `.in()` filter.
- `insertArticles(articles)` — bulk insert valid articles, computing slugs via `lib/utils/slug.ts`, skipping duplicates on `original_url`. Returns inserted rows.
- `markArticleAnalyzed(id)` — set `analyzed_at = now()`.

#### `lib/supabase/queries/logs.ts`
- `insertLog(level, source, message, metadata?)` — insert a pipeline log row.
- `getRecentLogs(limit?)` — return recent logs ordered by `created_at` desc.

#### `lib/supabase/queries/analyses.ts` (new file)
- `insertAnalysis(analysis)` — insert a validated analysis row and call `markArticleAnalyzed`.

### 7. Slug utility (`lib/utils/slug.ts`)
Export `generateSlug(title: string): string` that:
- Lowercases the title.
- Removes non-alphanumeric characters except spaces.
- Splits into words and joins with `-`.
- Truncates to ~50 chars.
- Appends a short 6-char hash derived from `title + Date.now()` to avoid collisions.

## Security Requirements
- Never expose `SUPABASE_SERVICE_ROLE_KEY` to browser code or `NEXT_PUBLIC_` env vars.
- Enable RLS on every table.
- Only `sources`, `articles`, and `article_analyses` are publicly readable; pipeline tables are not.
- Service role key is only used in server-only modules/API routes.
- Do not commit `.env.local`.

## Acceptance Criteria
- [ ] `npm install @supabase/ssr supabase` completes and `package-lock.json` is updated.
- [ ] `supabase/schema.sql` exists and defines all six core tables with RLS and indexes.
- [ ] `.env.example` includes all required Supabase and app secrets.
- [ ] `lib/supabase/client.ts` and `lib/supabase/server.ts` compile.
- [ ] `lib/supabase/types.ts` covers all tables and join helper types.
- [ ] `lib/supabase/queries/articles.ts`, `sources.ts`, `logs.ts`, and `analyses.ts` expose the required functions.
- [ ] `lib/utils/slug.ts` generates stable, unique slugs.
- [ ] No secrets are hardcoded or exposed to public env vars.
- [ ] TypeScript `tsc --noEmit` and `eslint` pass.

## Checks to Run
- `npm install`
- `npm run typecheck` (add `"typecheck": "tsc --noEmit"` to `package.json` if missing)
- `npm run lint`
- `npm run build`

## Manual Test Steps
1. Add real Supabase credentials to `.env.local`.
2. Run `supabase/schema.sql` in Supabase Dashboard → SQL Editor to create tables, indexes, RLS policies, and grants.
3. Insert a test source and a test article with analysis using the Supabase Table Editor or SQL.
4. Run `npm run dev`.
5. Open `http://localhost:3000` and confirm the home page can read articles (UI wiring happens in a follow-up task, but the data-access functions should return rows without runtime errors).
6. Call `getArticleBySlug('your-test-slug')` from a temporary server component or API route and verify the joined article + source + analysis data.
7. Run `npm run typecheck` and `npm run lint`; both should pass.
