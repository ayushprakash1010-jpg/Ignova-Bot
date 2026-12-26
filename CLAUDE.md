# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Ignova Bot is an AI-powered LinkedIn content engine for IGNOVA Consulting. It crawls industry news (RSS, sitemap, and web sources), analyzes it with LLMs, clusters stories and trends, generates LinkedIn drafts, and schedules and publishes them. It is built to run at **$0 cost**: Render Free (API), Vercel (web), Neon Postgres, Upstash Redis, Qdrant Cloud, and the Gemini free tier. Many design choices exist to save Redis commands and to survive Render cold starts. Keep them in mind when changing scheduling or queue code.

Content is organized around six topics (the `ArticleTopic` enum): Manufacturing in India, Industry 4.0, IoT Implementation, Lean Manufacturing, Six Sigma, and Building Leaders.

## Monorepo layout

pnpm workspaces + Turborepo (`pnpm@9`, Node 20):
- `apps/api`: NestJS 10 + Prisma 6.4.1 + BullMQ + Qdrant. Listens on port 4000, global prefix `api/v1`; `/health` is excluded from the prefix.
- `apps/web`: Next.js 16 App Router + React 19 + Tailwind 4 + shadcn/base-ui + NextAuth v5 beta + TanStack Query.
- `packages/shared-types` (`@ignova/shared-types`): shared DTO, domain, and event types and `brand.config.ts`. The web app consumes it through `transpilePackages`. The API consumes the built `dist/`, so run its `build` after changing it.

**Next.js warning** (from `apps/web/AGENTS.md`): this Next.js version has breaking changes compared with your training data. Read the relevant guide in `apps/web/node_modules/next/dist/docs/` before writing web code, and follow deprecation notices.

## Commands

From the repo root:
```bash
pnpm install
docker compose up -d          # Postgres :5432, Redis :6380 (note: not 6379), Qdrant :6333
pnpm dev                      # turbo: api (nest --watch) + web (next dev)
pnpm build | pnpm lint | pnpm test | pnpm type-check   # same steps CI runs
```

API (`cd apps/api`):
```bash
pnpm test                                   # jest unit tests (*.spec.ts under src/)
pnpm test -- src/modules/sources/application/deduplication.engine.spec.ts   # single file
pnpm test -- -t "test name pattern"         # single test
pnpm test:e2e                               # test/*.e2e-spec.ts (needs DB/Redis)
pnpm lint                                   # eslint (pnpm lint:fix repairs)
npx prisma migrate dev --name <name>        # new migration (schema: prisma/schema.prisma)
npx prisma db seed                          # seeds SystemSettings/feature flags, admin user, etc.
node scripts/pipeline-status.js             # inspect pipeline state
```

Env: a single root `.env` (see `.env.example`). The API loads it through `envFilePath: '../../.env'`. A pre-commit hook runs `lint-staged`, which runs prettier on staged `js/ts/tsx` files.

## API architecture

Modules live in `apps/api/src/modules/*`. The larger ones follow a DDD-ish split into `domain/`, `application/` (use cases, processors, crons), `infrastructure/` (repositories, adapters), and `presentation/` (controllers). Cross-cutting code lives in `src/common` (guards, interceptors, SSRF guard, prompt sanitizer, token encryption, settings cache) and `src/infrastructure` (Prisma, BullMQ queues, domain events).

### Content pipeline

The flow combines BullMQ queues (names in `infrastructure/queue/queue.constants.ts`) with in-process domain events (`infrastructure/events/domain-events.registry.ts`, via `@nestjs/event-emitter`):

1. **Discovery**: `CrawlSchedulerService` adds sources to `crawl-queue`. `discovery.worker.ts` uses source adapters (`sources/infrastructure/adapters/{rss,sitemap,web}.adapter.ts`, chosen by `adapter.factory.ts`), the `ArticleExtractorService` (Readability + linkedom), and the `DeduplicationEngine` (URL/hash). New articles go to `analysis-queue`. `AiNewsHunterCron` feeds the same queue directly.
2. **Analysis**: `articles/application/analysis.processor.ts` calls the LLM with the `article-analysis` prompt (topic/pillar, relevance score, infographic data) and gates on the `config.analysis_threshold` SystemSetting. Passing articles go to `embedding-queue`.
3. **Embedding**: `embedding.processor.ts` embeds with Gemini, upserts to Qdrant (which also handles semantic dedup), emits `ARTICLE_EMBEDDED`, and adds the article to `generation-queue`.
4. **Generation**: `content/application/content-generation.processor.ts` writes `ContentDraft`s with topic-specific writer prompts. `DraftQualityService` scores the drafts.
5. **Event-driven paths**: `ARTICLE_EMBEDDED` triggers `story-clustering/cluster.processor.ts`. `CLUSTER_FINALIZED` and `TREND_DETECTED` trigger `cluster-generation.processor.ts` and `trend-generation.processor.ts`. `AnalyticsService` listens on `*.**`.
6. **Publishing**: `scheduler/application/publisher.cron.ts` publishes due `ScheduledPost`s (LinkedIn/Buffer/webhook). `OriginalContentCron` generates evergreen "playbook" posts.

