# Clerk Authentication Implementation Prompt

## Goal
Add end-to-end Clerk authentication to the **biasly** Next.js app so users can sign in/up and the site header shows a `Sign in` button for anonymous users and a `UserButton` for signed-in users.

## Skills Read
- `clerk` (router)
- `clerk-setup`
- `clerk-nextjs-patterns`
- `AGENTS.md` (product/tech-stack/architecture rules)

## Existing Code Inspected
- `package.json` — Next.js 16.2.10, React 19.2.4, Tailwind CSS v4, no Clerk installed yet.
- `app/layout.tsx` — plain root layout with `Poppins` font and `<body className="min-h-full flex flex-col">{children}</body>`.
- `app/page.tsx` — static home page with article cards; header actions contain a stub `<button className="header-login">Login</button>`.
- `.env.local` exists and is gitignored (cannot be read by tools); user has it open in the IDE.

## Decisions / Assumptions
- Use the **current** Clerk SDK for Next.js App Router (`@clerk/nextjs` v7+ / current).
- Next.js 16 uses `app/proxy.ts` instead of `middleware.ts` (per local docs `01-app/01-getting-started/16-proxy.md` and the `clerk-nextjs-patterns` skill).
- Public-first auth: all pages are public by default. `/sign-in` and `/sign-up` are explicitly public.
- Prebuilt Clerk components are used for sign-in/sign-up pages (fastest, minimal UI work).
- Existing `page.tsx` remains static data; auth state is rendered in a small client header widget.
- No protected routes are required yet, but the proxy/middleware must keep API routes working.

## Files Likely to Change
1. `package.json` — add `@clerk/nextjs` dependency.
2. `.env.local` (manually, not committed) — add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and optional Clerk routing env vars.
3. `app/layout.tsx` — wrap `<body>` children in `<ClerkProvider>`.
4. `app/proxy.ts` — add `clerkMiddleware` with public matcher.
5. `app/sign-in/[[...sign-in]]/page.tsx` — new catch-all route with `<SignIn />`.
6. `app/sign-up/[[...sign-up]]/page.tsx` — new catch-all route with `<SignUp />`.
7. `app/page.tsx` — replace the static login button with a `HeaderAuth` client component using `SignInButton` + `UserButton`.
8. `app/components/header-auth.tsx` — new client component (or inline in `app/page.tsx` as a `'use client'` block). Prefer a new component file for cleanliness.

## Implementation Requirements

### 1. Install package
```bash
npm install @clerk/nextjs
```

### 2. Environment variables
Add to `.env.local` (already open in IDE):
```
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/
NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/
```
User must provide real keys from dashboard.clerk.com or use the Clerk Keyless flow. Do not commit keys.

### 3. Root layout
Update `app/layout.tsx` so `ClerkProvider` is inside `<body>`:
```tsx
import { ClerkProvider } from '@clerk/nextjs'
...
<ClerkProvider>
  <body className="min-h-full flex flex-col">{children}</body>
</ClerkProvider>
```

### 4. Proxy (Next.js 16)
Create `app/proxy.ts`:
```ts
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/proxy'

const isPublicRoute = createRouteMatcher(['/sign-in(.*)', '/sign-up(.*)', '/'])

export default clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) {
    await auth.protect()
  }
})

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
```
Because the whole app is public for now, this mainly ensures sign-in/sign-up routes are public and attaches Clerk session state to API requests.

### 5. Sign-in / sign-up pages
Create `app/sign-in/[[...sign-in]]/page.tsx`:
```tsx
import { SignIn } from '@clerk/nextjs'

export default function SignInPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <SignIn />
    </main>
  )
}
```

Create `app/sign-up/[[...sign-up]]/page.tsx`:
```tsx
import { SignUp } from '@clerk/nextjs'

export default function SignUpPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <SignUp />
    </main>
  )
}
```

### 6. Header auth widget
Create `app/components/header-auth.tsx`:
```tsx
'use client'

import { SignedIn, SignedOut, SignInButton, UserButton } from '@clerk/nextjs'

export function HeaderAuth() {
  return (
    <div className="header-actions">
      <SignedOut>
        <SignInButton>
          <button className="header-login" type="button">Login</button>
        </SignInButton>
      </SignedOut>
      <SignedIn>
        <UserButton />
      </SignedIn>
    </div>
  )
}
```

Update `app/page.tsx`:
- Replace the static `<button className="header-login" type="button">Login</button>` with `<HeaderAuth />`.
- Import `HeaderAuth` from `./components/header-auth`.
- Keep the `Subscribe` button and all other markup exactly as-is.

## Security Requirements
- Never commit `CLERK_SECRET_KEY`.
- Only expose the publishable key (`NEXT_PUBLIC_`) to the client.
- Keep the proxy matcher from exposing static/image assets to Clerk middleware.

## Acceptance Criteria
- [ ] `npm install @clerk/nextjs` completes.
- [ ] `app/layout.tsx` wraps children in `<ClerkProvider>`.
- [ ] `app/proxy.ts` exists and compiles.
- [ ] `/sign-in` and `/sign-up` routes render Clerk prebuilt components.
- [ ] Header shows `Login` when signed out and `UserButton` when signed in.
- [ ] The home page article grid, nav, footer, and styling remain unchanged.

## Checks to Run
- `npm install` (install dependency)
- `npm run build` (catch type / import issues)
- `npm run lint` (catch lint issues; do not block on style-only warnings)

## Manual Test Steps
1. Add real Clerk keys to `.env.local`.
2. Run `npm run dev`.
3. Open `http://localhost:3000`.
4. Confirm header shows **Login**.
5. Click **Login**, get redirected to `/sign-in`, and sign in (or sign up at `/sign-up`).
6. After sign-in, confirm redirect back to `/` and the header shows the **UserButton** avatar menu.
7. Click the avatar and sign out; confirm **Login** reappears.
