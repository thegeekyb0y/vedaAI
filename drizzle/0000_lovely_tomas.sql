CREATE TYPE "public"."ledger_kind" AS ENUM('grant', 'reservation', 'debit', 'refund', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."ledger_status" AS ENUM('pending', 'completed', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."paper_status" AS ENUM('pending', 'processing', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('queued', 'running', 'succeeded', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "credit_accounts" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"balance" integer DEFAULT 0 NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credit_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"kind" "ledger_kind" NOT NULL,
	"status" "ledger_status" DEFAULT 'completed' NOT NULL,
	"ref_type" text,
	"ref_id" uuid,
	"idempotency_key" text NOT NULL,
	"memo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "generation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"paper_id" uuid NOT NULL,
	"status" "run_status" DEFAULT 'queued' NOT NULL,
	"total_sections" integer NOT NULL,
	"next_section" integer DEFAULT 0 NOT NULL,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"lease_token" text,
	"lease_expires_at" timestamp with time zone,
	"error_code" text,
	"error_message" text,
	"credit_ledger_id" uuid,
	"idempotency_key" text,
	"event_seq" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"paper_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"content" jsonb NOT NULL,
	"total_marks" integer NOT NULL,
	"question_count" integer NOT NULL,
	"generation_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "papers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"due_date" timestamp with time zone NOT NULL,
	"question_types" jsonb NOT NULL,
	"additional_instructions" text DEFAULT '' NOT NULL,
	"syllabus_text" text DEFAULT '' NOT NULL,
	"paper_meta" jsonb,
	"status" "paper_status" DEFAULT 'pending' NOT NULL,
	"latest_version_id" uuid,
	"active_run_id" uuid,
	"idempotency_key" text,
	"error_code" text,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "run_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "generation_runs" ADD CONSTRAINT "generation_runs_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_versions" ADD CONSTRAINT "paper_versions_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_events" ADD CONSTRAINT "run_events_run_id_generation_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."generation_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_ledger_workspace_idempotency_uq" ON "credit_ledger" USING btree ("workspace_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "credit_ledger_workspace_created_idx" ON "credit_ledger" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "generation_runs_one_active_uq" ON "generation_runs" USING btree ("paper_id") WHERE "generation_runs"."status" in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "generation_runs_paper_created_idx" ON "generation_runs" USING btree ("paper_id","created_at");--> statement-breakpoint
CREATE INDEX "generation_runs_workspace_status_idx" ON "generation_runs" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "paper_versions_paper_version_uq" ON "paper_versions" USING btree ("paper_id","version");--> statement-breakpoint
CREATE INDEX "paper_versions_paper_created_idx" ON "paper_versions" USING btree ("paper_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "papers_workspace_idempotency_uq" ON "papers" USING btree ("workspace_id","idempotency_key") WHERE "papers"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "papers_workspace_created_idx" ON "papers" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "papers_workspace_status_idx" ON "papers" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "run_events_run_seq_uq" ON "run_events" USING btree ("run_id","seq");