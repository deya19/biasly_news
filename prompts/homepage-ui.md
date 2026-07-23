# Biasly homepage UI implementation

## Goal
Implement the Biasly home page from the supplied UI reference at `public/prompt-imgs/02-homepage.png`. The current `app/page.tsx` already contains a static design-system scaffold from the previous task that closely matches this reference. This task refines the existing implementation to match the reference image precisely, including layout proportions, card content, header structure, hero composition, category chips, article grid, framing meters, and footer.

## Skills and guidance read
- `AGENTS.md` project rules
- Next.js App Router documentation at `node_modules/next/dist/docs/01-app/index.md`
- Existing Tailwind v4/PostCSS project configuration

## Existing code inspected
- `app/layout.tsx` — Poppins font, Biasly metadata, root layout
- `app/globals.css` — full design token system, editorial card styles, framing meter, responsive breakpoints
- `app/page.tsx` — current static home page with header, hero, category chips, 3 article cards, disclaimer, footer
- `public/prompt-imgs/02-homepage.png` — the target UI reference

## Visual interpretation of the reference

### Header
- Left: "biasly" logotype in near-black, bold, tight letter-spacing with a small "News" subtitle below-right
- Center: nav links — "Latest" (active/current), "Explore", "How it works" — in muted gray, 13px
- Right: "Sign in" button — solid near-black background, white text, 4px radius, compact padding
- Bottom border: 1px solid `--line`

### Hero
- Two-column grid: left column has eyebrow + headline, right column has description
- Eyebrow: "Balanced news, clearly explained" — uppercase, muted, 11px, letter-spaced
- Headline: "See the story beyond the headline." — large, bold, tight letter-spacing, max-width ~720px
- Right copy: "Compare sentiment and AI-estimated framing across the day's most important stories." — muted, 14px, max-width ~340px
- Generous top padding (~68px)

### Category chips
- Pill-shaped buttons with 1px border, white background, 11px semibold text
- Each chip has a label and a count in muted text
- Active chip ("All"): solid near-black background, white text
- Chips: All (24), World (8), U.S. (6), Business & Markets (5), Science & Tech (3), More (+)

### Article grid
- 3-column responsive grid, 20px gap
- Section heading: "Latest analysis" on left, "View all stories →" link on right
- Each card:
  - Image area at top (16:10 aspect ratio, abstract gradient placeholder)
  - Source · Location meta in muted 11px
  - Title in 16px semibold, tight letter-spacing
  - 2-line description in muted 12px
  - Framing block: "AI-estimated framing" label + framing text, then a 3-segment bias meter bar (red/gray/blue), then percentage values in 9px
  - Card footer: clock icon + time, book icon + read time, sentiment · confidence — all in 10px muted, separated by a top border

### Disclaimer
- Centered, muted, 11px: "Framing indicators are AI-estimated from article text and should not be treated as objective fact."

### Footer
- Dark near-black background, white text
- Left: "biasly" brand + "Balanced news coverage, powered by AI." tagline
- Right: "Stay consistent. Stay unbiased."

### Responsive behavior
- Below 760px: single column, nav hidden, hero stacks
- 761–1020px: 2-column grid
- Above 1020px: 3-column grid

## Decisions and assumptions
- The existing implementation already covers the reference layout. This task refines content, spacing, and visual details to match the reference more precisely.
- The page remains a static visual scaffold with representative placeholder data. No data fetching, API calls, or persistence.
- No new dependencies. No client components. No icon libraries — inline SVG only.
- The abstract gradient image placeholders stay as CSS gradients since no real images are available yet.

## Files likely to change
- `app/page.tsx` — refine article data, card structure, and layout to match reference
- `app/globals.css` — minor spacing, typography, or layout refinements if needed

## Implementation requirements
1. Verify the header brand, nav, and sign-in button match the reference exactly.
2. Verify the hero eyebrow, headline, and right-aligned copy match.
3. Verify category chip labels, counts, and active state match.
4. Verify article cards include all fields from AGENTS.md section 19: title, source, image, published date, sentiment label, AI-estimated framing label, left/center/right percentages, confidence.
5. Verify the framing meter is accessible with text equivalents.
6. Verify the disclaimer text and placement.
7. Verify the footer brand, tagline, and note.
8. Ensure responsive breakpoints work cleanly.
9. No data fetching, no API calls, no secrets, no new packages.

## Security requirements
- No environment variables, credentials, or service-role access.
- No external runtime requests.
- Static display data only.

## Acceptance criteria
- `/` renders a polished Biasly news homepage matching the supplied reference.
- All card fields from AGENTS.md section 19 are present.
- Framing meters are accessible.
- Layout is responsive without horizontal overflow.
- No new dependencies added.

## Checks to run
1. `npx tsc --noEmit`
2. `npm run lint`
3. `npm run build`

## Manual test steps after implementation
1. Run `npm run dev`.
2. Open `http://localhost:3000`.
3. Confirm header, hero, category chips, article cards, framing meters, disclaimer, and footer match the reference.
4. Resize below 760px, around 768px, and above 1280px.
5. Tab through interactive elements to verify focus indicators.
6. Verify no console errors.
