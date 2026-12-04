# Vercel + Neon Production Checklist

Copy-paste checklist for shipping VedaAI as one Vercel deployment backed by Neon Postgres and Upstash Redis.

---

## 1. Provision Neon Postgres

1. Create a Neon project in the region closest to your Vercel function region and Groq.
2. Keep the **owner** connection string for migrations only.
3. In the Neon SQL editor, run the following as the owner. Replace `<strong-password>` with a generated secret.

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

Confirm RLS cannot be bypassed:

```sql
SELECT rolname, rolsuper, rolbypassrls
FROM pg_roles
WHERE rolname = 'vedaai_app';
-- rolsuper = false, rolbypassrls = false
```

> Neon's default owner joins `neon_superuser` and **bypasses RLS**. The runtime must use `vedaai_app`, never the owner.

4. Copy the **pooled** connection string for `vedaai_app` — that is `DATABASE_URL`.

---

## 2. Apply migrations

Run migrations from your machine or CI, using the owner connection string:

```bash
MIGRATION_DATABASE_URL="postgresql://owner:...@host/db?sslmode=require" \
  npm run db:migrate
```

Do **not** add `MIGRATION_DATABASE_URL` to the Vercel runtime environment. Migrations are a release step.

After adding future tables, re-run the grants (or rely on the default privileges above).

---

## 3. Provision Upstash Redis

1. Create a Redis database in Upstash (global or a region near the app).
2. Copy the REST URL and REST token.
3. Production **requires** these. Without them the limiter fails closed (`503 RATE_LIMIT_UNAVAILABLE`).

---

## 4. Google OAuth (optional)

If Google sign-in is enabled:

- Authorized JavaScript origins:
  - `http://localhost:3000`
  - `https://<production-domain>`
  - `https://<stable-preview-domain>` (if testing preview auth)
- Authorized redirect URIs:
  - `http://localhost:3000/api/auth/callback/google`
  - `https://<production-domain>/api/auth/callback/google`
  - `https://<stable-preview-domain>/api/auth/callback/google`

If `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are omitted, the Google button is hidden and email/password still works.

---

## 5. Vercel environment variables

### Production

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon **pooled** `vedaai_app` connection string |
| `GROQ_API_KEY` | Groq key |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` (optional) |
| `BETTER_AUTH_SECRET` | 32+ random chars (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | `https://<production-domain>` |
| `TRUSTED_ORIGINS` | Optional comma-separated extra origins |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Required |
| `INITIAL_CREDITS` | `50` (optional) |
| `CREDIT_COST` | `1` (optional) |
| `GENERATE_DAILY_LIMIT` | `100` (optional) |

Never set `AI_MOCK_MODE` or `AI_MOCK_DELAY_MS` in Production.

### Preview

- `DATABASE_URL`: a dedicated Neon branch (recommended) or the production branch with a preview budget.
- `BETTER_AUTH_URL`: a stable preview domain; `VERCEL_URL` is trusted automatically for preview origins, but OAuth callbacks must still match a registered redirect URI.
- `UPSTASH_*`: a separate namespace/database if possible.
- `GOOGLE_*`: add the preview callback URI to Google if preview Google sign-in is needed.
- Do not set `MIGRATION_DATABASE_URL` at runtime.

### Development

`.env.local` with `DATABASE_URL` (can be the owner or app role), `GROQ_API_KEY`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:3000`.

---

## 6. Vercel project settings

- Framework preset: **Next.js**
- Install command: `npm ci`
- Build command: `npm run build`
- Node.js: **20.9+** (26 LTS is the current default)
- Function region: co-locate with Neon and Groq.
- Route `maxDuration`: generation routes already declare `300`.
- Deployment protection: keep preview deployments protected; the app also enforces auth on every tenant route.

---

## 7. Deploy

```bash
npm ci
MIGRATION_DATABASE_URL="<owner connection string>" npm run db:migrate
vercel --prod
```

Or run the migration as a CI step before promoting the deployment.

---

## 8. Post-deploy verification

```bash
curl -sS https://<domain>/api/health | jq
```

Expect:

```json
{
  "status": "ok",
  "checks": {
    "database": { "status": "ok", "latencyMs": 12 },
    "rateLimit": { "status": "ok", "latencyMs": 8 }
  }
}
```

Also verify:

- [ ] `curl -I https://<domain>/sign-in` includes `Content-Security-Policy` with `nonce-`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`.
- [ ] Sign up with email/password and confirm a workspace + 50 credits are provisioned.
- [ ] Create a paper from a blueprint; streaming generation completes.
- [ ] Edit a question, save, and confirm a new version is created.
- [ ] Save a question to the bank and insert it into another paper.
- [ ] Download student and answer-key PDFs; the student copy has no answers.
- [ ] `vedaai_app` has `rolbypassrls = false`.
- [ ] `AI_MOCK_MODE` is unset in Production.
- [ ] Upstash is configured; hammering a limited endpoint returns `429` with `Retry-After`.

---

## 9. Rollback

- Use Vercel's instant rollback to the previous deployment.
- Migrations are additive forward migrations; do not drop tables during a rollback.
- Rotate `BETTER_AUTH_SECRET` only with a planned sign-out of all users.

---

## 10. Operational notes

- `BETTER_AUTH_SECRET` must stay stable across deployments; changing it invalidates sessions.
- `BETTER_AUTH_URL` must match the public origin used by OAuth callbacks.
- CSP uses a per-request nonce, so all pages are dynamically rendered. This is intentional; do not re-enable static prerendering without changing the CSP strategy.
- The health endpoint is public but only reports status and latency; it never returns connection strings or secrets.
- Structured logs are JSON on stdout and redact syllabus/prompt/token/cookie fields.
