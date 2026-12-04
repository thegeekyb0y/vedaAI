-- Tenant isolation (defense in depth).
-- The application sets `app.workspace_id` transaction-locally:
--   select set_config('app.workspace_id', $1, true);
-- If the setting is missing or empty, the predicate is NULL and no rows are
-- visible or writable (fail closed).
--
-- NOTE: the application role must not have BYPASSRLS. FORCE ROW LEVEL SECURITY
-- makes the policies apply to the table owner as well, but superusers and
-- roles with BYPASSRLS still bypass them. Application-level workspace scoping
-- remains mandatory and is enforced by the repository layer.

ALTER TABLE "papers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "papers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "papers_tenant_isolation" ON "papers";
CREATE POLICY "papers_tenant_isolation" ON "papers"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "paper_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "paper_versions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "paper_versions_tenant_isolation" ON "paper_versions";
CREATE POLICY "paper_versions_tenant_isolation" ON "paper_versions"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "generation_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "generation_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "generation_runs_tenant_isolation" ON "generation_runs";
CREATE POLICY "generation_runs_tenant_isolation" ON "generation_runs"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "credit_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "credit_accounts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "credit_accounts_tenant_isolation" ON "credit_accounts";
CREATE POLICY "credit_accounts_tenant_isolation" ON "credit_accounts"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "credit_ledger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "credit_ledger" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "credit_ledger_tenant_isolation" ON "credit_ledger";
CREATE POLICY "credit_ledger_tenant_isolation" ON "credit_ledger"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "run_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "run_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "run_events_tenant_isolation" ON "run_events";
CREATE POLICY "run_events_tenant_isolation" ON "run_events"
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM "generation_runs" AS gr
      WHERE gr."id" = "run_events"."run_id"
        AND gr."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM "generation_runs" AS gr
      WHERE gr."id" = "run_events"."run_id"
        AND gr."workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid
    )
  );
