# VedaAI → Single-Deployment Vercel SaaS — Migration Audit

**Date:** 2026-12-04
**Repository:** `C:\Users\Dell\vedaai`
**Mode:** Read-only audit (no application source modified)
**Method:** Five parallel specialist subagents + independent verification of every Critical claim
**Companion skills installed:** `frontend-ui-engineering`, `security-and-hardening`, `performance-optimization`, `accessibility-engineering`, `api-and-interface-design`, `planning-and-task-breakdown`, `deprecation-and-migration`, `observability-and-instrumentation` (plus existing `superpowers` and `code-review-and-quality`)

> **Implementation status (2026-12-04):** Pre-Phase 1 through **Phase 4 are complete**. Phase 2 added Better Auth, organization-scoped workspaces, Postgres RLS, Upstash rate limiting, and the authenticated UI. Phase 3 added workspace blueprints, the streaming editor with versioned edits/single-question regeneration, the question bank, and the dual-PDF preview drawer. Phase 4 adds nonce-based CSP and security headers, structured logging with request IDs, Postgres/Upstash health probes, Playwright + axe-core browser E2E, mobile layout/touch-target checks, and chaos/concurrency verification. Production rollout is documented in `DEPLOYMENT.md`.

---

## 0. Executive summary

The repository is a **two-process demo**, not a deployable SaaS. It compiles, but it has no authentication, no tenant model, no quota, no durable job state, and an architecture (BullMQ worker + long-lived Redis + Socket.IO + PDFKit-on-Express) that **cannot run as a single Vercel deployment**.

| Verdict | Detail |
|---|---|
| **Build** | Backend and frontend both typecheck and build cleanly. |
| **Lint** | Frontend fails with 1 error (`react-hooks/set-state-in-effect`) + 6 warnings. |
| **Security** | **0/9 endpoints authenticated.** Every paper is readable, deletable, and downloadable by anyone. IDOR on every `:id` route. |
| **Dependencies** | 23 production advisories: **3 critical** (`next`, `mongoose`, `proxy-addr`) + 18 high. |
| **Correctness** | Regenerate destroys the last good paper before generation starts; the failed handler fires on every retry; truncated JSON can be "repaired" into a `done` paper. |
| **Product** | The uploaded syllabus is **never sent to the model** (`fileUrl` is stored but unused). The student PDF **always contains the answer key**. |
| **Scale** | Every list query is an unbounded full-collection scan with an in-memory sort. |

**Recommended target:** one Next.js 16 App Router app at the repo root, Neon Postgres + Neon Auth (Better Auth), Vercel Blob direct uploads, Upstash rate limiting, per-section SSE generation with a durable run record, and client-rendered dual PDFs. Delete Express, BullMQ, ioredis, Socket.IO, Cloudinary, Railway, and the split lockfiles.

**Nothing should be exposed publicly until Phase 1 (auth/tenancy is Phase 2, but the legacy endpoints must be gated or the app kept private until then).**

---

## 1. Local setup status & baseline health

### 1.1 Toolchain

| Item | Value |
|---|---|
| OS / shell | Windows, PowerShell |
| Node | v24.18.0 |
| npm | 12.0.2 |
| Package manager | **npm** — repo ships `package-lock.json` in root, `backend/`, and `frontend/`; no `pnpm-lock.yaml` or workspace config |
| Node engine | `backend/package.json` declares `>=20.x`; Next 16 requires `>=20.9` |

> The repo is **not** a workspace. The root `package.json` contains only `@vercel/analytics`, so there is no single install/build entrypoint. This is also why Next reported: *"We detected multiple lockfiles and selected the directory of `C:\Users\Dell\vedaai\package-lock.json` as the root directory."*

### 1.2 Installs performed

| Location | Packages | Result |
|---|---|---|
| `backend/` | 236 | ✅ installed |
| `frontend/` | 380 | ✅ installed |
| root | 0 application deps | — |

Two install scripts were blocked by npm's default `allowScripts` policy: `sharp` (frontend) and `unrs-resolver` (frontend), plus `msgpackr-extract` (backend). The build still succeeded, but image optimization and some ESLint resolver paths may fall back to slower implementations. Approve explicitly if needed.

### 1.3 Environment scaffold

Created **without overwriting any existing secret** (none existed):

| File | Status | Contents |
|---|---|---|
| `backend/.env` | created | `PORT=4000`, `CLIENT_URL=http://localhost:3000`, empty `MONGO_URI`, `REDIS_URL`, `GROQ_API_KEY`, `CLOUDINARY_*` |
| `frontend/.env.local` | created | `NEXT_PUBLIC_API_URL=http://localhost:4000` |

Required-but-missing values (application cannot execute a real generation until supplied):

| Variable | Consumer | Notes |
|---|---|---|
| `MONGO_URI` | `backend/src/config/db.ts:6` | Atlas or local MongoDB |
| `REDIS_URL` | `backend/src/config/redis.ts:4` | BullMQ broker |
| `GROQ_API_KEY` | `backend/src/services/ai.service.ts:141` | Llama 3.3 70B |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | `backend/src/routes/upload.route.ts:8` | **Missing from `.env.example`** while required by `env.ts:12-14` → boot exits immediately |
| `NEXT_PUBLIC_API_URL` | `frontend/src/lib/api.ts:9` | Points at `:4000` |

### 1.4 Baseline checks (before any source change)

| Check | Command | Result |
|---|---|---|
| Backend typecheck | `npx tsc --noEmit` | ✅ exit 0 |
| Backend build | `npm run build` | ✅ exit 0 |
| Frontend typecheck | `npx tsc --noEmit` | ✅ exit 0 |
| Frontend lint | `npm run lint` | ❌ **exit 1** — 1 error, 6 warnings |
| Frontend build | `npm run build` | ✅ exit 0 — 9 routes, 8.2 s compile, 5.1 s TS |

**Lint error (blocks CI):**

```
frontend/src/app/assignments/[id]/page.tsx:45:7
react-hooks/set-state-in-effect — Calling setState synchronously within an effect
```

