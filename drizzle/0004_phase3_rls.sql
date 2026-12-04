-- Phase 3 tenant isolation + indexed question-bank search.

CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "question_bank_text_trgm_idx"
  ON "question_bank" USING gin ("text" gin_trgm_ops);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "question_bank_subject_trgm_idx"
  ON "question_bank" USING gin ("subject" gin_trgm_ops);
--> statement-breakpoint

ALTER TABLE "blueprints" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "blueprints" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "blueprints_tenant_isolation" ON "blueprints";
CREATE POLICY "blueprints_tenant_isolation" ON "blueprints"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "blueprint_sections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "blueprint_sections" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "blueprint_sections_tenant_isolation" ON "blueprint_sections";
CREATE POLICY "blueprint_sections_tenant_isolation" ON "blueprint_sections"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "question_bank" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "question_bank" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "question_bank_tenant_isolation" ON "question_bank";
CREATE POLICY "question_bank_tenant_isolation" ON "question_bank"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