### Scheduling: internal vs. external cron

Every `@Cron` job and the BullMQ repeatable crawl schedule checks `USE_EXTERNAL_CRON === 'true'`. When it is true, the job does nothing, and the work is triggered instead by `POST /api/v1/internal/cron/:job` (`publish | hunter | playbooks | crawl | clusters | trends | summary`) with an `X-Cron-Secret` header. That endpoint returns `202` right away, runs the job asynchronously, and de-duplicates concurrent runs in memory. The callers are cron-job.org (see `CRON_SETUP.md`) or the manual `.github/workflows/cron-triggers.yml`. If you add a scheduled job, add the guard, a case in `internal-cron.controller.ts`, its name in `JOB_NAMES` and a label in `system-status.service.ts`, and run it through `JobRunService`. `DailySummaryCron` (10:00 IST) reports on the others and posts to `HEALTH_SUMMARY_WEBHOOK_URL` when that is set. Render Free blocks SMTP.

### LLM and prompts

- `LlmService` (`modules/llm`) uses Gemini by default. OpenAI is used only when `PREFERRED_LLM_PROVIDER=openai` and a real key is set, and it falls back to Gemini on errors. Embeddings always use Gemini. Playbooks are researched without a search model: `PlaybookResearchService` copies passages from stored articles and Google News results and checks each one against the article. Many sites and Google itself refuse Render at times: `ArticleExtractorService` returns the reason in `failure`, and the research moves on to its other candidates and logs a count per reason. Structured output is validated with **zod** schemas (`generateStructured(prompt, schema)`). Models come from `GEMINI_MODEL_FAST` / `GEMINI_MODEL_SMART`.
- Prompts are versioned TS template functions in `modules/prompts/templates/**`, registered by key in `prompts/infrastructure/prompt-registry.ts`. To add or modify a prompt, add a new version file and register it there. Run untrusted article text through `common/utils/prompt-sanitizer.ts`.

### Runtime config and conventions

- Feature flags and tunable thresholds are `SystemSetting` rows (for example `feature.semantic_dedup`, `config.analysis_threshold`), seeded in `prisma/seed.ts`. They are read through `SettingsCacheService`, an in-process cache with a 5-minute TTL that assumes a single instance.
- Global `ValidationPipe` has `whitelist` and `forbidNonWhitelisted`, so DTOs must declare every accepted field with class-validator decorators. `common/dto/request-dtos.spec.ts` fails when an endpoint takes a body or query without a DTO.
- `ResponseTransformInterceptor` wraps responses as `{ data, ... }`. Paginated responses that already have `{ data, meta }` pass through unchanged. On the web side, the axios response interceptor already returns `response.data`, which is that envelope, so callers read `.data` from it once.
- Auth: JWT access/refresh via Passport, with `JwtAuthGuard` + `RolesGuard` and the `@CurrentUser()` / `@Roles()` decorators. Revoked tokens are stored in the DB. OAuth tokens (LinkedIn) are encrypted at rest with `OAUTH_TOKEN_ENCRYPTION_KEY` (`common/encryption`).
- Text from feeds and pages goes through `common/utils/decode-entities.ts` where it enters, so titles are stored without codes such as `&#039;`. `HtmlCodeCleanupService` corrects older rows at startup.
- Outbound reads of user-supplied URLs, feeds and article pages must use `SsrfGuardService.fetch`, which also checks every redirect.
- CORS (`common/http/cors.ts`) allows the web app, `FRONTEND_URL`, localhost:3000 and the comma-separated `CORS_ORIGINS`.
- Bull Board is mounted at `/admin/queues` behind basic auth.

## Web architecture

- `/dashboard/*` pages (articles, content, clusters, trends, calendar, sources, analytics, settings) are client pages that call the API through `src/lib/api/api-client.ts`. That is an axios client that attaches the NextAuth session `accessToken`, cached for 60s.
- `/dashboard/today` is the editors' main screen: `GET /content/today` returns the best drafts of each topic. Its one-key shortcuts go through `lib/review-shortcuts.ts`, which ignores typing areas and open dialogs. Rejecting stores a reason (`REJECT_REASONS` in `@ignova/shared-types`), and `RejectLessonsService` passes the writing-related ones to the writer prompts.
- Load data with `useApiGet` and show `LoadError` when it fails, never zeros or an empty list. Colored text and buttons with white text use the 700 shades (`bg-orange-700`): the 600 shades fail WCAG AA contrast.
- `auth.ts` (root of `apps/web`) supports NextAuth Credentials, which calls the Nest `/auth/login` + `/auth/me`, and LinkedIn OAuth. `src/middleware.ts` protects `/dashboard/*` and renews the session token. The image routes under `api/` check the login themselves (`src/lib/auth/with-login.ts`).
- Visual asset generation runs in Next route handlers: `api/og`, `api/generate-carousel` (Satori + `pdf-lib` PDF), `api/generate-infographic`, `api/generate-image`, and `api/upload` (Vercel Blob). Brand styling for these comes from `@ignova/shared-types` `brand.config.ts`.