**Warnings:** missing `localAssignment` dependency at `[id]/page.tsx:110`; unused `ArrowLeft` (`create/page.tsx:5`), `refreshing` (`assignments/page.tsx:26`), `Eye`/`Trash2` (`AssignmentCard.tsx:4`), `title` (`ComingSoon.tsx:8` — causes every placeholder page to render "Coming Soon" instead of its actual name).

**Bundle weight (uncompressed first-load JS from `.next/diagnostics/route-bundle-stats.json`):** 562 KB shell, 639 KB `/assignments`, 681 KB detail, **971 KB `/assignments/create`**.

### 1.5 Dependency advisories (production only)

| Workspace | Critical | High | Moderate | Total |
|---|---|---|---|---|
| `frontend` | 1 (`next` 9.3.4-canary.0 → **16.4.4**) | 11 | 1 | 13 |
| `backend` | 2 (`mongoose` 9.0.0–9.12.1, `proxy-addr` 1.1.0–2.0.7) | 7 | 1 | 10 |

Notable vulnerable packages: `next@16.2.6`, `axios@1.16.1`, `mongoose@9.6.2`, `multer@2.1.1`, `socket.io`/`engine.io`/`ws`, `zod@4.4.3`, `sharp`, `postcss`, `nanoid`, `form-data`.

> **Upgrade `next` before adding any auth middleware.** Advisory ranges for Next 16 include middleware/proxy bypass issues. Confirm with `npm audit` that the chosen version reports zero critical advisories — do not assume a patch level from memory.

### 1.6 Skills installed this session

| Skill | Source | Location |
|---|---|---|
| `frontend-ui-engineering` | `addyosmani/agent-skills` | `.agents/skills/` |
| `security-and-hardening` | `addyosmani/agent-skills` | `.agents/skills/` |
| `performance-optimization` | `addyosmani/agent-skills` | `.agents/skills/` |
| `accessibility-engineering` | `addyosmani/agent-skills` | `.agents/skills/` |
| `api-and-interface-design` | `addyosmani/agent-skills` | `.agents/skills/` |
| `planning-and-task-breakdown` | `addyosmani/agent-skills` | `.agents/skills/` |
| `deprecation-and-migration` | `addyosmani/agent-skills` | `.agents/skills/` |
| `observability-and-instrumentation` | `addyosmani/agent-skills` | `.agents/skills/` |

`superpowers` (15 skills) and `code-review-and-quality` were already present. Note: the prompt's `addyosmani/frontend-ui-engineering` URL does not exist; the skill lives in `addyosmani/agent-skills`.

### 1.7 Baseline caveats

- The app **cannot run end-to-end locally** without Mongo/Redis/Groq/Cloudinary credentials. Build success is not runtime success.
- There is no `.vercel` link, no Vercel project, and root `vercel.json` is `{}`.
- No tests exist in either workspace (no test runner configured).
- `backend/.env.example` is incomplete relative to the Zod schema; this alone causes a hard exit on boot.

---

## 2. Complete system map

### 2.1 Current architecture (two deployments)

```
Browser (Next.js 16.2.6, all pages "use client")
  │
  ├─ axios  NEXT_PUBLIC_API_URL ──────────────► Express 5 (:4000, Railway)
  │                                                ├─ /api/assignments  (Mongo)
  │                                                ├─ /api/upload       (Multer → Cloudinary)
  │                                                ├─ /api/*.pdf       (PDFKit → res)
  │                                                └─ enqueue BullMQ ──► Redis
  │                                                                        │
  ├─ socket.io-client (websocket only) ◄────────── Socket.IO ◄─────────────┤
  │                                                                        ▼
  └─ 4-second polling (safety net) ◄────────────── Mongoose ◄──── BullMQ Worker (:concurrency 2)
                                                                        │
                                                                        ▼
                                                                   Groq API (Llama 3.3 70B)
```

### 2.2 Request flow with file references

| Step | What happens | Where |
|---|---|---|
| 1. Create form | StepOne collects question types/marks/file; StepTwo collects school/subject/class; POST | `frontend/src/components/assignments/StepOne.tsx`, `StepTwo.tsx`, `create/page.tsx:36-53` |
| 2. Upload (optional) | Multipart → Multer memory storage → Cloudinary `upload_stream` → returns `fileUrl` | `upload.route.ts:15-51` |
| 3. Create | Insert assignment (`status: pending`), then enqueue job; response 201 | `routes/assignment.route.ts:20-31` |
| 4. Queue | BullMQ job, 3 attempts, exponential backoff from 1 s | `queues/assignmentQueue.ts:4-16` |
| 5. Worker | Sets `processing` + socket emit → `generatePaper` → saves `done` + `result` → socket emit | `queues/assignmentWorker.ts:10-23` |
| 6. AI | Prompt builder, `max_tokens: 4000`, `response_format: json_object`, `jsonrepair` fallback, Zod parse | `services/ai.service.ts:69-165` |
| 7. Status | Socket room `join(assignmentId)`; client also polls every 4 s | `index.ts:32-36`; `useAssignmentSocket.ts:21-40`; `[id]/page.tsx:92-110` |
| 8. PDF | `findById` → PDFKit A4 stream → header, sections, **unconditional answer-key page** | `pdf.route.ts:41-276`, key at `:246` |
| 9. Delete/regenerate | Unconditional delete / reset to `pending` + requeue | `routes/assignment.route.ts:54-91` |

### 2.3 Why the current design cannot ship on Vercel

