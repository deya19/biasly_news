# Biasly news-home design system implementation

## Goal
Implement the supplied Biasly design-system reference as the first reusable visual foundation for the application, applying it to the current `/` route as a polished static news-card preview. This work establishes visual tokens and common UI patterns only; it does not introduce scraping, analysis, authentication, API calls, or data persistence.

## Skills and guidance read
- `AGENTS.md` project rules
- Next.js App Router documentation at `node_modules/next/dist/docs/01-app/index.md`
- Existing Tailwind v4/PostCSS project configuration

## Existing code inspected
- `app/page.tsx` currently renders only `Home`.
- `app/layout.tsx` loads Geist fonts, global styles, and starter metadata.
- `app/globals.css` imports Tailwind and includes starter light/dark tokens.
- The supplied reference image at `public/prompt-imgs/01-ui-design-system.png` defines the visual direction.

## Visual interpretation
- **Brand:** a restrained editorial identity: near-black logotype with a small, lighter `News` subtitle and the tagline “Balanced news coverage, powered by AI.”
- **Typography:** Poppins-like geometric sans hierarchy, with strong 32px page headings, semibold section titles, compact 11–16px supporting copy, and tight readable line-height.
- **Palette:** near-black primary (`#0A0D0F`), slate text (`#687280`), off-white surface (`#F9F9F9`), white page/card surfaces, cool-gray borders (`#E5E7EB`) and dividers (`#E5E7EB`); semantic red (`#B42318`), neutral gray, and blue (`#1D4ED8`) framing colors.
- **Spacing:** a 4px base scale with 8/16/24/32/40/64px practical increments; centered 1280px desktop container with responsive side padding.
- **Depth and shape:** thin neutral borders, mostly 8px card radius, 4px small controls, 12px prominent surfaces, fully rounded pills, and restrained soft shadows.
- **Card example:** responsive article card with an image, source/region meta label, compact headline and description, a three-segment AI-estimated framing meter, and time/read-time icon metadata.

## Decisions and assumptions
- The requested “app design system” will be demonstrated directly on the existing home route rather than creating a separate documentation route.
- The system should use local CSS/Tailwind facilities and existing Next.js/React dependencies only. Do not add an icon library or other dependencies.
- The page is a static visual scaffold using representative placeholder article data; future work will replace it with stored Supabase data.
- Keep all visual presentation server-renderable. Avoid client components unless interaction becomes necessary.
- Replace the starter metadata and font selection so the application aligns with the reference.

## Files likely to change
- `app/layout.tsx`
- `app/globals.css`
- `app/page.tsx`

## Implementation requirements
1. Define CSS theme tokens for all reference palette colors, type roles, spacing, borders, radius, and shadow tiers; remove starter-only dark-mode styling that conflicts with the fixed editorial design.
2. Load Poppins with `next/font/google` in the root layout and apply it as the global sans font; retain mono only if actually needed.
3. Set root metadata for Biasly News.
4. Build a minimal, responsive home shell with:
   - a compact top header featuring the Biasly brand and the reference navigation/actions;
   - an editorial hero/header area;
   - category chips consistent with the reference;
   - a responsive grid of article-card previews;
   - cards that include all UI elements specified in `AGENTS.md`: title, source, image, published date, sentiment, AI-estimated framing label, left/center/right percentages, and confidence when present;
   - a small visual disclaimer that political framing is AI-estimated.
5. Implement the framing meter accessibly, including text equivalents for all color-only values.
6. Use semantic HTML and accessible image `alt` text. Keep keyboard focus visible for links and controls.
7. Match the reference’s clean, compact editorial style at desktop sizes and collapse gracefully to a single-column mobile layout without horizontal overflow.
8. Do not add data fetching, browser mutations, server actions, APIs, secrets, database code, or new packages.

## Security requirements
- Do not expose or introduce environment variables, credentials, or service-role access.
- Do not make external runtime requests from the page.
- Use only static display data until the persistence layer is implemented.

## Acceptance criteria
- `/` renders a polished Biasly news interface rather than the current `Home` placeholder.
- The page consistently uses the documented palette, spacing scale, compact typography, borders, radius, and shadow system.
- The brand, source category chips, cards, framing meters, and AI-estimated disclaimer resemble the supplied reference.
- All card information remains readable without relying on color alone.
- The layout is usable between narrow mobile and wide desktop widths.
- No dependencies are added and no pipeline/data-layer behavior is introduced.

## Checks to run
1. `npm run typecheck`
2. `npm run lint`
3. `npm run build`

## Manual test steps after implementation
1. Run `npm run dev` from the project root.
2. Open `http://localhost:3000`.
3. Confirm the Biasly header, category chips, article cards, semantic framing meters, and AI-estimated disclaimer render.
4. Resize the browser below 640px, around 768px, and above 1280px; verify the card grid reflows cleanly with no horizontal scrolling.
5. Navigate with the keyboard and verify visible focus indicators on interactive controls.
6. Verify that no console or browser build errors appear.
