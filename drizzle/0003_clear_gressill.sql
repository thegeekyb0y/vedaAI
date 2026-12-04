CREATE TABLE "blueprint_sections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"blueprint_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"question_type" text NOT NULL,
	"question_count" integer NOT NULL,
	"marks_per_question" integer NOT NULL,
	"bloom" jsonb NOT NULL,
	"instruction" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blueprints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"school_name" text DEFAULT '' NOT NULL,
	"exam_title" text DEFAULT '' NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"grade" text DEFAULT '' NOT NULL,
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"total_marks" integer DEFAULT 0 NOT NULL,
	"total_questions" integer DEFAULT 0 NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "question_bank" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"grade" text DEFAULT '' NOT NULL,
	"question_type" text NOT NULL,
	"difficulty" text NOT NULL,
	"bloom_level" text NOT NULL,
	"text" text NOT NULL,
	"options" jsonb,
	"answer" text NOT NULL,
	"rubric" text DEFAULT '' NOT NULL,
	"marks" integer NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_paper_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "blueprint_sections" ADD CONSTRAINT "blueprint_sections_blueprint_id_blueprints_id_fk" FOREIGN KEY ("blueprint_id") REFERENCES "public"."blueprints"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blueprints" ADD CONSTRAINT "blueprints_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_bank" ADD CONSTRAINT "question_bank_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "blueprint_sections_blueprint_position_uq" ON "blueprint_sections" USING btree ("blueprint_id","position");--> statement-breakpoint
CREATE INDEX "blueprint_sections_workspace_idx" ON "blueprint_sections" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "blueprints_workspace_updated_idx" ON "blueprints" USING btree ("workspace_id","updated_at");--> statement-breakpoint
CREATE INDEX "blueprints_workspace_subject_idx" ON "blueprints" USING btree ("workspace_id","subject");--> statement-breakpoint
CREATE INDEX "question_bank_workspace_updated_idx" ON "question_bank" USING btree ("workspace_id","updated_at");--> statement-breakpoint
CREATE INDEX "question_bank_workspace_subject_idx" ON "question_bank" USING btree ("workspace_id","subject");--> statement-breakpoint
CREATE INDEX "question_bank_workspace_difficulty_idx" ON "question_bank" USING btree ("workspace_id","difficulty");--> statement-breakpoint
CREATE INDEX "question_bank_workspace_bloom_idx" ON "question_bank" USING btree ("workspace_id","bloom_level");