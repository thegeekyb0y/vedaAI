# VedaAI

AI exam-paper generator for teachers. One Next.js 16 application, one Postgres database, one Vercel deployment.

> **Status: Phase 4 complete + Source Library.** Papers are now built from a workspace source library with per-section passage retrieval and page citations. Production hardening is in place: nonce-based CSP and security headers, structured JSON logs with correlated request IDs, Postgres/Upstash health probes, Playwright + axe-core browser E2E, and chaos/concurrency verification. See [`DEPLOYMENT.md`](./DEPLOYMENT.md) for the Vercel + Neon checklist.

---

## Stack

| Layer | Technology |
|---|---|
| App | Next.js 16.5 App Router (Node runtime) |
| Auth | Better Auth 1.7 + Drizzle adapter, organization plugin |
| Database | Neon Postgres + Drizzle ORM (`postgres` driver, pooled) |
| Tenancy | `organization` / `member` tables, session `activeOrganizationId`, RLS |
| Rate limits | Upstash Ratelimit (sliding window) + in-memory dev fallback |
| AI | Groq `llama-3.3-70b-versatile`, streamed per section |
| Streaming | SSE (POST stream + replayable GET stream) |
| Sources | Workspace library, browser extraction, chunking, Postgres full-text + trigram retrieval |
| Grounding | Per-section passage retrieval with page citations stored on each section |
| Blueprints | Workspace-scoped sections, marks, Bloom distribution + starter templates |
| Editor | Live preview, inline edit/reorder, immutable version saves, single-question regeneration |
| Question bank | Workspace-scoped, pg_trgm search, save-and-insert flows |
| PDF | PDFKit; student paper vs answer key + marking scheme, preview drawer |
| Security | Nonce CSP via `proxy.ts`, HSTS, nosniff, Referrer/Permissions policies |
| Observability | Single-line JSON logs with `x-request-id`, structured error events |
| Testing | Playwright + `@axe-core/playwright`, chaos/concurrency script |
| Deploy | Vercel (single project) |

---

## Architecture

```
Browser
  ├─ /sign-in, /sign-up            Better Auth email/password or Google
  ├─ /api/auth/[...all]            Better Auth handler (IP rate limited)
  ├─ /api/workspaces               list / create workspaces
  ├─ /api/workspaces/switch        verify membership, update active session org
  │
  ├─ /api/sources                  upload/list/delete source documents
  ├─ /api/blueprints               workspace-scoped blueprint CRUD
  ├─ /api/question-bank            search / save / delete reusable questions
  ├─ /api/assignments              auth → workspace scope → RLS transaction
  ├─ /api/assignments/:id (PATCH)  versioned inline edit + reorder
  ├─ /api/assignments/:id/generate auth → burst+daily limit → SSE generation
  ├─ /api/assignments/:id/questions/:qid/regenerate  single-question rewrite
  ├─ /api/runs/:id/events          auth → workspace-scoped replay stream
  ├─ /api/assignments/:id/pdf      auth → IP+workspace limit → student/key PDF
  └─ /api/credits                  per-workspace balance

Postgres
  user · session · account · verification
  organization · member · invitation
  papers · paper_versions · generation_runs · run_events
  blueprints · blueprint_sections · question_bank
  source_documents · source_chunks · assignment_sources
  credit_accounts · credit_ledger
```

### Request lifecycle

1. **Sign up** creates a Better Auth user, then a transaction provisions a personal workspace, owner membership, and the `INITIAL_CREDITS` grant. The `requireAuth` path re-runs provisioning idempotently if the signup hook was interrupted.
2. Every API request resolves the session, repairs the active workspace if needed, verifies membership, and returns `401`/`403` before touching tenant data.
3. Every tenant query runs inside `withWorkspaceTx`, which sets `app.workspace_id` transaction-locally before any SQL. RLS policies fail closed when the setting is absent.
4. Generation claims a run with a lease, streams Groq section-by-section, validates strict JSON/Zod, and persists each section. Credits are reserved up front and refunded on any failure.
5. Workspace switching updates the session's `activeOrganizationId`; all repository queries re-scope on the next request.
6. Every edit or single-question regeneration inserts a new immutable `paper_versions` row, recomputes section/paper totals server-side, and swaps `latest_version_id` in one transaction. `expectedVersion` provides optimistic concurrency.
7. Blueprint sections carry Bloom distributions into the generation prompt; the question bank stores structured options, answers, rubrics, difficulty, and Bloom tags for reuse across papers.
8. For every generated section, the retrieval service ranks the selected source chunks with Postgres full-text search and a trigram/substring fallback, injects the best passages into the prompt, and stores the cited document/page references on the section.