| Constraint | Current code | Consequence |
|---|---|---|
| Functions are request-scoped; no long-lived worker | `assignmentWorker.ts` + `RUN_ASSIGNMENT_WORKER` | Worker never runs or is killed at freeze; jobs stall in `pending` forever |
| No persistent inbound WebSockets | Socket.IO server + `transports: ["websocket"]` | Connections drop; school proxies often block WS entirely |
| Request body limit **4.5 MB** | Multer accepts **10 MB** (`upload.route.ts:17`) | 4.5–10 MB uploads fail before the route executes |
| Ephemeral filesystem | PDFKit streams (OK), Multer memory (OK) | No issue today, but no durable temp storage |
| Serverless DB connections | Mongoose connects at boot, `process.exit(1)` on failure, default pool 100 | Connection storms across instances; no cached client |
| `after()` / `waitUntil` are response-bounded | No equivalent today | Cannot assume a detached "worker" continues after the response |
| Build root | Root is not a Next app; empty `vercel.json` | Deploy would build the wrong directory or nothing |

### 2.4 Target architecture (single deployment)

```
Browser (Next.js 16 App Router)
  ├─ POST /api/assignments            → Zod + auth + rate limit → Postgres
  ├─ POST /api/assignments/:id/generate → SSE: per-section Groq calls, persist each section
  ├─ GET  /api/runs/:id/events        → SSE replay (Last-Event-ID) + snapshot
  ├─ POST /api/upload                 → Vercel Blob client token (bytes never hit a Function)
  ├─ @react-pdf/renderer (lazy)       → student.pdf | answer-key.pdf
  └─ Upstash Ratelimit (REST)         → abuse prevention only, never correctness
```

| Route | Methods | Runtime | maxDuration | Purpose |
|---|---|---|---|---|
| `/api/assignments` | GET, POST | `nodejs` | 30 / 60 | Cursor list; create + idempotency key + quota |
| `/api/assignments/[id]` | GET, DELETE | `nodejs` | 30 | Tenant-scoped read; soft delete + Blob cleanup |
| `/api/assignments/[id]/generate` | POST | `nodejs` | **300** | SSE; atomic lease; per-section generation |
| `/api/runs/[id]/events` | GET | `nodejs` | 300 | SSE resume via `Last-Event-ID`; snapshot on connect |
| `/api/assignments/[id]/pdf` | GET | `nodejs` | 60 | **Phase 1 only**, port PDFKit; removed in Phase 3 |
| `/api/upload` | POST | `nodejs` | 30 | Blob `handleUpload` token only |
| `/api/health` | GET | `nodejs` | 10 | Liveness + DB ping |

**Generation decision — inline SSE with a durable run record:**

- `after()` runs after the response and still consumes the route's max duration, so it cannot stream to the client and adds no durability on its own.
- Vercel Workflow adds durable steps but is overkill for one 20–60 s generation with a user watching, and adds a queue hop, SDK, and pricing.
- **Choose:** the `generate` route returns a `ReadableStream` (`text/event-stream`) and calls Groq **one section at a time**, persisting each validated section with a lease guard. A 504/disconnect is recoverable: the next request reclaims an expired lease and resumes at `next_section`. Events are also appended to `run_events` so `Last-Event-ID` can replay.

**Streaming contract:**

```
event: meta        { runId, paperId, totalSections, resumedFrom }
event: section_start { index, title }
event: delta       { index, text }          // raw token chunk
event: section     { index, section }       // validated + persisted
event: done        { paperId, versionId }
event: error       { code, message, retryable, retryAfter }
```

### 2.5 Target data model (Postgres)

> Recommendation: **Neon Postgres** over MongoDB Atlas. The current data is one shallow document with no Mongo-specific capability in use (no GridFS, aggregation, sharding, or change streams; files live in Cloudinary). Postgres gives composite FKs, partial unique indexes, `CHECK` constraints, RLS, and atomic credit accounting — exactly what multi-tenancy and billing need. Migration cost is one collection.

| Table | Purpose | Key constraints / indexes |
|---|---|---|
| `users` | Identity mirror | `auth_subject UNIQUE`, `email UNIQUE` |
| `organizations` | School/workspace | `slug UNIQUE`, `deleted_at` partial index |
| `memberships` | User↔org + role | `UNIQUE(org_id,user_id)`, partial `UNIQUE(org_id) WHERE role='owner'`, `(user_id,status)` |
| `org_invites` | Invitations | `token_hash UNIQUE`, partial `UNIQUE(org_id,email) WHERE accepted_at IS NULL` |
| `files` | Uploaded assets | `UNIQUE(org_id,provider,public_id)`, `(org_id,created_at DESC)` |
| `question_banks` | Reusable banks | partial `UNIQUE(org_id,lower(name)) WHERE deleted_at IS NULL` |
| `questions` | Bank questions | `UNIQUE(bank_id,content_hash)`, GIN on `tags`, trigram on `stem` |
| `blueprints` | Exam templates | `(org_id,updated_at DESC,id DESC)` |
| `blueprint_sections` | Sections + difficulty mix | `UNIQUE(blueprint_id,position)`, `CHECK(easy+moderate+challenging=100)` |
| `papers` | Assignment/paper | `(org_id,created_at DESC,id DESC)`, `(org_id,status,created_at DESC)`, `legacy_mongo_id UNIQUE` |
| `paper_versions` | Immutable content | `UNIQUE(paper_id,version)`; never updated |
| `generation_runs` | Durable job state | `UNIQUE(org_id,idempotency_key)`, partial unique `(paper_id) WHERE status IN ('queued','running')` |
| `generation_attempts` | Per-attempt telemetry | `UNIQUE(run_id,attempt_no)` |
| `credit_accounts` | Balance | `CHECK(balance_micros >= 0)` |
| `credit_ledger` | Append-only money trail | `UNIQUE(org_id,idempotency_key)`, `(org_id,created_at DESC)` |

**Tenant isolation — defense in depth:**

1. Session resolves `{ userId, orgId, role }`; `orgId` comes from the session, never the body.
2. Every repository call injects `org_id = ctx.orgId`; no route imports the DB client directly.
3. Per transaction: `SET LOCAL app.org_id = ...`; every tenant table has `ENABLE` + `FORCE ROW LEVEL SECURITY`.
4. Composite FKs like `(bank_id, org_id) → question_banks(id, org_id)` make cross-tenant attachment impossible even with a code bug.
5. Cross-org sharing requires an explicit `paper_shares` grant table — never a nullable `org_id`.

