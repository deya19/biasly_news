# Protect News Routes with Clerk

## Goal
Require authentication for all `/news/*` detail pages while keeping the home page, sign-in page, sign-up page, and other routes public.

## Skills Read
- `clerk`
- `clerk-setup`
- `clerk-nextjs-patterns`
- `AGENTS.md`

## Existing Code Inspected
- `proxy.ts` currently runs `clerkMiddleware()` without protecting routes.
- Clerk authentication, sign-in/sign-up pages, `ClerkProvider`, and header authentication UI are already implemented.

## Decisions or Assumptions
- Use `createRouteMatcher(["/news/(.*)"])` from `@clerk/nextjs/server`.
- Call `await auth.protect()` only when the request matches a news detail route.
- Keep all non-news routes public.
- Use the user-provided static-file and API matchers exactly.

## Files Likely to Change
- `proxy.ts`

## Implementation Requirements
- Import `createRouteMatcher` alongside `clerkMiddleware`.
- Define `isProtectedRoute` for `/news/(.*)`.
- Protect matching requests with `await auth.protect()`.
- Update `config.matcher` to the supplied matcher list.

## Security Requirements
- Enforce authentication at the proxy boundary for every `/news/*` route.
- Do not expose Clerk secret keys or add client-side-only protection.
- Keep `/sign-in` and `/sign-up` publicly accessible to avoid redirect loops.

## Acceptance Criteria
- Anonymous visits to `/news/<slug>` redirect to Clerk sign-in.
- Signed-in users can access `/news/<slug>`.
- `/`, `/sign-in`, and `/sign-up` remain public.
- Static assets continue to bypass the proxy.
- API and tRPC routes continue to pass through Clerk middleware.

## Checks to Run
- `npm run lint`
- `npm run build`

## Exact Manual Test Steps
1. Run `npm run dev` with valid Clerk keys in `.env.local`.
2. Sign out and open a `/news/<slug>` URL; confirm redirect to sign-in.
3. Sign in; confirm access to the requested news detail page.
4. Sign out and open `/`; confirm the home page remains public.
5. Open `/sign-in` and `/sign-up`; confirm both remain publicly accessible.
