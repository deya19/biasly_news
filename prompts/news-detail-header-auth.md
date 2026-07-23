# News Detail Header Authentication

## Goal
Make the news detail page header show the same Clerk authentication state as the home page: the Login action while signed out and the Clerk `UserButton` avatar while signed in.

## Skills Read
- `clerk`
- `clerk-nextjs-patterns`
- `AGENTS.md`

## Existing Code Inspected
- `app/components/header-auth.tsx` already implements the signed-out Login action and signed-in `UserButton`.
- `app/page.tsx` already uses `HeaderAuth` correctly in the home-page navbar.
- `app/news/[slug]/page.tsx` still renders a hardcoded Login button inside `DetailHeader`, so it cannot reflect the active Clerk session.

## Decisions or Assumptions
- Reuse the existing `HeaderAuth` component rather than duplicating Clerk UI logic.
- Keep the Subscribe button and all existing detail-page header styling and layout unchanged.
- Do not alter news-page authentication enforcement or article content.

## Files Likely to Change
- `app/news/[slug]/page.tsx`

## Implementation Requirements
- Import `HeaderAuth` from `app/components/header-auth.tsx` using the correct relative path.
- Replace only the hardcoded detail-page Login button with `<HeaderAuth />`.
- Preserve the existing `header-actions` wrapper and Subscribe button.

## Security Requirements
- Use Clerk's existing client-side auth controls only for display state.
- Keep the authoritative server-side news-page authentication check unchanged.
- Do not expose or modify Clerk keys.

## Acceptance Criteria
- Signed-in users see the Clerk avatar in both home and detail navbars.
- Signed-out users see Login in both navbars.
- Subscribe remains visible.
- Detail-page layout and styling remain unchanged.

## Checks to Run
- `npm run lint`
- `npm run build`

## Exact Manual Test Steps
1. Run `npm run dev` and sign in.
2. Confirm the home navbar shows the Clerk avatar.
3. Open any news card.
4. Confirm the detail navbar shows the same Clerk avatar instead of Login.
5. Sign out and confirm Login appears on both pages.