**Pagination:** keyset only. `(created_at, id)` cursor encoded as base64; `limit` max 100, default 20. Offset is acceptable only for admin CSV export.

**Migration:** snapshot Mongo → create a `Legacy Workspace` org + one real owner → map `result` to `paper_versions(version=1)` → map `questionTypes` to a legacy blueprint → set `pending`/`processing` rows to `failed(MIGRATED_ORPHANED_JOB)` → verify counts + marks/questions equality → dual-read → cut over → keep Mongo read-only for 30 days.

### 2.6 File disposition

| Path | Disposition |
|---|---|
| `backend/src/index.ts`, `middlewares/asyncHandler.ts`, `config/redis.ts`, `lib/socket.ts` | **Delete** |
| `backend/src/queues/**` (`assignment.route.ts`, `assignmentQueue.ts`, `assignmentWorker.ts`) | **Delete** |
| `backend/src/routes/assignment.route.ts` | **Port** → `app/api/assignments/**` |
| `backend/src/routes/upload.route.ts` | **Replace** → Blob client token route |
| `backend/src/routes/pdf.route.ts` | **Port in Phase 1**, replace in Phase 3 with `@react-pdf/renderer` |
| `backend/src/models/Assignment.ts` | **Port** (Phase 1), then migrate to Drizzle (Phase 2) |
| `backend/src/services/ai.service.ts` | **Port + split** → `lib/ai/prompts.ts`, `lib/ai/generate-section.ts` |
| `backend/src/config/env.ts`, `db.ts` | **Port** → `lib/env.ts`, `lib/db.ts` (cached, no `process.exit`) |
| `backend/src/types/**` | **Merge** into `src/types/**` |
| `frontend/**` | **Promote to repo root** (single app, single lockfile) |
| `backend/railway.json`, `backend/package*.json`, `backend/tsconfig.json`, `backend/dist/**` | **Delete** |
| root `package.json`, `package-lock.json`, `vercel.json` | **Delete** after promotion |
| `frontend/src/hooks/useAssignmentSocket.ts` | **Delete** → `useAssignmentStream.ts` |
| `frontend/src/lib/api.ts` | **Replace** axios with relative `fetch` + SSE parser |
| `frontend/src/store/assignmentStore.ts` | **Keep**, add section/append actions |
| `frontend/src/app/assignments/[id]/page.tsx` | **Refactor** — remove socket + poll + local mirror |

---

## 3. Findings by severity

### 3.1 CRITICAL

| # | Domain | file:line | Finding | Concrete fix |
|---|---|---|---|---|
| C1 | Auth | `backend/src/index.ts:13-26` | **No authentication on any route.** Anyone can list, read, delete, regenerate, upload, and download every paper and answer key. | Require session + org on all `/api/**`; deny by default. |
| C2 | AuthZ / IDOR | `routes/assignment.route.ts:49-59,62-68,71-91`; `pdf.route.ts:41` | `findById(req.params.id)` has no tenant/owner scope. ObjectIds are enumerable from the public list endpoint. | Query `{ _id, orgId }`; return 404 on mismatch. |
| C3 | Realtime | `index.ts:32-36`; `assignmentWorker.ts:23` | Socket `join(anyAssignmentId)` accepts any room; the worker broadcasts the **full paper + answers** into it. | Delete Socket.IO; authorized SSE with org membership check. |
| C4 | Abuse / cost | `routes/assignment.route.ts:8-35,71-91`; `queues/assignmentQueue.ts:14-16` | Unauthenticated paid AI generation. No rate limit, quota, queue cap, or idempotency → trivial denial-of-wallet. Regenerate loops indefinitely. | Auth + Upstash limit + atomic credit debit + `Idempotency-Key` + one active run per paper. |
| C5 | Supply chain | `frontend/package.json` (`next@16.2.6`) | `npm audit`: 1 **critical** (`next` range ≤16.4.4), 11 high (axios, ws, sharp, postcss, form-data, nanoid). | Upgrade to the latest 16.x that audits clean **before** building auth on it. |
| C6 | Supply chain | `backend/package.json` (`mongoose@9.6.2`) | 2 **critical** (`mongoose`, `proxy-addr`) + 7 high (multer, socket.io, ws, zod, body-parser). | Upgrade or delete these packages in the consolidation. |
| C7 | Architecture | `index.ts:40-42`; `assignmentWorker.ts:26-29`; `config/redis.ts:4-7` | BullMQ worker + persistent Redis + long-lived Socket.IO cannot run in a single Vercel request-scoped deployment. | Remove the queue/worker/socket; generation becomes an SSE route + durable run record. |
| C8 | Data loss | `routes/assignment.route.ts:74-78` | Regenerate sets `status:"pending", result:null` **before** enqueueing. If the job fails, the last good paper is gone; two rapid calls create competing jobs. | Keep the current version; create a new run; 409 if a run is active. |
| C9 | PDF | `pdf.route.ts:246-276` | The answer key is **unconditionally appended** to every PDF. Sharing the student copy leaks all answers. | Two variants: student (no answers) + answer key. Never default to combined. |
| C10 | Product | `ai.service.ts:69-116`; `models/Assignment.ts:74` | `fileUrl` is accepted, stored, and shown in the UI, but **never read by the prompt builder**. The upload feature is decorative and misleading. | Either extract text (capped) and delimit it as untrusted context, or remove upload from v1. |
| C11 | Upload | `upload.route.ts:17` | Accepts 10 MB while Vercel Functions cap request bodies at 4.5 MB. Larger uploads fail with an opaque 413. | Direct browser → Vercel Blob client upload; never proxy bytes through a Function. |
| C12 | UI | `create/page.tsx:79-92`; `StepOne.tsx:29-37`; `StepTwo.tsx:21` | Back/Next remounts the wizard with defaults: uploaded file, counts, instructions, and typed paper metadata are destroyed. | One lifted draft state; persist to `sessionStorage`; restore on Back. |
| C13 | UI | `AssignmentCard.tsx:57-65`; `assignments/page.tsx:70-77` | Delete is immediate, unconfirmed, with no pending state or undo. One misclick permanently deletes a paper. | Confirm dialog + optimistic remove + Undo + failure rollback. |

