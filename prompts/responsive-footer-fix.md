# Responsive Footer Fix

## Goal
Make the shared footer fully visible and properly padded on mobile and tablet widths without horizontal clipping or off-screen columns.

## Skills Read
- `AGENTS.md`
- Existing project CSS patterns in `app/globals.css`

## Existing Code Inspected
- `app/page.tsx` contains the home-page footer using `site-footer`, `biasly-container`, `footer-content`, `footer-columns`, `footer-column`, and `footer-bottom`.
- `app/news/[slug]/page.tsx` uses the same footer classes, so one CSS fix applies to both pages.
- `app/globals.css` globally gives `biasly-container` 16px inline padding.
- `footer-content` and `footer-bottom` use padding shorthands ending in `0`, which override the container's inline padding and place footer content against the viewport edge.
- At mobile widths, three `footer-column` elements each have `min-width: 120px` and remain in one flex row with 40px gaps, requiring at least 440px and causing the right side to be clipped.
- Tablet widths have no footer-specific layout adjustment.

## Decisions or Assumptions
- Fix only CSS; footer markup and content do not need duplication or restructuring.
- Preserve the desktop footer layout at widths above 1020px.
- Stack the brand and navigation groups on tablet/mobile.
- Use a three-column grid on tablets and a two-column grid on phones so every group stays inside the viewport.
- Preserve 16px container padding on both sides and adequate bottom spacing.
- The circular `N` visible at the lower-left in development is the Next.js development indicator, not footer content; it will not appear in production.

## Files Likely to Change
- `app/globals.css`

## Implementation Requirements
- Change `footer-content` padding so it retains 16px inline padding.
- Change `footer-bottom` padding so copyright text retains 16px inline padding.
- At widths up to 1020px:
  - Stack `footer-content` vertically.
  - Make `footer-columns` a full-width three-column grid.
  - Remove fixed minimum widths from `footer-column` items.
- At widths up to 760px:
  - Use a two-column footer grid.
  - Keep all columns visible, allowing the Connect group to flow onto the next row.
  - Use responsive row and column gaps.
- Avoid horizontal scrolling and preserve existing typography, colors, and desktop styling.

## Security Requirements
- No authentication, data, or environment-variable changes.

## Visual Interpretation
- The footer remains dark with the current Biasly branding and link hierarchy.
- Mobile content must have consistent 16px left/right breathing room.
- Company and Help appear as readable columns; Connect wraps below when needed.
- Copyright remains fully visible and aligned with the footer content.
- Tablet footer navigation uses the available width evenly without clipping.

## Responsiveness and Pixel Expectations
- **Phone (320–760px):** two equal navigation columns, third group on the next row, no cropped links or copyright.
- **Tablet (761–1020px):** brand above three equal navigation columns, no overflow.
- **Desktop (>1020px):** retain the current brand-left/navigation-right layout.

## Acceptance Criteria
- Footer is completely visible at 320px, 375px, 768px, and 1024px viewport widths.
- No footer content touches the viewport edges.
- No horizontal overflow or clipped Connect links/icons.
- Copyright is fully visible.
- Home and news detail footers behave consistently.
- Desktop footer appearance is unchanged apart from correct container padding.

## Checks to Run
- `npm run lint`
- `npm run build`

## Exact Manual Test Steps
1. Run `npm run dev`.
2. Open the home page and a news detail page.
3. Test responsive widths of 320px, 375px, 768px, and 1024px.
4. Scroll to the bottom at each width.
5. Confirm Brand, Company, Help, Connect, social links, and copyright are all visible.
6. Confirm there is no horizontal scrollbar or clipped footer content.
7. Check a desktop width above 1020px and confirm the existing desktop layout remains intact.
