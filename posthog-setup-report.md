# PostHog post-wizard report

The wizard completed a Next.js App Router integration with browser and server SDK initialization, Clerk user identification and logout reset behavior, automatic exception capture, and targeted product and pipeline events. PostHog credentials are read from `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` and `NEXT_PUBLIC_POSTHOG_HOST` in `.env.local`. A live dashboard and five saved insights were also created.

| Event | Description | File |
|---|---|---|
| `login_clicked` | A signed-out visitor clicked the login control in the site header. | `app/components/header-auth.tsx` |
| `article_opened` | An authenticated reader opened a news article and its bias analysis. | `app/news/[slug]/page.tsx` |
| `scrape_run_completed` | An authorized manual scrape run completed with operational outcome counts. | `app/api/scrape/route.ts` |
| `analysis_run_completed` | An authorized article analysis run completed with aggregate outcome and duration metrics. | `app/api/analyze/route.ts` |

## Next steps

We've built insights and a dashboard to monitor user behavior and content pipeline health:

- [Analytics basics dashboard (wizard)](https://us.posthog.com/project/523899/dashboard/1889122)
- [Login to article funnel (wizard)](https://us.posthog.com/project/523899/insights/CdRgnG96)
- [Article opens by bias label (wizard)](https://us.posthog.com/project/523899/insights/4lD8ZYqQ)
- [Pipeline runs by outcome (wizard)](https://us.posthog.com/project/523899/insights/LFa2hVye)
- [Articles inserted per scrape (wizard)](https://us.posthog.com/project/523899/insights/VRwkd4SK)
- [Articles analyzed over time (wizard)](https://us.posthog.com/project/523899/insights/9HxgoCXe)

## Verify before merging

- [ ] Run a full production build and fix any lint or type errors introduced by the generated code. The wizard completed a successful build, but CI should verify the final branch state.
- [ ] Run the test suite — call sites that were rewritten or instrumented may need updated mocks or fixtures.
- [ ] Add `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` and `NEXT_PUBLIC_POSTHOG_HOST` to `.env.example` and any bootstrap scripts so collaborators know what to set.
- [ ] Wire source-map upload with `posthog-cli sourcemap` or the deployment bundler into CI so production browser stack traces de-minify.
- [ ] Confirm the returning-visitor path calls `identify`; the added Clerk synchronization handles page refreshes and should be exercised with a returning authenticated session.
- [ ] Confirm the discovered Supabase, Clerk, and OpenAI data sources are connected when desired by running `npx @posthog/wizard warehouse` to import them into PostHog's data warehouse.

### Agent skill

We've left an agent skill folder in the project. This context can support further agent development in Claude Code using current PostHog integration guidance.