### 3.2 HIGH

| # | Domain | file:line | Finding | Concrete fix |
|---|---|---|---|---|
| H1 | Concurrency | `assignmentWorker.ts:10,18-21,34`; `routes/assignment.route.ts:74-78` | No compare-and-set, no run identity, no lease. Last writer wins; a stale run can overwrite a newer paper. | Lease token + conditional updates (`WHERE status/lease`); versioned `paper_versions`. |
| H2 | Concurrency | `assignmentWorker.ts:31-37` | `failed` fires on **every failed attempt**, not only the last. Status flaps `failed → processing`, and the UI stops observing at `failed`. | Terminal failure only when attempts are exhausted; persist error taxonomy. |
| H3 | Reliability | `ai.service.ts:126-135,144` | `max_tokens: 4000` + `jsonrepair` can turn a **truncated** response into syntactically valid but incomplete JSON, which Zod accepts as `done`. | Per-section bounded calls; reject incomplete plans; never repair into success. |
| H4 | Validation | `ai.service.ts:11-28` | Paper schema has no `.strict()`, no `.max()`, no `.min(1)`, no integer/range on marks. Empty sections and 100-question bombs are accepted. | Strict schema + caps (sections, questions, text, marks) + expected-count check. |
| H5 | Validation | `routes/assignment.route.ts:11-27` | No server-side Zod. Frontend validation is bypassable with curl; `questionTypes:"x"` or bad dates produce 500s. | `.strict()` Zod on body/params/query; caps on title, instructions, array length, counts, marks. |
| H6 | Data | `routes/assignment.route.ts:41-44`; `models/Assignment.ts:68-84` | Unbounded `find()` + in-memory sort, no indexes beyond `_id`, no pagination, no `lean()`. `fileUrl` leaks in list responses. | Cursor pagination + `(org_id,created_at DESC,id DESC)`; projection excludes file/instructions. |
| H7 | Reliability | `ai.service.ts:141-165` | Groq SDK default 60 s timeout × internal retries, then BullMQ ×3 attempts → one job can occupy a worker ~9 minutes. No `AbortSignal`, no `Retry-After` handling. | 20–25 s per-call deadline, one classified retry, run-level budget, jittered backoff. |
| H8 | Reliability | `config/redis.ts:4-7`; `routes/assignment.route.ts:20-31` | Redis down + `maxRetriesPerRequest:null` buffers forever; POST hangs after the document was created. | Remove Redis from the correctness path; DB run record is authoritative. |
| H9 | Data | `routes/assignment.route.ts:54-60`; `assignmentWorker.ts:18-34` | Delete while generating leaves an orphan job; updates no-op but socket still emits; Cloudinary asset is never destroyed. | Soft delete + cancel signal + asset GC + terminal tombstone. |
| H10 | Prompt injection | `ai.service.ts:69-116` | `additionalInstructions` is interpolated under "most important" and `questionTypes[].type` is interpolated verbatim despite never being enum-validated. | Fixed system policy, nonce-delimited untrusted data, enum validation, output caps. |
| H11 | Upload | `upload.route.ts:15-24` | Only the client-supplied `Content-Type` is checked — no magic bytes. `.html` labelled `image/png` is accepted and stored. Unlimited uploads = free file host. | Magic-byte validation (`file-type`), auth, quota, private delivery. |
| H12 | Errors | `middlewares/errorHandler.ts:13-21` | Returns raw `err.message` for all statuses, including Mongoose cast errors; leaks internals. | Generic 500 + request ID; log detail server-side only. |
| H13 | Headers | `index.ts:20-22`; `next.config.ts:3-5` | No Helmet, CSP, HSTS, frame/referrer policy; CORS allows all methods. No cookies yet. | Security headers in `next.config.ts`; strict CORS; `credentials` only when same-site. |
| H14 | PDF | `pdf.route.ts:53-60` | `safeTitle` permits whitespace including CR/LF in `Content-Disposition`; can throw `ERR_INVALID_CHAR` or enable header manipulation. | `[^A-Za-z0-9-]+` → `-`, cap 80 chars. |
| H15 | Frontend state | `[id]/page.tsx:43-51,92-110`; `useAssignmentSocket.ts:31-40` | Socket and 4 s polling are both authoritative; a stale poll can regress `done → processing` and restart polling. Websocket-only transport fails behind school proxies. | One channel (SSE), sequence/version guard, polling fallback only on disconnect. |
| H16 | Frontend UX | `[id]/page.tsx:33-37,152-158` | Store seeding never works because `loading` starts `true`; every revisit shows a full spinner and refetches; whole-store subscription re-renders on unrelated changes. | Render cached data immediately, revalidate in background, select narrowly. |
| H17 | Frontend UX | `StepTwo.tsx:26-29,115-126`; `create/page.tsx:43` | Zero validation: blank subject/class produces the title `" — "`; free-text max marks can contradict computed totals. | Zod, required fields, numeric max, live target-vs-total mismatch, disable submit. |
| H18 | Layout/CLS | `StepOne.tsx:153,410,440`; `create/page.tsx:70-77` | Desktop and mobile trees are both mounted with duplicate registered fields; two progress bars on mobile; date input appears only after a JS effect → layout shift. | One responsive DOM, CSS breakpoints, always render the date input. |
| H19 | Upload UX | `StepOne.tsx:113-145,399-405`; `FileUpload.tsx:50-64,79` | Next stays enabled during upload; an upload finishing after navigation is discarded; no client size check; drop zone ignores keyboard. | Disable Next while dirty/uploading, AbortController, validate size/type, keyboard handler. |
| H20 | A11y | `StepTwo.tsx:46-55`; `StepOne.tsx:174,236-243,379-384`; `Sidebar.tsx:88-112` | Labels lack `htmlFor/id`; icon buttons unnamed; no `focus-visible`; `outline-none` on selects/textareas; reduced motion ignored. | Associate labels, `aria-label`, global focus ring, `prefers-reduced-motion`. |
| H21 | A11y | `[id]/page.tsx:189,205-217`; `LoadingSpinner.tsx:16-23`; `Button.tsx:44-52` | Generation status is a plain paragraph; spinner lacks `role=status`; loading button keeps its name and has no `aria-busy`; completion is not announced. | `aria-live`, `aria-busy`, announce counts, move focus on completion. |
| H22 | UI consistency | `AssignmentPaper.tsx:121-126,131-145`; `pdf.route.ts:108,139-276` | Preview is not WYSIWYG (different fonts/difficulty), blank max marks diverge, `window.open` yields a blank tab on error. | Single shared document component for screen + print + PDF. |