---

## Authentication

- `/api/auth/[...all]` is mounted through `getAuth().handler`.
- Email/password is always enabled (minimum 8 characters).
- Google is enabled only when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; otherwise the button is hidden.
- Sessions are database-backed; cookie caching is disabled so workspace switches are immediate.
- `BETTER_AUTH_SECRET` must be at least 32 characters.

### Personal workspace provisioning

`provisionPersonalWorkspace` runs in a transaction under a per-user advisory lock:

1. Reuses the user's first membership if one exists.
2. Creates an `organization` + owner `member`.
3. Sets `app.workspace_id` to the new organization.
4. Creates `credit_accounts` with `INITIAL_CREDITS` and the grant ledger row.

---

## Sources & retrieval

- `/sources` is a workspace library. Upload PDF, TXT, or Markdown; text is extracted in the browser and only the extracted pages are sent to the API.
- `POST /api/sources` chunks pages into roughly 1,200-character passages, stores them in `source_documents` / `source_chunks`, and builds a generated `tsvector`.
- The assignment wizard is **Sources → Question plan → Paper details**. Selected sources are linked through `assignment_sources`.
- During generation, each section runs a hybrid retrieval query: Postgres full-text ranking, a substring fallback, then one representative passage per source if nothing matches. Up to ~7,000 characters of passages are injected into the prompt.
- Retrieved document/page references are stored on the section as `sourceRefs` and shown in the editor. Student and answer-key PDFs do not include internal source citations.
- Original files are not stored. Deleting a source cascades its chunks and assignment links, but already-generated papers keep their content and citations.

## Row-Level Security

Migrations `0002`, `0004`, and `0005` enable and force RLS on every tenant table:

`papers`, `paper_versions`, `generation_runs`, `run_events`, `credit_accounts`, `credit_ledger`, `blueprints`, `blueprint_sections`, `question_bank`, `source_documents`, `source_chunks`, `assignment_sources`.

Policies compare `workspace_id` with:

```sql
nullif(current_setting('app.workspace_id', true), '')::uuid
```

`run_events` is scoped through its parent `generation_runs` row. With no setting, the predicate is `NULL`, so no rows are visible or writable.

### Use a least-privilege runtime role

Neon's default owner role joins `neon_superuser` and **bypasses RLS**. Create a separate runtime role and use its connection string for `DATABASE_URL`:

```sql
CREATE ROLE vedaai_app LOGIN PASSWORD '<strong-password>' NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO vedaai_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO vedaai_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO vedaai_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vedaai_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO vedaai_app;
```

Re-run the grants (or rely on the default privileges above) after every migration that adds tables.

Use the owner connection string only for migrations (`MIGRATION_DATABASE_URL`). The app role remains subject to RLS; the owner does not. Application-level workspace scoping is still mandatory and is enforced in every repository call.

---

## Rate limiting

| Surface | Limit |
|---|---|
| `/api/auth/**` | 20 requests / 60s per IP |
| `POST /api/assignments` | 20 / hour per workspace |
| `POST /api/assignments/:id/generate` | 5 / 60s per workspace, 100 / day per workspace, 20 / 60s per IP |
| `GET /api/assignments/:id/pdf` | 60 / 60s per workspace, 30 / 60s per IP |

