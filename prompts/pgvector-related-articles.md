# Implement pgvector Support and Related Articles

## Goal
Enable the `pgvector` extension in Supabase, add a 1536-dimensional embedding column to `article_analyses`, update the AI analysis pipeline to generate and persist an embedding for each analyzed article, and replace the static Related Stories section on the news details page with real related articles powered by vector similarity search.

This prompt covers **section 20 of `AGENTS.md`**.

## Skills Read
- `.agents/skills/supabase/SKILL.md` — schema changes, `pgvector` extension, RLS, Data API grants, service-role usage
- `.agents/skills/ai-sdk/SKILL.md` — verify `embed` API against the installed `ai` / `@ai-sdk/openai` version in `node_modules`
- `AGENTS.md` sections 5, 7, 19, 20

## Existing Code Inspected
- `supabase/schema.sql` — current `article_analyses` table without `embedding`
- `lib/supabase/types.ts` — `AnalysisRow` / `AnalysisInsert` types without embedding
- `lib/ai/analysis.ts` — `analyzeArticle` returns structured analysis; no embedding generation
- `app/api/analyze/route.ts` — inserts analysis, marks article analyzed
- `lib/supabase/queries/articles.ts` — article queries; no related-articles helper
- `app/news/[slug]/page.tsx` — renders a hard-coded `relatedStories` array in the Related Stories section
- `package.json` — `ai` and `@ai-sdk/openai` are installed

## Decisions / Assumptions
- **Embedding model**: OpenAI `text-embedding-3-small` produces 1536-dimensional vectors, matching the planned `vector(1536)` column.
- **Embedding input**: combine the article `title` and the AI-generated `summary` (or the first ~2,000 characters of `raw_text` if summary is unavailable). The title + summary gives a strong semantic signal without the noise of full article text.
- **Similarity metric**: use pgvector cosine similarity (`<=>` operator) on the `embedding` column; return the closest articles that are not the current article.
- **Related articles query**: a service-role query that accepts `articleId` and an optional `limit` (default 4), performs a vector similarity search against `article_analyses`, joins `articles` and `sources`, and returns the same shape used by the news details UI.
- **Schema deployment**: apply the extension and column via `supabase/schema.sql` first, then run the equivalent SQL in the Supabase Dashboard SQL Editor before testing.
- **Backfill**: existing analyzed rows without embeddings will simply not appear in related-articles results until they are re-analyzed. This prompt does not include a backfill job.
- **UI**: replace the static `relatedStories` array in `app/news/[slug]/page.tsx` with data fetched from `getRelatedArticles`. Use the existing card styling from the Related Stories section.

## Files Likely to Change
- `supabase/schema.sql` — enable `pgvector`, add `embedding vector(1536)` to `article_analyses`
- `lib/supabase/types.ts` — add `embedding: number[] | null` to `AnalysisRow` and `AnalysisInsert`
- `lib/ai/analysis.ts` — generate embedding via AI SDK, include it in `AnalysisInsert`
- `lib/supabase/queries/articles.ts` — add `getRelatedArticles(articleId, limit?)`
- `app/news/[slug]/page.tsx` — wire the Related Stories section to real data

## Implementation Requirements

### 1. Database changes (`supabase/schema.sql`)
- Enable the extension:
  ```sql
  CREATE EXTENSION IF NOT EXISTS "pgvector";
  ```
- Add the embedding column to `article_analyses`:
  ```sql
  ALTER TABLE public.article_analyses
  ADD COLUMN IF NOT EXISTS embedding vector(1536);
  ```
- Add a HNSW index for efficient similarity search (optional but recommended for production):
  ```sql
  CREATE INDEX IF NOT EXISTS article_analyses_embedding_idx
  ON public.article_analyses
  USING hnsw (embedding vector_cosine_ops);
  ```
- Ensure Data API grants include the new column implicitly (existing `GRANT SELECT` on the table is sufficient).

### 2. Update `lib/supabase/types.ts`
- Add `embedding?: number[] | null` to `AnalysisRow`.
- Add `embedding?: number[] | null` to `AnalysisInsert`.

### 3. Generate embeddings in `lib/ai/analysis.ts`
- Read the installed `ai` / `@ai-sdk/openai` docs in `node_modules` to confirm the exact `embed` API for the installed version.
- Add a new function `embedArticle(article: ArticleRow, summary: string)` that:
  - Builds a concise input string from `title` and `summary`.
  - Calls `embed({ model: openai.embedding("text-embedding-3-small"), value: input })` (or the version-correct equivalent).
  - Returns `number[]`.
- Update `toAnalysisInsert` to accept the embedding and store it on the `AnalysisInsert` object.
- Update `callAnalyze` so that after successful structured analysis it calls `embedArticle` and attaches the embedding to the insert.
- Keep retry logic: if structured analysis succeeds but embedding fails, treat the whole article as failed (do not save a partial row without an embedding), log the error, and continue.