### 3.3 MEDIUM

| # | Domain | file:line | Finding | Fix |
|---|---|---|---|---|
| M1 | Schema | `models/Assignment.ts:48-53,81` | Whole paper embedded in the assignment document; 16 MB cap, no versioning, read amplification. | `paper_versions.content jsonb`, immutable versions. |
| M2 | Schema | `models/Assignment.ts:61-62` | `timeAllowed` and `maxMarks` are strings. | Numeric `duration_minutes`, `total_marks`. |
| M3 | Schema | `models/Assignment.ts:16` | Question type is free text server-side; frontend enum only. | Postgres enum + server validation. |
| M4 | Config | `config/env.ts:6-15`; `backend/.env.example:1-5` | Example omits Cloudinary vars that the schema requires → guaranteed boot failure. | Regenerate `.env.example`; validate lazily; never `process.exit` in a library. |
| M5 | Dead code | `queues/assignment.route.ts:1-82`; `lib/socket.ts:1-19` | Duplicate unmounted router (already drifted) and unused socket helper. | Delete. |
| M6 | Build | root `package.json`, `vercel.json:1`, three lockfiles | No single build root; Next warns about multiple lockfiles; analytics duplicated. | Promote `frontend/` to root; delete root/backend package files. |
| M7 | Perf | `.next/diagnostics/route-bundle-stats.json` | 971 KB first-load JS on create; four Inter weights for two labels; every page ships the full shell. | Route-level code splitting, one variable font, server-render the list. |
| M8 | Perf | `globals.css:43-47`; `Sidebar.tsx:150`; `AssignmentPaper.tsx:51` | Fixed gradient + full-width backdrop blur + heavy shadows repaint on mobile scroll; MCQ stays two-column at 320 px. | Static background, lighter blur/shadow, one column under `sm`. |
| M9 | Robustness | `utils.ts:3-8`; `AssignmentCard.tsx:76-81` | `Intl.format` throws on invalid/empty dates and crashes the card. | Guard invalid; pin `timeZone`. |
| M10 | UX | `assignments/page.tsx:141-145,64-68` | Filter button has no handler; search is title-only; no status/sort/bulk/pagination. | URL-backed filters, status chips, bulk actions, cursor pagination. |
| M11 | UX | `AssignmentCard.tsx:15`; `assignments/page.tsx:80-88` | Regenerate handler exists but is never passed to the card. | Wire it or remove it. |
| M12 | UX | `TopBar.tsx:41-56,97-113`; `Sidebar.tsx:116-122`; `ComingSoon.tsx:8` | Bell/menu/avatar do nothing; Settings links to a 404; `ComingSoon` ignores `title`. | Remove/disable unfinished controls; real titles; branded 404. |
| M13 | Observability | entire backend | No request IDs, structured logs, metrics, traces, or audit trail. Failures are `console.error`. | `@vercel/functions` metrics, request IDs, structured JSON logs, Sentry/OTel. |
| M14 | AI | `ai.service.ts:11-28` | Output schema loose; no max lengths; `jsonrepair` broadens acceptance. | Strict schema, bounded text, reject totals/count mismatches. |
| M15 | Files | `upload.route.ts:49`; `assignment.route.ts:65` | Cloudinary asset is never deleted; `fileUrl` is an arbitrary client string with no ownership record. | `files` table + server-issued IDs + lifecycle GC. |
| M16 | PDF | `pdf.route.ts:41-63` | Express `res` + PDFKit is not directly portable; Node font metrics may need tracing config; heavy cold start. | Port in Phase 1; replace with client renderer in Phase 3. |
| M17 | Backend | `models/Assignment.ts:86-89` | Unconditional `mongoose.model()` can overwrite the model on HMR. | `mongoose.models.Assignment ?? mongoose.model(...)`. |
| M18 | Skeleton | `AssignmentsListSkeleton.tsx:2`; `assignments/page.tsx:90-96` | Skeleton is 2-col only at `xl` while cards switch at `lg`; heights differ; header/search vanish during load → CLS. | Mirror final grid; keep header; add `loading.tsx`. |

### 3.4 LOW

| # | file:line | Finding |
|---|---|---|
| L1 | `create/page.tsx:5`; `assignments/page.tsx:26`; `AssignmentCard.tsx:4` | Unused imports/vars (`ArrowLeft`, `refreshing`, `Eye`, `Trash2`); `refreshing` also hides the fact that there is no refresh affordance. |
| L2 | `TopBar.tsx:7-16` | Hardcoded "John Doe" / "Delhi Public School" instead of session/org. |
| L3 | `AssignmentCard.tsx:19-27,38-43` | One document listener per card; menu lacks `aria-expanded`, Escape, focus return; card itself is inert. |
| L4 | `layout.tsx:17-22` | Font loading is heavier than needed; `next/image` `priority` is deprecated in Next 16 (use `preload`). |
| L5 | `.gitignore` | Ignores `.env`/`.env.local` only, not `.env.*` (e.g. `.env.production`). |
| L6 | root `README.md` | Documents Express/BullMQ/Redis/Socket.IO/Railway as the production architecture — will be false after Phase 1. |

---

