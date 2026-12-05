CREATE TYPE "public"."source_status" AS ENUM('processing', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "assignment_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"paper_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "source_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"chunk_index" integer NOT NULL,
	"page_start" integer NOT NULL,
	"page_end" integer NOT NULL,
	"heading" text DEFAULT '' NOT NULL,
	"content" text NOT NULL,
	"char_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "source_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"grade" text DEFAULT '' NOT NULL,
	"page_count" integer DEFAULT 0 NOT NULL,
	"char_count" integer DEFAULT 0 NOT NULL,
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"status" "source_status" DEFAULT 'ready' NOT NULL,
	"error_message" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assignment_sources" ADD CONSTRAINT "assignment_sources_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_sources" ADD CONSTRAINT "assignment_sources_document_id_source_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."source_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_chunks" ADD CONSTRAINT "source_chunks_document_id_source_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."source_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_documents" ADD CONSTRAINT "source_documents_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_sources_paper_document_uq" ON "assignment_sources" USING btree ("paper_id","document_id");--> statement-breakpoint
CREATE INDEX "assignment_sources_workspace_idx" ON "assignment_sources" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "assignment_sources_paper_idx" ON "assignment_sources" USING btree ("paper_id");--> statement-breakpoint
CREATE INDEX "assignment_sources_document_idx" ON "assignment_sources" USING btree ("document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "source_chunks_document_chunk_uq" ON "source_chunks" USING btree ("document_id","chunk_index");--> statement-breakpoint
CREATE INDEX "source_chunks_workspace_idx" ON "source_chunks" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "source_chunks_document_idx" ON "source_chunks" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "source_documents_workspace_created_idx" ON "source_documents" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "source_documents_workspace_subject_idx" ON "source_documents" USING btree ("workspace_id","subject");--> statement-breakpoint
CREATE INDEX "source_documents_workspace_status_idx" ON "source_documents" USING btree ("workspace_id","status");
--> statement-breakpoint

CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint

ALTER TABLE "source_chunks"
  ADD COLUMN "search_vector" tsvector
  GENERATED ALWAYS AS (to_tsvector('english', "content")) STORED;
--> statement-breakpoint

CREATE INDEX "source_chunks_search_idx"
  ON "source_chunks" USING gin ("search_vector");
--> statement-breakpoint

CREATE INDEX "source_chunks_content_trgm_idx"
  ON "source_chunks" USING gin ("content" gin_trgm_ops);
--> statement-breakpoint

CREATE INDEX "source_documents_title_trgm_idx"
  ON "source_documents" USING gin ("title" gin_trgm_ops);
--> statement-breakpoint

CREATE INDEX "source_documents_subject_trgm_idx"
  ON "source_documents" USING gin ("subject" gin_trgm_ops);
--> statement-breakpoint

ALTER TABLE "source_documents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE "source_documents" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

DROP POLICY IF EXISTS "source_documents_tenant_isolation" ON "source_documents";
--> statement-breakpoint

CREATE POLICY "source_documents_tenant_isolation" ON "source_documents"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "source_chunks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE "source_chunks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

DROP POLICY IF EXISTS "source_chunks_tenant_isolation" ON "source_chunks";
--> statement-breakpoint

CREATE POLICY "source_chunks_tenant_isolation" ON "source_chunks"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "assignment_sources" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE "assignment_sources" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

DROP POLICY IF EXISTS "assignment_sources_tenant_isolation" ON "assignment_sources";
--> statement-breakpoint

CREATE POLICY "assignment_sources_tenant_isolation" ON "assignment_sources"
  FOR ALL
  USING ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid)
  WITH CHECK ("workspace_id" = nullif(current_setting('app.workspace_id', true), '')::uuid);