Failures return `429` with `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`. If Upstash is not configured on a Vercel production deployment, requests fail closed with `503 RATE_LIMIT_UNAVAILABLE`; local development uses an in-memory limiter. A transient Upstash error also fails closed in production and falls back to memory locally.

## Security headers & CSP

`src/proxy.ts` adds a per-request nonce and a strict CSP:

- `script-src 'self' 'nonce-…' 'strict-dynamic'` (Next applies the nonce to framework and page scripts).
- `style-src 'self' 'unsafe-inline'` for editor progress styles, anchors, and Next/font.
- `worker-src 'self' blob:` for the `pdfjs-dist` extraction worker.
- `img-src` allows Google profile images; `connect-src` allows Groq/Upstash/Google OAuth.
- `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action` limited to self + Google.
- `next.config.ts` adds `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Frame-Options`, and COOP.
- CSP nonces require dynamic rendering, so the root layout is `force-dynamic`.

Request bodies are streamed with a **512 KB** cap (auth: 32 KB) and a 15s read deadline; oversized payloads return `413 PAYLOAD_TOO_LARGE`, invalid JSON `400`, and rate limits `429`.

## Observability & health

- Every response carries `x-request-id`; proxy access logs, API errors, generation start/section/complete/failure, credit reserve/complete/refund, and health checks emit single-line JSON.
- Sensitive fields (`syllabus`, `prompt`, `raw`, `token`, `password`, `cookie`, `authorization`, API keys) are redacted before serialization.
- `/api/health` probes Postgres with a 2.5s deadline and Upstash with a 2s deadline. It returns `{status, checks:{database,rateLimit}, timestamp, requestId}` and never exposes connection strings. Postgres failure (or missing Upstash in production) returns `503`.

## Browser E2E, mobile & accessibility

`npm run e2e` drives the production build with Chromium. It requires a migrated Postgres, `DATABASE_URL`, and `BETTER_AUTH_SECRET`; the Playwright `webServer` starts the app on `:3100` with `AI_MOCK_MODE=true`. Run `npm run build` first (or set `PLAYWRIGHT_BASE_URL` to an already-running server). One-time browser install: `npx playwright install chromium`.

- Desktop 1440×900: sign up → blueprint template → streaming generation → inline edit/save → save-to-bank + insert → preview student/answer-key PDFs (with real downloads).
- Mobile 390×844: the same flow plus zero horizontal overflow and a check that every visible `button`/`input`/`select`/`textarea` is at least 44×44.
- Drawers trap focus, reclaim escaped focus, and close on Escape.
- `@axe-core/playwright` scans `/sign-in`, `/blueprints`, `/assignments/create`, and the editor with WCAG 2.1 A/AA tags and requires zero violations.
- The creation flow uploads a generated PDF into the Source Library, waits for indexing, selects it, and verifies retrieval citations in the editor while exercising the `pdfjs-dist` worker under CSP.

## Chaos & concurrency

`npm run verify:phase4` checks:

- Concurrent `PATCH /api/assignments/[id]` with the same `expectedVersion` → one `200`, one `409`.
- Double-click single-question regeneration → one `200`, one `409`, only the target changes.
- Client abort mid-SSE → the run reaches a terminal state, releases its lease, persists one version, and completes the credit reservation.
- Oversized JSON → `413 PAYLOAD_TOO_LARGE`.
- CSP/security headers, correlated request IDs, health connectivity, and RLS fail-closed behavior.

Production rollout steps, Neon role SQL, env vars per environment, and Google redirect URIs live in [`DEPLOYMENT.md`](./DEPLOYMENT.md).

---

## Local setup

Requirements: Node.js **>= 20.9**, Neon Postgres, Groq API key. Upstash is optional locally.

```bash
npm install
cp .env.example .env.local      # PowerShell: Copy-Item .env.example .env.local
```

Fill in:

```dotenv
DATABASE_URL=postgres://vedaai_app:...@host/db?sslmode=require
MIGRATION_DATABASE_URL=postgres://owner:...@host/db?sslmode=require
GROQ_API_KEY=gsk_...
BETTER_AUTH_SECRET=<openssl rand -base64 32>
BETTER_AUTH_URL=http://localhost:3000
```