## 4. Atomic phased execution plan

> Every phase ends with the app runnable and verifiable. No phase depends on a later phase's schema or UI.

### Phase 1 — Repo consolidation & streaming generation

**Goal:** one Next.js app at the repo root, no Express/BullMQ/Socket.IO, generation streams to the browser and survives reconnects. Per the locked decisions, the database is **Neon Postgres via Drizzle from the start**; Phase 1 implements the papers/versions/runs/credits subset and Phase 2 adds users, organizations, and RLS.

| # | Task | Files | Acceptance |
|---|---|---|---|
| 1.1 | Upgrade Next to the latest 16.x that `npm audit` reports clean; fix the lint error; re-run audit | `frontend/package.json` | `npm audit --omit=dev` has 0 critical/high for `next` |
| 1.2 | Promote `frontend/` to repo root; one `package.json` + lockfile; delete root/backend package files, `railway.json`, empty `vercel.json` | repo root | `npm install` once; `next build` at root |
| 1.3 | Add Zod-validated `lib/env.ts` (lazy, no `process.exit`) + root `.env.example` | `src/lib/env.ts` | Missing var → clear 500 at request time, not process death |
| 1.4 | Drizzle/Postgres client (`postgres` driver, pooled, cached) + schema for papers, versions, runs, events, credits | `src/server/db/**` | `drizzle-kit generate` produces the migration; no Mongoose |
| 1.5 | Port assignment CRUD to route handlers with strict Zod + shared error envelope | `app/api/assignments/**` | curl matrix passes: 200/201/204/400/404/402 |
| 1.6 | Add `generation_runs` + `run_events` tables and atomic lease claim | `src/server/db/schema.ts` | Two concurrent claims → exactly one winner |
| 1.7 | Implement per-section Groq generation with `AbortSignal`, Zod validation, `$push` per section | `src/lib/ai/*` | Kill the process mid-run → resume from `next_section`, no duplicates |
| 1.8 | Implement `POST /generate` SSE + `GET /runs/[id]/events` replay (`Last-Event-ID`) | `app/api/**` | Refresh mid-stream → snapshot + replay, no gap |
| 1.9 | Replace Socket.IO + 4 s poll with one `useAssignmentStream` hook | `src/hooks/useAssignmentStream.ts` | No status regression; terminal state stops the stream |
| 1.10 | Replace Multer/Cloudinary with **client-side PDF/TXT extraction** (15,000-char cap, Zod-validated on the server) and wire it into the prompt | `src/lib/extract-syllabus.ts`, `StepOne.tsx` | File bytes never leave the browser; text is delimited as untrusted context |
| 1.11 | Port PDFKit into a Node route handler (single student copy only, **answers removed**) | `app/api/assignments/[id]/pdf/route.ts` | PDF downloads; no answer text in student copy |
| 1.12 | Delete `backend/`, `socket.io`, `socket.io-client`, `bullmq`, `ioredis`, `axios` | — | `rg "express|bullmq|socket\.io|ioredis|railway"` → 0 hits |

**Exit criteria:** `npm run typecheck && npm run lint && npm run build` all green at root; create → stream → persist → PDF works locally and on a Vercel preview; no split-service env vars.

---

### Phase 2 — Postgres, auth, tenancy & limits

**Goal:** real accounts, organizations, tenant isolation, quota, and a production schema.

| # | Task | Acceptance |
|---|---|---|
| 2.1 | Provision Neon Postgres via Vercel Marketplace; add Drizzle + migrations | `drizzle-kit` migrate succeeds on a branch |
| 2.2 | Implement schema from §2.5 (users, orgs, memberships, papers, versions, runs, banks, blueprints, files, credits) | FKs, partial uniques, checks exist |
| 2.3 | Add Neon Auth (Managed Better Auth) with organization plugin; session cookies `HttpOnly/Secure/SameSite=Lax` | Sign-up/sign-in/invite/switch-org works |
| 2.4 | Add `requireUser` / `requireOrgRole` guards to every route; derive `orgId` from session only | 401/403 matrix passes; no route trusts body `orgId` |
| 2.5 | Repository layer + RLS policies (`app.org_id`); lint rule forbids direct DB access outside repositories | Cross-tenant test returns 404/403, never data |
| 2.6 | Backfill Mongo → Postgres with `legacy_mongo_id`; dual-read verification; cut over | Counts, marks, and question totals match 100% |
| 2.7 | Atomic credit debit + `credit_ledger` + refund on terminal failure | Concurrent debits cannot go negative; replay is idempotent |
| 2.8 | Upstash Ratelimit: generation 10/h/user + 5/10m/IP, upload 10/h, PDF 30/h; `Idempotency-Key` on create/regenerate | 429 with `Retry-After`; duplicate POST returns the same run |
| 2.9 | Remove Mongoose and `MONGO_URI` | `rg mongoose` → 0 hits |

**Exit criteria:** two orgs cannot see each other in any endpoint; ledger invariants hold under concurrency; unauthenticated requests are 401 before any DB/AI call.

---

### Phase 3 — SaaS UX, blueprints & dual PDF

**Goal:** the product feels like a teacher workspace, not a demo.

| # | Task | Acceptance |
|---|---|---|
| 3.1 | App shell: workspace switcher, route titles, real org/user, remove dead controls | No hardcoded identity; no 404 links |
| 3.2 | Assignment list: tabs (All/Generating/Needs attention/Ready), filters, search, sort, cursor pagination, bulk actions | URL owns list state; back/forward works |
| 3.3 | Blueprint builder: sections, type, count, marks/question, difficulty mix = 100%, live totals vs target | Inline validation + sticky summary |
| 3.4 | Streaming paper editor: section cards, per-question state, token append, cancel/retry section, edit-before-save | No full-paper re-render per token; focus stable |
| 3.5 | Question bank: save generated questions, search/filter, multi-select into blueprint | Reuse flow works end-to-end |
| 3.6 | Dual PDF via `@react-pdf/renderer`: Student (no answers) + Answer Key, lazy-loaded | Byte-identical layout to preview; key never in student file |
| 3.7 | Wizard integrity: lifted draft, Back restores, `sessionStorage`, StepTwo validation | No data loss on Back/Next |
| 3.8 | Accessibility + mobile: labels, focus-visible, contrast tokens, `aria-live`, reduced motion, 44 px targets, one responsive DOM | axe-core 0 critical; keyboard-only create→download |

