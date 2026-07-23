# Biasly News Details Page UI

## Goal
Implement a static Biasly news details page that matches the supplied reference at `public/prompt-imgs/03-news-details-page.png`. The page presents the first homepage story, its article content, AI framing analysis, AI summary, source breakdown, related stories, subscription call-to-action, and shared footer.

## Skills and guidance read
- `AGENTS.md` project workflow, UI architecture, and prompt requirements
- Existing Next.js App Router page/layout patterns
- Existing CSS/Tailwind project patterns

## Existing code inspected
- `app/page.tsx` — current static homepage, shared header shape, article fixture data, framing meter markup, and footer content.
- `app/globals.css` — existing Biasly design tokens, header/topic styles, cards, framing colors, responsive breakpoints, footer, and mobile containment behavior.
- `app/layout.tsx` — global Poppins font and metadata.
- `app/` — contains only the home route; no existing article details route or dynamic route.
- `public/prompt-imgs/03-news-details-page.png` — target desktop visual reference.

## Route decision
Create `app/news/[slug]/page.tsx` as the details route. Render static fixture data for the initial story at any slug until Supabase-backed data is implemented. The route must not fetch, scrape, analyze, or mutate data.

## Visual interpretation

### Shared header
- Reuse the existing two-row header: menu + Biasly News brand + Home / For You / Local / Blindspot navigation + Subscribe / Login controls.
- The header must retain the current responsive topic strip and mobile containment behavior.

### Main desktop layout
- White/light canvas with a centered container around 1280px.
- Desktop two-column layout: approximately 2/3 article column and 1/3 sticky-feeling analysis sidebar, separated by a 24px gap.
- Article content begins with category/location eyebrow, large 36px–42px bold headline, author/date/read-time metadata, and compact actions.
- Large 16:9 hero image uses the existing abstract image treatment (no external image requests), followed by small photo/caption text.

### Article column
- Bias Distribution panel directly below the hero: bordered card with info icon, 3-part framing meter (left red, center neutral, right blue), and source count.
- Multiple readable article paragraphs, with strong editorial spacing and approximately 14px–15px body text.
- Related Stories section: compact 2-column card grid with thumbnail treatments, category metadata, titles, and source counts.
- Email subscription CTA: compact bordered row containing title/copy, email input, and dark subscribe button.

### Analysis sidebar
- Three stacked bordered cards:
  1. **Bias Analysis**: overall bias heading, Right 49% emphasis, supporting text, three distribution rows, explanation, and "How We Analyze Bias" button.
  2. **AI Summary**: generated timestamp/read time, concise bullet summary, disclaimer, and feedback button.
  3. **Source Breakdown**: total source count, left/center/right distribution rows, source-name rows with labels, and "View All Sources" button.
- Cards should use the current `--line`, `--ink`, `--muted`, `--left`, `--center`, and `--right` tokens.

### Footer
- Reuse the existing complete multi-column footer below the subscription CTA.

### Responsiveness
- At up to 1020px, stack article and sidebar vertically with the article first.
- At up to 760px, retain the contained mobile header, single-column article layout, compact headline, one-column related story cards, full-width form controls, and no horizontal page overflow.

## Decisions and assumptions
- This is a static UI preview only, matching the current homepage approach.
- Use CSS-generated abstract media, inline SVG icons, and static fixture content only.
- Avoid duplicating global header/footer CSS where possible; add detail-specific classes to `app/globals.css`.
- The page should remain a Server Component. No added dependencies and no API or database calls.

## Files likely to change
- `app/news/[slug]/page.tsx` — create static article details route and UI components.
- `app/globals.css` — add scoped details page layout, analysis-card, article-body, related-story, and responsive styles.

## Implementation requirements
1. Implement the `/news/[slug]` static details route using the reference story content and analysis values.
2. Match the existing header/footer visual language and preserve their mobile behavior.
3. Include semantic `article`, `aside`, `section`, headings, lists, buttons, and accessible labels.
4. Ensure the hero treatment has descriptive alternative text through `role="img"` and `aria-label`.
5. Make framing meter distributions available as accessible text equivalents.
6. Ensure buttons and links retain visible keyboard focus states.
7. Do not add comments, dependencies, external image links, API routes, or client-side data fetching.

## Security requirements
- No credentials, environment variables, service role access, external requests, or persistence mutations.
- Static display data only.

## Acceptance criteria
- `/news/iran-peace-proposal` renders a polished article details page matching the reference hierarchy.
- Desktop has a two-column article + analysis layout; mobile stacks cleanly without overflow.
- The page contains the article header, hero, bias distribution, full article copy, related stories, subscription CTA, Bias Analysis, AI Summary, Source Breakdown, shared header, and shared footer.
- Framing/bias values have text equivalents and interactive elements are keyboard accessible.
- No new dependencies are added.

## Checks to run
1. `npx tsc --noEmit`
2. `npm run lint`
3. `npm run build`

## Manual test steps
1. Run `npm run dev`.
2. Open `http://localhost:3000/news/iran-peace-proposal`.
3. Confirm the desktop article/sidebar composition, content hierarchy, analysis cards, related stories, subscription CTA, and footer match the reference.
4. Resize below 1020px and 760px to confirm vertical stacking, readable spacing, contained header, and no horizontal overflow.
5. Tab through links, buttons, and the email input to confirm visible focus indicators.
6. Confirm no browser console errors or network requests occur.
