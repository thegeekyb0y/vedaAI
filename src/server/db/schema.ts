import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type {
  BloomDistribution,
  PaperMeta,
  QuestionOption,
  QuestionTypeInput,
  StoredSection,
} from "./types";

export const paperStatus = pgEnum("paper_status", [
  "pending",
  "processing",
  "done",
  "failed",
]);

export const runStatus = pgEnum("run_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
]);

export const ledgerKind = pgEnum("ledger_kind", [
  "grant",
  "reservation",
  "debit",
  "refund",
  "adjustment",
]);

export const ledgerStatus = pgEnum("ledger_status", [
  "pending",
  "completed",
  "refunded",
]);

/* ── Better Auth core + organization tables ────────────────────────────────
 * IDs are UUIDs (Better Auth is configured with generateId: "uuid") so they
 * can be used directly as `workspace_id` values across the app tables.
 */

export const users = pgTable("user", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const organizations = pgTable("organization", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  metadata: text("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
});

export const sessions = pgTable(
  "session",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activeOrganizationId: uuid("active_organization_id").references(
      () => organizations.id,
      { onDelete: "set null" },
    ),
  },
  (table) => [
    index("session_user_id_idx").on(table.userId),
    index("session_active_org_idx").on(table.activeOrganizationId),
  ],
);

export const accounts = pgTable(
  "account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("account_provider_account_uq").on(
      table.providerId,
      table.accountId,
    ),
    index("account_user_id_idx").on(table.userId),
  ],
);

export const verifications = pgTable(
  "verification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const memberships = pgTable(
  "member",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("member_org_user_uq").on(table.organizationId, table.userId),
    index("member_user_idx").on(table.userId),
  ],
);