**Exit criteria:** Playwright happy path + disconnect/resume + dual-PDF assertions pass; Lighthouse mobile ≥ 90 performance on list/detail; axe clean.

---

### Phase 4 — Security hardening & mobile polish

**Goal:** safe to expose to real schools.

| # | Task | Acceptance |
|---|---|---|
| 4.1 | CSP, HSTS, `X-Frame-Options`, `Referrer-Policy`, permissions policy; no `unsafe-inline` where avoidable | Header scan passes; toolbar/preview still works |
| 4.2 | Prompt hardening: fixed system policy, nonce-delimited untrusted content, enum validation, strict output schema with caps | Injection corpus cannot change instructions or exceed caps |
| 4.3 | BotID on generate/upload; Turnstile pre-auth if needed | Automated abuse blocked; humans unaffected |
| 4.4 | Upload hardening: magic bytes, private Blob, quota, AV/quarantine for PDFs, 24 h orphan GC | Polyglot/renamed file rejected |
| 4.5 | Error taxonomy + observability: `provider_timeout`, `rate_limited`, `quota_exhausted`, `schema_validation`, `lease_lost`; request IDs; metrics | Every failure maps to a user action; dashboards populated |
| 4.6 | Chaos suite: kill instance at claim/mid-section/commit/emit; provider 429/500/hang; two tabs; offline→online; double-click | Resume is idempotent; at most one terminal transition |
| 4.7 | Load test: 50 users × 2 runs; verify concurrency caps, p95 wait, no cross-tenant events | Caps hold; no leakage under load |

**Exit criteria (launch gate):** transition-table unit tests, parser fuzz tests, concurrent-claim/regenerate/delete integration tests, SSE replay test, chaos C1–C4, one happy-path E2E, one disconnect/resume E2E.

---

## 5. Decisions required before implementation

1. **Database:** confirm Neon Postgres (recommended) vs keeping MongoDB Atlas. Postgres is required for the RLS + ledger design as written; Atlas is possible but shifts all tenancy/ledger invariants into application code.
2. **Auth:** Neon Auth (Managed Better Auth) is the default with Neon. Clerk only if SSO/SCIM is worth per-MAU cost.
3. **Credits:** price per paper, retry charging policy, and refund-on-failure are product decisions not present in the code.
4. **Upload scope for v1:** either implement capped PDF text extraction (and delimit it as untrusted) or remove upload from the first release. Shipping it as-is is misleading.
5. **Vercel plan:** Hobby caps functions at 300 s; Pro at 800 s. Per-section persistence makes 300 s workable, but confirm the plan before sizing sections.
6. **Region:** co-locate Vercel, Neon, and Groq (e.g. `bom1` for India) to cut generation latency.
7. **Legacy data volume:** needed to size the Mongo→Postgres migration window and duplicate-title policy.

---

## Appendix A — Verification commands

```powershell
# baseline (already run)
cd backend;  npx tsc --noEmit; npm run build
cd ..\frontend; npx tsc --noEmit; npm run lint; npm run build

# dependency posture
npm audit --omit=dev
npm audit --omit=dev --json

# post-Phase-1 architecture guards
rg -n "express|bullmq|ioredis|socket\.io|railway|RUN_ASSIGNMENT_WORKER" -g "!node_modules"
rg -n "NEXT_PUBLIC_API_URL" -g "!node_modules"

# tenant isolation (Phase 2)
# - user A fetches user B's paper id -> 404
# - user A deletes user B's paper -> 404
# - user A streams user B's run -> 403/404
# - token from org A cannot set orgId=B in body

# launch gate (Phase 4)
# unit: transition table, parser fuzz, idempotency
# integration: concurrent claim, regenerate-while-running, delete-while-running, SSE replay
# e2e: create -> stream -> download student PDF -> assert no "Answer Key"
# e2e: create -> disconnect -> reconnect -> resume -> complete
```

## Appendix B — Environment variable migration

| Old | New | Action |
|---|---|---|
| `PORT` | — | Delete (platform-managed) |
| `MONGO_URI` | `DATABASE_URL` | Replace in Phase 2 |
| `REDIS_URL` | `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` | Replace; REST only |
| `GROQ_API_KEY` | `GROQ_API_KEY` | Keep |
| `CLIENT_URL` | — | Delete (same origin) |
| `CLOUDINARY_*` | `BLOB_READ_WRITE_TOKEN` | Replace |
| `RUN_ASSIGNMENT_WORKER` | — | Delete |
| `NEXT_PUBLIC_API_URL` | — | Delete (relative `/api`) |
| — | `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` | Add with auth |
| — | `NEXT_PUBLIC_APP_URL` | Add for absolute links/emails |

## Appendix C — Audit provenance

| Stream | Scope | Session |
|---|---|---|
| 1 | Infrastructure & queue elimination | `ses_dbef09783ffefR9H1i1ZMlNHa5` |
| 2 | Database, multi-tenancy, data integrity | `ses_dbef09781ffeQi1jW0OxKuwzv0` |
| 3 | Security, auth, abuse prevention | `ses_dbef0977fffeGmAlvqcD9GNVO9` |
| 4 | UI/UX, state, mobile performance | `ses_dbef0976affebjVN5MzFND0JVf` |
| 5 | Concurrency, reliability, chaos | `ses_dbef09768ffeDtreXK15PN0Luc` |

Independently verified in this session: dependency advisory counts and ranges (`npm audit`), unconditional answer-key page (`pdf.route.ts:246`), unused `fileUrl` in the prompt (`ai.service.ts:98` is the only interpolation), the lint failure, and all build/typecheck results.
