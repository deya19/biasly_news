# Implement the Oxylabs Manual Scraping Pipeline

## Goal
Build the production-style manual scraping pipeline for Biasly. The pipeline fetches active source homepages through Oxylabs, extracts article links, scrapes detail pages, validates content, and inserts valid articles into Supabase. It is triggered by `POST /api/scrape` and protected by `x-biasly-admin-secret`.

This prompt covers the **manual scraping path** (section 9 and 16 of `AGENTS.md`). The **Oxylabs Scheduler** automatic path (section 18) is intentionally a follow-up task so this implementation stays focused and testable.

## Skills Read
- `.agents/skills/oxylabs-web-scraper` — authentication, `/v1/queries` realtime API, response shape, error handling
- `.agents/skills/supabase` — service-role client, RLS, security, query patterns
- `AGENTS.md` sections 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 21, 22

## Existing Code Inspected
- `lib/supabase/queries/articles.ts` — `getActiveSources`, `checkUrlsExist`, `insertArticles`, `getArticleBySlug`, `getPendingArticles`
- `lib/supabase/queries/sources.ts` — `getActiveSources`
- `lib/supabase/queries/logs.ts` — `insertLog`
- `lib/supabase/types.ts` — `SourceRow`, `ArticleInsert`, `ArticleRow`, `LogInsert`
- `lib/supabase/server.ts` — `createServiceRoleClient`
- `supabase/schema.sql` — canonical schema for sources, articles, logs
- `package.json` — no `cheerio` or `zod` yet

## Decisions / Assumptions
- **Default source selection**: all active sources, up to 5 valid articles per source. The API accepts optional `sourceIds` and `perSourceLimit` to override this.
- **Oxylabs source**: use `universal` with `parse: true` for homepage and detail pages. This avoids hardcoding source-specific parsers while still getting structured content.
- **Parsing**: use `cheerio` for homepage link extraction. The structured Oxylabs response is preferred when available, but a fallback parser on raw HTML is included.
- **URL normalization**: strip hash, query, and trailing slash; lowercase. Reuse the existing `normalizeUrl` helper from `lib/supabase/queries/articles.ts` or move it to a shared util.
- **Date parsing**: attempt common OpenGraph / article metadata selectors (`article:published_time`, `datePublished`, JSON-LD). If no date is found, the article is rejected (article content gate).
- **Image extraction**: prefer OpenGraph `og:image` or structured image from Oxylabs; fallback to the first large article image. Missing image rejects the article.
- **Body extraction**: remove scripts, styles, nav, ads, related-content, most-viewed, newsletter, social-share, and footer blocks before saving `raw_text`.
- **Candidate URL filtering**: reject category, topic, tag, author, search, live, video, podcast, product, corporate, and newsletter pages. Prefer URLs with article slugs, IDs, or date-based paths. Be strict; better to skip a borderline URL than insert a bad article.
- **Run logging**: console logs plus `insertLog` rows for each major step and a final summary object.
- **No browser scraping**: all Oxylabs calls happen from server-side API routes. Credentials never reach the browser.
- **No AI analysis in this prompt**: articles are inserted with `analyzed_at = null`. A separate `/api/analyze` route is a future task.

## Files Likely to Change
1. `package.json` — add `cheerio` and `zod` (zod is used for API response validation and will be needed by AI analysis later).
2. `.env.example` — add `OXY_WSA_USERNAME` and `OXY_WSA_PASSWORD` if not already present (should already be there from Supabase work, but verify).
3. `lib/scraping/oxylabs.ts` — Oxylabs client for `POST /v1/queries` with Basic Auth, typed response, and error handling.
4. `lib/scraping/parsers.ts` — homepage link extraction, article detail parsing (title, date, image, body), URL filtering, and body cleanup helpers.
5. `lib/scraping/pipeline.ts` — the scrape-to-insert pipeline orchestrator, shared by manual and (future) scheduler paths.
6. `app/api/scrape/route.ts` — `POST /api/scrape` route handler, admin secret guard, calls pipeline, returns summary.
7. `lib/supabase/queries/articles.ts` — optionally expose a small helper for candidate URL existence checks (already exists as `checkUrlsExist`).

## Implementation Requirements

### 1. Dependencies
- Install `cheerio` and `zod` with exact versions. Update `package-lock.json`.

### 2. Oxylabs client (`lib/scraping/oxylabs.ts`)
- Export `scrapeUrl(url: string, options?: { render?: boolean }): Promise<ScrapeResult>`.
- Use `OXY_WSA_USERNAME` and `OXY_WSA_PASSWORD` from environment variables for Basic Auth on `https://realtime.oxylabs.io/v1/queries`.
- Payload: `{ source: "universal", url, parse: true }` (add `render: "html"` only when JS rendering is needed to keep costs down; default to no render).
- Return a typed object with `url`, `statusCode`, `title`, `content`, `parsedContent` (if available), `html` (if available).
- Throw clear errors on non-200 status or missing credentials.
- Use Zod to validate the response envelope minimally (`results[0].content`, `results[0].status_code`, `results[0].url`).