Then:

```bash
npm run db:migrate
npm run dev
```

Open `http://localhost:3000`, create an account, and you land in a provisioned workspace.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Runtime connection (least-privilege role; RLS applies) |
| `MIGRATION_DATABASE_URL` | migrations | Owner connection used by Drizzle Kit |
| `GROQ_API_KEY` | yes | Groq inference key |
| `GROQ_MODEL` | no | Defaults to `llama-3.3-70b-versatile` |
| `BETTER_AUTH_SECRET` | yes | Session signing secret, min 32 chars |
| `BETTER_AUTH_URL` | yes | Public app URL (e.g. `https://vedaai.app`) |
| `TRUSTED_ORIGINS` | no | Extra comma-separated origins |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | no | Enables Google OAuth |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | prod | Distributed rate limiting |
| `INITIAL_CREDITS` | no | Credits granted per new workspace (default `50`) |
| `CREDIT_COST` | no | Credits per generation (default `1`) |
| `GENERATE_DAILY_LIMIT` | no | Generations per workspace per day (default `100`) |
| `AI_MOCK_MODE` | test only | Deterministic AI provider for E2E/chaos; never enable in production |
| `AI_MOCK_DELAY_MS` | test only | Per-chunk delay for streaming/disconnect tests (default `0`) |

### Scripts

