# Wire Home Page and News Details Page to Supabase

## Goal
Replace the static mock data on the home page (`app/page.tsx`) and news details page (`app/news/[slug]/page.tsx`) with real data from the Supabase data-access layer, while preserving the existing visual design and layout.

## Skills Read
- `.agents/skills/supabase`
- `AGENTS.md` sections 5, 7, 19, 21
- Next.js App Router docs in `node_modules/next/dist/docs/` for server components and dynamic routes

## Existing Code Inspected
- `app/page.tsx` — defines a static `articles: Article[]` array and renders `ArticleCard` components.
- `app/news/[slug]/page.tsx` — defines static `distribution`, `relatedStories`, topics, and article body; uses `auth()` to protect the page.
- `lib/supabase/queries/articles.ts` — provides `getArticlesForHome()` and `getArticleBySlug(slug)`.
- `lib/supabase/queries/sources.ts` — provides `getActiveSources()`.
- `lib/supabase/types.ts` — defines `HomeArticleCard`, `ArticleWithAnalysis`, etc.

## Decisions / Assumptions
- Both pages remain React Server Components and read directly from Supabase via `lib/supabase/queries/articles.ts`.
- Service-role reads are acceptable for public content because these are server-rendered pages; the service key never reaches the browser.
- If no articles exist, the home page shows the existing grid container with an empty-state message instead of the static cards.
- The news details page remains authenticated-only (existing Clerk `auth()` guard).
- The `sourceLocation` fallback from the data layer (`sources.name`) is kept; later work can add a real location field.
- Related stories and topics stay static for now because related-article similarity search requires pgvector (section 20).
- Article images use the real `image_url` from the DB; if it fails to load, the existing CSS gradient background still shows behind it.

## Files Likely to Change
1. `app/page.tsx` — replace static `articles` array with async call to `getArticlesForHome()`; adapt `ArticleCard` props.
2. `app/news/[slug]/page.tsx` — make dynamic route async, read article by slug, handle 404, and render real analysis fields.

## Implementation Requirements

### 1. Home page (`app/page.tsx`)
- Change the default export to an `async` Server Component.
- Call `getArticlesForHome()` and await the result.
- Remove the hardcoded `articles` array.
- Update the `Article` type to match `HomeArticleCard` from `lib/supabase/types.ts` (or inline the shape).
- Update `ArticleCard` to consume the new fields:
  - `article.title`
  - `article.sourceName` → meta line
  - `article.sourceLocation` → meta line
  - `article.left`, `article.center`, `article.right` → bias meter widths and labels
  - `article.imageUrl` → background image on the card illustration div (keep existing placeholder classes as fallback)
  - Remove `sourceCount` from the card, or keep a placeholder count because the schema does not yet aggregate sources per story.
- If the DB returns no articles, render a small centered message inside the grid area: “No analyzed articles yet. Run the scrape and analysis pipeline to populate stories.”

### 2. News details page (`app/news/[slug]/page.tsx`)
- Accept `params: Promise<{ slug: string }>` (Next.js 16 async params pattern).
- Await `params`, then call `getArticleBySlug(slug)`.
- If no article is found, call `notFound()` from `next/navigation`.
- Use the returned `ArticleWithAnalysis` fields to render:
  - Category: `article.sources?.name ?? 'News'`
  - Location: `article.sources?.name ?? 'Unknown'` (mirroring current meta line)
  - Title: `article.title`
  - Byline: keep placeholder author/read-time for now, but use `article.published_date` for the date.
  - Hero image: use `article.image_url` as background image on `detail-hero`.
  - Bias meter: use `article.article_analyses.left_percentage`, `center_percentage`, `right_percentage`.
  - Source count: keep placeholder number or omit if unavailable.
  - Article body: render `article.raw_text` as paragraphs. Split on `\n\n` to produce `<p>` elements.
  - Bias Analysis card: `biasLabel`, `biasScore`, percentages, confidence, framing notes.
  - AI Summary card: `summary`.
  - Source Breakdown card: keep static source list for now (real multi-source breakdown is future work).
- Keep existing auth guard at the top of the component.

### 3. Type safety
- Import `HomeArticleCard` and `ArticleWithAnalysis` from `lib/supabase/types.ts`.
- Avoid `any`. Cast query results through the existing typed query functions.

## Security Requirements
- Do not import `SUPABASE_SERVICE_ROLE_KEY` or create the client inside the page components directly; import from `lib/supabase/queries/articles.ts` only.
- Keep the Clerk auth guard on the details page.

## Acceptance Criteria
- [ ] `app/page.tsx` is an async server component that reads from `getArticlesForHome()`.
- [ ] Static mock article data is removed from `app/page.tsx`.
- [ ] Home page cards render real titles, source names, bias percentages, and images from Supabase.
- [ ] `app/news/[slug]/page.tsx` is async, reads by slug, and calls `notFound()` for missing slugs.
- [ ] Details page renders real title, raw text, published date, and analysis fields.
- [ ] Existing layout, typography, colors, spacing, and responsive behavior are preserved.
- [ ] `npm run typecheck`, `npm run lint`, and `npm run build` pass.

## Checks to Run
- `npm run typecheck`
- `npm run lint`
- `npm run build`

## Manual Test Steps
1. Run `supabase/schema.sql` and `supabase/seed.sql` in Supabase Dashboard SQL Editor (or confirm seed data exists).
2. Run `npm run dev`.
3. Open `http://localhost:3000` and confirm the cards show the seeded Reuters/BBC articles instead of the Trump/Iran mock articles.
4. Click a card and confirm the details page shows the real title, body, and analysis panels.
5. Visit a non-existent slug like `/news/not-a-real-slug` and confirm the 404 page.