### 3. Parsing utilities (`lib/scraping/parsers.ts`)
- `extractHomepageLinks(html: string, baseUrl: string): string[]` — load HTML with Cheerio, collect `a[href]` from story/article cards, resolve to absolute URLs, dedupe, and return links.
- `isArticleUrl(url: string, sourceName: string): boolean` — reject non-article URLs (category, tag, author, search, live, video, podcast, etc.) and require article-like slugs or IDs.
- `parseArticlePage(html: string, url: string): ParsedArticle | null` — extract title, canonical URL, published date, image URL, and cleaned body text. Return `null` if core fields are missing or extraction fails.
- `cleanArticleBody($: CheerioAPI): string` — remove scripts, styles, nav, ads, related sections, etc., and return paragraphs joined by `\n\n`.
- `extractPublishedDate($: CheerioAPI): string | null` — try meta tags and JSON-LD.
- `extractImageUrl($: CheerioAPI): string | null` — try `og:image`, `twitter:image`, then first large article image.
- `extractCanonicalUrl($: CheerioAPI, fallbackUrl: string): string` — read `<link rel="canonical">` or fallback to the scraped URL.

### 4. Pipeline (`lib/scraping/pipeline.ts`)
- Export `runManualScrape(options?: { sourceIds?: string[]; perSourceLimit?: number }): Promise<ScrapeSummary>`.
- Steps:
  1. Load active sources from Supabase (or filter by `sourceIds`).
  2. For each source:
     - Log start.
     - Scrape homepage via Oxylabs.
     - Extract candidate links with Cheerio.
     - Filter with `isArticleUrl`.
     - Log counts.
     - Check existence in Supabase with `checkUrlsExist` (chunks ≤ 15).
     - Scrape detail pages for new candidates up to `perSourceLimit` valid inserts.
     - Validate each detail page with `parseArticlePage` and the article content gate.
     - Insert valid articles with `insertArticles`.
     - Log inserts, rejects, and failures per source.
  3. Return a summary object with `status`, `sourcesChecked`, `candidatesFound`, `candidatesRejected`, `duplicatesSkipped`, `detailPagesScraped`, `articlesInserted`, `articlesRejected`, `articlesFailed`, `totalDurationMs`, `rejectionReasons` (grouped by count).
  4. Log the final summary with `insertLog`.
- Default `perSourceLimit = 5`.
- Stop early for a source once `perSourceLimit` valid articles have been inserted; do not keep scraping detail pages unnecessarily.
- Continue to the next source if one fails; do not fail the whole run for one source error.

### 5. API route (`app/api/scrape/route.ts`)
- `POST` only. Reject other methods with `405`.
- Read `x-biasly-admin-secret` header and compare to `BIASLY_ADMIN_SECRET`. Missing/invalid → `401`.
- Optionally read JSON body `{ sourceIds?: string[]; perSourceLimit?: number }`.
- Call `runManualScrape`.
- Return JSON with the summary object and `200`.
- Catch errors, log them, and return `500` with `{ error: "Scrape failed" }` and `status: "failed"`.
- The route must be a server route; no browser code.

### 6. Security
- `OXY_WSA_USERNAME` and `OXY_WSA_PASSWORD` are server-only.
- `BIASLY_ADMIN_SECRET` is server-only and checked on the route.
- Use service-role client for all Supabase writes.
- Never expose raw article HTML, Oxylabs responses, or credentials in the API response.

## Acceptance Criteria
- [ ] `cheerio` and `zod` are installed and `package-lock.json` is updated.
- [ ] `lib/scraping/oxylabs.ts` makes authenticated Oxylabs requests and returns a typed result.
- [ ] `lib/scraping/parsers.ts` extracts homepage links, filters non-article URLs, and parses article detail pages with cleaned body text.
- [ ] `lib/scraping/pipeline.ts` runs the full scrape-to-insert flow and returns the required summary object.
- [ ] `POST /api/scrape` requires `x-biasly-admin-secret` and returns the summary.
- [ ] Pipeline logs progress to the server console and to the `logs` table.
- [ ] `npm run typecheck`, `npm run lint`, and `npm run build` pass.
- [ ] Manual test steps are provided with exact `curl` commands.

## Checks to Run
- `npm run typecheck`
- `npm run lint`
- `npm run build`

## Manual Test Steps
1. Ensure `.env.local` has `OXY_WSA_USERNAME`, `OXY_WSA_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY`, and `BIASLY_ADMIN_SECRET`.
2. Run `npm run dev`.
3. Trigger the pipeline with:
   ```bash
   curl -X POST http://localhost:3000/api/scrape \
     -H "Content-Type: application/json" \
     -H "x-biasly-admin-secret: <BIASLY_ADMIN_SECRET>" \
     -d '{"perSourceLimit": 2}'
   ```
4. Watch the Next.js terminal for per-source progress logs and the final summary object.
5. Verify new rows in Supabase `articles` table with `analyzed_at = null`.
6. Query `logs` table or check the API response summary for `articlesInserted`, `articlesRejected`, `rejectionReasons`, etc.
7. Test the secret guard:
   ```bash
   curl -X POST http://localhost:3000/api/scrape -H "Content-Type: application/json" -d '{}'
   ```
   Should return `401`.

## Out of Scope (follow-up tasks)
- Oxylabs Scheduler sync/process routes and Vercel Cron (`/api/cron/pipeline`).
- AI analysis (`/api/analyze`).
- pgvector / related articles.
- Source-specific parsers beyond the generic `universal` + Cheerio approach.