export const invitations = pgTable(
  "invitation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role").notNull().default("member"),
    status: text("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    inviterId: uuid("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("invitation_org_idx").on(table.organizationId),
    index("invitation_email_idx").on(table.email),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type OrganizationRow = typeof organizations.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type MembershipRow = typeof memberships.$inferSelect;


export const papers = pgTable(
  "papers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    title: text("title").notNull(),
    dueDate: timestamp("due_date", { withTimezone: true }).notNull(),
    questionTypes: jsonb("question_types")
      .$type<QuestionTypeInput[]>()
      .notNull(),
    additionalInstructions: text("additional_instructions")
      .notNull()
      .default(""),
    syllabusText: text("syllabus_text").notNull().default(""),
    paperMeta: jsonb("paper_meta").$type<PaperMeta | null>(),
    status: paperStatus("status").notNull().default("pending"),
    latestVersionId: uuid("latest_version_id"),
    activeRunId: uuid("active_run_id"),
    idempotencyKey: text("idempotency_key"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("papers_workspace_idempotency_uq")
      .on(table.workspaceId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    index("papers_workspace_created_idx").on(
      table.workspaceId,
      table.createdAt,
    ),
    index("papers_workspace_status_idx").on(table.workspaceId, table.status),
  ],
);

export const paperVersions = pgTable(
  "paper_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    paperId: uuid("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    content: jsonb("content")
      .$type<{ sections: StoredSection[] }>()
      .notNull(),
    totalMarks: integer("total_marks").notNull(),
    questionCount: integer("question_count").notNull(),
    generationRunId: uuid("generation_run_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("paper_versions_paper_version_uq").on(
      table.paperId,
      table.version,
    ),
    index("paper_versions_paper_created_idx").on(
      table.paperId,
      table.createdAt,
    ),
  ],
);

export const generationRuns = pgTable(
  "generation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    paperId: uuid("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    status: runStatus("status").notNull().default("queued"),
    totalSections: integer("total_sections").notNull(),
    nextSection: integer("next_section").notNull().default(0),
    sections: jsonb("sections")
      .$type<StoredSection[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    leaseToken: text("lease_token"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    creditLedgerId: uuid("credit_ledger_id"),
    idempotencyKey: text("idempotency_key"),
    eventSeq: integer("event_seq").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("generation_runs_one_active_uq")
      .on(table.paperId)
      .where(sql`${table.status} in ('queued', 'running')`),
    index("generation_runs_paper_created_idx").on(
      table.paperId,
      table.createdAt,
    ),
    index("generation_runs_workspace_status_idx").on(
      table.workspaceId,
      table.status,
    ),
  ],
);

export const runEvents = pgTable(
  "run_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => generationRuns.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<unknown>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("run_events_run_seq_uq").on(table.runId, table.seq),
  ],
);

export const creditAccounts = pgTable("credit_accounts", {
  workspaceId: uuid("workspace_id").primaryKey(),
  balance: integer("balance").notNull().default(0),
  reserved: integer("reserved").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    delta: integer("delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    kind: ledgerKind("kind").notNull(),
    status: ledgerStatus("status").notNull().default("completed"),
    refType: text("ref_type"),
    refId: uuid("ref_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    memo: text("memo"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("credit_ledger_workspace_idempotency_uq").on(
      table.workspaceId,
      table.idempotencyKey,
    ),
    index("credit_ledger_workspace_created_idx").on(
      table.workspaceId,
      table.createdAt,
    ),
  ],
);

export type PaperRow = typeof papers.$inferSelect;
export type PaperVersionRow = typeof paperVersions.$inferSelect;
export type GenerationRunRow = typeof generationRuns.$inferSelect;
export type RunEventRow = typeof runEvents.$inferSelect;
export type CreditAccountRow = typeof creditAccounts.$inferSelect;
export type CreditLedgerRow = typeof creditLedger.$inferSelect;

/* ── Phase 3: blueprints & question bank ─────────────────────────────────── */

export const blueprints = pgTable(
  "blueprints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    name: text("name").notNull(),
    schoolName: text("school_name").notNull().default(""),
    examTitle: text("exam_title").notNull().default(""),
    subject: text("subject").notNull().default(""),
    grade: text("grade").notNull().default(""),
    durationMinutes: integer("duration_minutes").notNull().default(60),
    totalMarks: integer("total_marks").notNull().default(0),
    totalQuestions: integer("total_questions").notNull().default(0),
    instructions: text("instructions").notNull().default(""),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("blueprints_workspace_updated_idx").on(
      table.workspaceId,
      table.updatedAt,
    ),
    index("blueprints_workspace_subject_idx").on(
      table.workspaceId,
      table.subject,
    ),
  ],
);

export const blueprintSections = pgTable(
  "blueprint_sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    blueprintId: uuid("blueprint_id")
      .notNull()
      .references(() => blueprints.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    questionType: text("question_type").notNull(),
    questionCount: integer("question_count").notNull(),
    marksPerQuestion: integer("marks_per_question").notNull(),
    bloom: jsonb("bloom").$type<BloomDistribution>().notNull(),
    instruction: text("instruction").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("blueprint_sections_blueprint_position_uq").on(
      table.blueprintId,
      table.position,
    ),
    index("blueprint_sections_workspace_idx").on(table.workspaceId),
  ],
);

export const questionBank = pgTable(
  "question_bank",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    subject: text("subject").notNull(),
    topic: text("topic").notNull().default(""),
    grade: text("grade").notNull().default(""),
    questionType: text("question_type").notNull(),
    difficulty: text("difficulty").notNull(),
    bloomLevel: text("bloom_level").notNull(),
    text: text("text").notNull(),
    options: jsonb("options").$type<QuestionOption[] | null>(),
    answer: text("answer").notNull(),
    rubric: text("rubric").notNull().default(""),
    marks: integer("marks").notNull(),
    tags: jsonb("tags").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    sourcePaperId: uuid("source_paper_id"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("question_bank_workspace_updated_idx").on(
      table.workspaceId,
      table.updatedAt,
    ),
    index("question_bank_workspace_subject_idx").on(
      table.workspaceId,
      table.subject,
    ),
    index("question_bank_workspace_difficulty_idx").on(
      table.workspaceId,
      table.difficulty,
    ),
    index("question_bank_workspace_bloom_idx").on(
      table.workspaceId,
      table.bloomLevel,
    ),
  ],
);

export type BlueprintRow = typeof blueprints.$inferSelect;
export type BlueprintSectionRow = typeof blueprintSections.$inferSelect;
export type QuestionBankRow = typeof questionBank.$inferSelect;

/* ── Source library: documents, passages, assignment links ─────────────── */

export const sourceStatus = pgEnum("source_status", [
  "processing",
  "ready",
  "failed",
]);

export const sourceDocuments = pgTable(
  "source_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    title: text("title").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    subject: text("subject").notNull().default(""),
    grade: text("grade").notNull().default(""),
    pageCount: integer("page_count").notNull().default(0),
    charCount: integer("char_count").notNull().default(0),
    chunkCount: integer("chunk_count").notNull().default(0),
    status: sourceStatus("status").notNull().default("ready"),
    errorMessage: text("error_message"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("source_documents_workspace_created_idx").on(
      table.workspaceId,
      table.createdAt,
    ),
    index("source_documents_workspace_subject_idx").on(
      table.workspaceId,
      table.subject,
    ),
    index("source_documents_workspace_status_idx").on(
      table.workspaceId,
      table.status,
    ),
  ],
);

export const sourceChunks = pgTable(
  "source_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => sourceDocuments.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    pageStart: integer("page_start").notNull(),
    pageEnd: integer("page_end").notNull(),
    heading: text("heading").notNull().default(""),
    content: text("content").notNull(),
    charCount: integer("char_count").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("source_chunks_document_chunk_uq").on(
      table.documentId,
      table.chunkIndex,
    ),
    index("source_chunks_workspace_idx").on(table.workspaceId),
    index("source_chunks_document_idx").on(table.documentId),
  ],
);

export const assignmentSources = pgTable(
  "assignment_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    paperId: uuid("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => sourceDocuments.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("assignment_sources_paper_document_uq").on(
      table.paperId,
      table.documentId,
    ),
    index("assignment_sources_workspace_idx").on(table.workspaceId),
    index("assignment_sources_paper_idx").on(table.paperId),
    index("assignment_sources_document_idx").on(table.documentId),
  ],
);

export type SourceDocumentRow = typeof sourceDocuments.$inferSelect;
export type SourceChunkRow = typeof sourceChunks.$inferSelect;
export type AssignmentSourceRow = typeof assignmentSources.$inferSelect;

