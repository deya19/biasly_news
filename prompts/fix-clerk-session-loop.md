# Fix Clerk Session Loop and Migrate News Authentication

## Goal
Stop the Clerk session refresh redirect loop and RSC fetch failures, remove the deprecated `createRouteMatcher()` usage, and keep every news detail page protected through a resource-level Server Component authentication check.

## Skills Read
- `clerk`
- `clerk-setup`
- `clerk-nextjs-patterns`
- Clerk migration guidance for `createRouteMatcher()`
- `AGENTS.md`

## Existing Code Inspected
- `proxy.ts` protects `/news/(.*)` using deprecated `createRouteMatcher()` and `auth.protect()`.
- `app/news/[slug]/page.tsx` is a Server Component but currently performs no Clerk authentication check.
- Windows time status reports `Leap Indicator: 3 (not synchronized)`, `Stratum: 0`, `Last Successful Sync Time: unspecified`, and `Source: Local CMOS Clock`.
- Runtime logs show Clerk JWT `iat` values 6–7 seconds ahead of the machine clock, repeated token refresh loops, failed RSC fetches, and a possible Clerk key mismatch warning.

## Decisions or Assumptions
- The confirmed primary runtime problem is the unsynchronized Windows clock. Code cannot safely compensate for an incorrect system clock.
- The RSC `Failed to fetch` messages are downstream effects of Clerk's session-refresh redirect loop, not an article-page rendering bug.
- The development-key message is informational and expected locally.
- The key mismatch warning can also occur during the failed refresh loop, but the publishable and secret keys must still be verified as belonging to the same Clerk development instance.
- Replace middleware path-based protection with an authoritative resource-level check in `app/news/[slug]/page.tsx`, following Clerk's current migration guidance.
- Keep `clerkMiddleware()` in `proxy.ts` so Clerk auth state remains available to Server Components.

## Files Likely to Change
- `proxy.ts`
- `app/news/[slug]/page.tsx`

## Implementation Requirements
1. Simplify `proxy.ts`:
   - Import only `clerkMiddleware` from `@clerk/nextjs/server`.
   - Export `clerkMiddleware()` without route matching or middleware-level authorization.
   - Preserve the existing static-file and API matcher configuration.
2. Protect the news resource in `app/news/[slug]/page.tsx`:
   - Import `auth` from `@clerk/nextjs/server`.
   - Make `NewsDetailPage` async.
   - Call `await auth()` at the beginning of the page.
   - Redirect unauthenticated users through Clerk's `redirectToSignIn()` helper before rendering article data.
3. Do not change the news page UI or article content.

## Security Requirements
- Authentication must be checked inside the Server Component before protected article content is returned.
- Do not rely on client-side checks.
- Do not print, read, commit, or expose Clerk keys.
- Keep the secret key server-only.

## External Remediation Required
1. In Windows Settings, open **Time & language → Date & time**.
2. Enable **Set time automatically** and the correct time zone.
3. Select **Sync now**.
4. Restart `npm run dev` after synchronization.
5. In Clerk Dashboard → API Keys, verify `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in `.env.local` come from the same development instance.
6. Clear localhost Clerk cookies or use a private browser window after fixing time/keys so invalid cached session tokens are removed.

## Acceptance Criteria
- No `createRouteMatcher` deprecation warning.
- Anonymous requests to `/news/<slug>` are redirected to sign-in by the page-level auth check.
- Signed-in users can open `/news/<slug>`.
- `/` remains public.
- No repeated Clerk session refresh loop after clock synchronization and key verification.
- No repeated RSC fallback errors after the session loop is resolved.

## Checks to Run
- `npm run lint`
- `npm run build`
- `w32tm /query /status` after the user synchronizes Windows time

## Exact Manual Test Steps
1. Synchronize Windows time and verify it reports a valid time source instead of `Local CMOS Clock`/unsynchronized.
2. Verify both Clerk keys belong to the same development instance.
3. Stop and restart the dev server.
4. Clear cookies for `localhost:3000` or open an InPrivate window.
5. Visit `/` while signed out; confirm it remains public.
6. Visit `/news/iran-peace-proposal`; confirm redirect to `/sign-in`.
7. Sign in; confirm the requested news page loads without repeated redirects or RSC fetch errors.
8. Confirm the `createRouteMatcher` deprecation warning no longer appears.