### 4. Persist the embedding
- `lib/ai/analysis.ts` returns `AnalysisInsert` with `embedding` set.
- `app/api/analyze/route.ts` passes the full object to `insertAnalysis` unchanged. No changes required in the route unless needed for logging.

### 5. Add `getRelatedArticles` query (`lib/supabase/queries/articles.ts`)
- Signature: `getRelatedArticles(articleId: string, limit = 4): Promise<HomeArticleCard[]>`.
- Implementation steps:
  1. Load the current article’s embedding from `article_analyses`.
  2. If no embedding exists, return `[]`.
  3. Query for the closest embeddings with `order('embedding <=> currentEmbedding', { ascending: true })` and exclude the current article.
  4. Join `articles` and `sources`, selecting the same fields used by `getArticlesForHome`.
  5. Map rows to `HomeArticleCard`.
- Note: because the result shape is meant for cards, reuse the same mapping logic as `getArticlesForHome` or extract a shared mapper.

### 6. Wire the news details page (`app/news/[slug]/page.tsx`)
- Remove the hard-coded `relatedStories` array.
- Fetch related articles with `getRelatedArticles(article.id)` after the main article is loaded.
- Replace the Related Stories section markup so it maps over the real data:
  - Title
  - Source name
  - Article image as a background image
  - Link to `/news/${article.slug}`
- Keep the existing CSS classes (`related-stories`, `related-grid`, `related-card`, `related-image`) and layout.
- If there are no related articles, hide the entire Related Stories section.

### 7. Environment variables
- No new environment variables are required; `OPENAI_API_KEY` is already used for the provider.

## Security Requirements
- `OPENAI_API_KEY` remains server-side only.
- Database changes use service-role Supabase client for queries.
- Keep existing RLS policies; no new public write paths are introduced.
- The embedding array is stored in Supabase but should not be exposed to the client directly unless needed. The UI only consumes the mapped `HomeArticleCard` fields.

## Acceptance Criteria
- [ ] `supabase/schema.sql` enables `pgvector` and adds `embedding vector(1536)` to `article_analyses`.
- [ ] `lib/supabase/types.ts` reflects the new optional `embedding` field.
- [ ] `analyzeArticle` generates a 1536-element embedding and includes it in the saved analysis.
- [ ] `npm run typecheck` passes.
- [ ] `npm run lint` passes.
- [ ] `npm run build` passes.
- [ ] Running the analysis pipeline produces `article_analyses` rows with non-null `embedding` values.
- [ ] `getRelatedArticles` returns semantically similar articles for an article that has an embedding.
- [ ] The news details page displays real related articles in the Related Stories section.
- [ ] If an article has no embedding, the Related Stories section is hidden.

## Checks to Run
```bash
npm run typecheck
npm run lint
npm run build
```

## Manual Test Steps
1. Apply schema changes in Supabase Dashboard SQL Editor:
   ```sql
   CREATE EXTENSION IF NOT EXISTS "pgvector";
   ALTER TABLE public.article_analyses ADD COLUMN IF NOT EXISTS embedding vector(1536);
   CREATE INDEX IF NOT EXISTS article_analyses_embedding_idx
     ON public.article_analyses USING hnsw (embedding vector_cosine_ops);
   ```
2. Ensure `.env.local` has `OPENAI_API_KEY` and Supabase keys.
3. Run `npm install` if any package changes were made (not required for this prompt).
4. Start dev server: `npm run dev`
5. Trigger analysis for one or more pending articles:
   ```bash
   curl -X POST http://localhost:3000/api/analyze \
     -H "Content-Type: application/json" \
     -H "x-biasly-admin-secret: <BIASLY_ADMIN_SECRET>" \
     -d '{"limit": 2}'
   ```
6. Verify in Supabase that the new rows in `article_analyses` have a non-null `embedding` array of length 1536.
7. Open a news detail page for one of the analyzed articles.
8. Confirm the Related Stories section shows real article cards sourced from `getRelatedArticles`.
9. Click a related article card and verify navigation to its detail page.
10. Open a detail page for an article without an embedding and confirm the Related Stories section is absent.

## Visual / UI Expectations
- **Layout**: the Related Stories section remains a horizontal grid of compact cards below the article body, inside the main article column.
- **Card content**: each card shows the article source name and title, with the article image as the card thumbnail.
- **Typography**: reuse the existing `related-card` styles; do not introduce new type scales.
- **Spacing**: keep the existing section padding and grid gap.
- **Responsiveness**: cards stack gracefully on narrow viewports as they do today.
- **No placeholder images**: if an article has no `image_url`, render the card without a background image but keep the text content.
