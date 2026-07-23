# Homepage Article Card Navigation

## Goal
Make every homepage news card open the existing news details route when clicked or activated by keyboard.

## Skills and guidance read
- `AGENTS.md` project workflow and website architecture rules
- Existing Next.js App Router route conventions
- Existing homepage and details route code

## Existing code inspected
- `app/page.tsx` — `ArticleCard` renders a non-interactive `<article>` and homepage article fixtures have no route slug.
- `app/news/[slug]/page.tsx` — existing dynamic details route renders static details UI for any valid slug.
- `app/globals.css` — card styling can support a visual hover/focus affordance without changing page layout.

## Decisions and assumptions
- Add a unique static `slug` property to every homepage article fixture.
- Use Next.js `Link` so navigation is client-side and keyboard accessible.
- The complete card becomes the interactive link target, leading to `/news/<slug>`.
- The currently static details view will render for all fixture slugs until per-article data is implemented.
- No data fetching, dependencies, API calls, or persistence changes.

## Files likely to change
- `app/page.tsx` — add `Link`, article slugs, and a card-level `href`.
- `app/globals.css` — add a minimal hover affordance and ensure the link retains inherited card styling.

## Implementation requirements
1. Import `Link` from `next/link` in the homepage.
2. Add a URL-safe `slug` to every article fixture.
3. Wrap each article card’s visual content in one `Link` to `/news/${article.slug}`; avoid nested interactive controls.
4. Preserve accessible image labels and semantic framing meter text.
5. Add a subtle hover/focus-visible affordance without affecting mobile layout or card dimensions.
6. Do not alter the existing `/news/[slug]` layout or add external requests.

## Security requirements
- No credentials, environment variables, API calls, external requests, or persistence mutations.

## Acceptance criteria
- Clicking or pressing Enter on any homepage card opens a `/news/<slug>` details page.
- Browser back navigation returns to the homepage.
- Each card remains keyboard-focusable with visible focus styling.
- The homepage grid, meter labels, and responsive behavior remain intact.

## Checks to run
1. `npx tsc --noEmit`
2. `npm run lint`
3. `npm run build`

## Manual test steps
1. Run `npm run dev`.
2. Open `http://localhost:3000`.
3. Click three different article cards and verify each opens a URL under `/news/`.
4. Use Tab and Enter to open a card without a mouse.
5. Use browser Back to return to the homepage.
6. Resize to mobile width and verify cards remain fully tappable.
