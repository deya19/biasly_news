# Mobile Header Width Fix

## Goal
Fix the homepage on mobile devices so the header, topic bar, and primary content use the full viewport width with consistent 16px gutters. The top bar must not terminate early or make the page appear constrained to a narrower column.

## Skills and guidance read
- `AGENTS.md` project workflow and responsive UI requirements
- Existing Next.js App Router route patterns
- Existing CSS/Tailwind patterns in the project

## Existing code inspected
- `app/page.tsx` renders the header, topic bar, hero, and content using `.biasly-container`.
- `app/globals.css` defines `.biasly-container` with a viewport-relative width and desktop grid rules for `.header-main`; mobile rules hide desktop controls but do not reset its grid structure or make the topic strip independently scrollable.
- The submitted mobile screenshot shows the header, topic bar, and primary content ending before the right viewport edge.

## Visual interpretation
- On 320px–430px viewports, the white header and primary content must extend across the page width.
- Header/menu/brand alignment must use a uniform 16px gutter.
- Topic chips should form one horizontally scrollable strip inside the header rather than wrapping to a constrained, multi-line region.
- The rest of the responsive homepage must retain its current visual hierarchy.

## Decisions and assumptions
- CSS-only fix; `app/page.tsx` does not need a structural change.
- Add explicit mobile viewport sizing and `min-width: 0` protections to ensure grid and flex descendants cannot force a reduced parent width.
- Keep topic chips accessible and visible; they may scroll horizontally inside the strip only.

## Files likely to change
- `app/globals.css`

## Implementation requirements
1. Make `.biasly-container` explicitly use `width: 100%`, `max-width: 1280px`, and gutter padding so it consistently uses its parent width without a calc/min sizing edge case.
2. Prevent horizontal page overflow at the root/page level while preserving the topic strip’s internal horizontal scrolling.
3. Reset `.header-main` at widths up to 760px to a two-column grid for the menu button and brand, with no desktop grid tracks.
4. At widths up to 760px, configure `.topic-list` as `flex-wrap: nowrap`, `overflow-x: auto`, and `min-width: 0`; ensure `.topic-chip` cannot shrink.
5. Preserve desktop and tablet layout behavior.
6. Do not add dependencies, data fetching, or client-side state.

## Security requirements
- No credentials, environment variables, third-party requests, or dependencies.

## Acceptance criteria
- At 320px, 375px, and 430px, the header, topic bar, hero, section divider, and cards align to the full mobile page width with 16px gutters.
- The document does not have horizontal overflow.
- The topic strip scrolls horizontally when necessary without affecting document width.
- Desktop and tablet layouts remain visually unchanged.
- Keyboard focus remains visible for all header and topic controls.

## Checks to run
1. `npx tsc --noEmit`
2. `npm run lint`
3. `npm run build`

## Manual test steps
1. Run `npm run dev`.
2. Open `http://localhost:3000` in device emulation at 320px, 375px, and 430px.
3. Confirm the header and all main-page dividers reach the same right boundary and use 16px gutters.
4. Scroll the topic row horizontally and confirm the page itself does not scroll sideways.
5. Verify the tablet and desktop header layouts remain unchanged.