| Script | Action |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:generate` | Generate a Drizzle migration |
| `npm run db:migrate` | Apply migrations with `MIGRATION_DATABASE_URL` |
| `npm run db:push` | Push schema directly (prototypes only) |
| `npm run db:studio` | Drizzle Studio |
| `npm run verify:phase2` | Cross-tenant + RLS + rate-limit integration suite |
| `npm run verify:phase3` | Blueprint, edit/version, question-bank, single-question regen suite |
| `npm run verify:phase4` | CSP/health/concurrency/SSE-disconnect chaos suite |
| `npm run e2e` | Playwright desktop, mobile, and axe-core WCAG suite |
| `npm run e2e:headed` | Playwright with a visible browser |

---

## API

| Method | Route | Access |
|---|---|---|
| `*` | `/api/auth/[...all]` | Public, IP rate limited |
| `GET` | `/api/workspaces` | Session |
| `POST` | `/api/workspaces` | Session |
| `POST` | `/api/workspaces/switch` | Session + membership |
| `GET` | `/api/assignments` | Session, workspace-scoped |
| `POST` | `/api/assignments` | Session, credit reservation |
| `GET` | `/api/assignments/:id` | Owner workspace only |
| `PATCH` | `/api/assignments/:id` | Owner workspace; versioned content save |
| `DELETE` | `/api/assignments/:id` | Owner workspace only |
| `POST` | `/api/assignments/:id/regenerate` | Owner workspace only |
| `POST` | `/api/assignments/:id/generate` | Owner workspace, burst + daily limits |
| `POST` | `/api/assignments/:id/questions/:qid/regenerate` | Owner workspace, 10/min + daily limit |
| `GET` | `/api/runs/:id/events` | Owner workspace only |
| `GET` | `/api/assignments/:id/pdf` | Owner workspace, IP limit |
| `GET` | `/api/sources` | Session, workspace-scoped library / search |
| `POST` | `/api/sources` | Session, source write limit |
| `GET` | `/api/sources/:id` | Owner workspace only |
| `DELETE` | `/api/sources/:id` | Owner workspace, source write limit |
| `GET` | `/api/blueprints` | Session, workspace-scoped |
| `POST` | `/api/blueprints` | Session, workspace-scoped |
| `GET` | `/api/blueprints/:id` | Owner workspace only |
| `PATCH` | `/api/blueprints/:id` | Owner workspace only |
| `DELETE` | `/api/blueprints/:id` | Owner workspace only |
| `GET` | `/api/question-bank` | Session, workspace-scoped search |
| `POST` | `/api/question-bank` | Session, workspace-scoped |
| `DELETE` | `/api/question-bank/:id` | Owner workspace only |
| `GET` | `/api/credits` | Session, active workspace |
| `GET` | `/api/health` | Public liveness probe |

Unauthenticated requests return `401`. Cross-workspace resource access returns `404` so existence is not leaked.

---

## Verification

`npm run verify:phase2` against a running app and database. It confirms:

- unauthenticated list/generate/PDF return `401`;
- two users' assignments are mutually invisible for read, regenerate, generate, event stream, and PDF;
- the student PDF is smaller than the answer-key PDF and the key is never in the student variant;
- direct DB access without `app.workspace_id` returns zero rows, and with the setting returns only matching rows;
- workspace creation, switching, and re-scoping work;
- the generation burst limit returns `429` with all four rate-limit headers;
- the Google button is hidden when OAuth env vars are absent.

Last run: **37/37 checks passed** on a local Postgres 16 instance with a `NOBYPASSRLS` app role.

To run it yourself, start the app and provide both database URLs:

```bash
BASE_URL=http://localhost:3000 \
VERIFY_DATABASE_URL="<owner connection string>" \
VERIFY_APP_DATABASE_URL="<app-role connection string>" \
npm run verify:phase2
```

### Phase 3 suite

`npm run verify:phase3` (with `AI_MOCK_MODE=true` on the server) confirms:

- blueprints are created/listed/updated and are invisible across workspaces;
- inline edits create `paper_versions` v2 with recalculated totals and preserve non-target questions;
- bank questions are isolated per workspace and can be inserted into another paper as a new version;
- single-question regeneration changes only the target question, keeps marks/totals, and is rate limited with `Retry-After` / `X-RateLimit-*`;
- student vs answer-key PDF separation still holds;
- RLS fails closed for `blueprints` and `question_bank` without a workspace context.

Last run: **36/36 checks passed** on the same Postgres 16 + `NOBYPASSRLS` setup.

### Phase 4 suite

`npx playwright test` against the production build:

- **3/3 passed**: desktop flow, mobile 390×844 layout/touch targets, and axe-core WCAG 2.1 AA across `/sign-in`, `/blueprints`, `/assignments/create`, and `/assignments/[id]`.
- Mobile checks enforce `document.documentElement.scrollWidth <= window.innerWidth` and every visible button/input/select/textarea at ≥44×44 CSS px.
- Drawer focus trap + Escape dismissal pass.
- The flow uploads a real PDF into the source library, indexes it, retrieves passages, and exercises the `pdfjs-dist` worker under the CSP.

`npm run verify:phase4`:

- **20/20 passed**: CSP nonce/worker/object directives, security headers, request IDs, health DB probe without leaked connection strings, concurrent PATCH 409, double-click regeneration 409, 413 payload cap, SSE disconnect terminal cleanup, ledger completion, and RLS fail-closed.

Both suites ran against the same local Postgres 16 instance with the `vedaai_app` `NOBYPASSRLS` role; the container was removed afterward.

---

## Phase 4 security posture

- Better Auth sessions, org membership checks, and workspace-scoped repositories.
- RLS on all nine tenant tables (papers, versions, runs, events, credits, blueprints, blueprint sections, question bank), forced and fail-closed.
- Nonce-based CSP with `strict-dynamic`; HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP, and frame denial.
- Zod validation on every request, 512 KB body caps, 15s body deadlines, and strict AI output schemas (no `jsonrepair`).
- Versioned edits with optimistic concurrency (`expectedVersion`) and server-side total recalculation.
- Atomic credit reservation with refund-on-failure; terminal cleanup verified after client disconnect.
- Auth, generation, creation, PDF, edit, blueprint, bank, and single-question regeneration limits with standard headers.
- Answer keys and marking schemes only in the explicit answer-key PDF variant.
- Structured JSON logs redact syllabus/prompt/token/cookie fields; health never exposes connection strings.
- Public liveness probe does not touch tenant tables.

All four phases are complete. Ongoing product work (not launch blockers): email verification/invitations, billing/SCIM, and larger-scale load testing.
