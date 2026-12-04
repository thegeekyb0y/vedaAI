import "server-only";
import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import type { DbExecutor } from "./client";
import { questionBank, type QuestionBankRow } from "./schema";
import type { QuestionBankInput } from "@/server/validation/question-bank";

export interface QuestionBankFilters {
  q?: string;
  subject?: string;
  difficulty?: string;
  bloomLevel?: string;
  limit: number;
  offset: number;
}

export const listQuestionBank = async (
  exec: DbExecutor,
  workspaceId: string,
  filters: QuestionBankFilters,
): Promise<QuestionBankRow[]> => {
  const conditions = [
    eq(questionBank.workspaceId, workspaceId),
    isNull(questionBank.deletedAt),
  ];

  if (filters.q) {
    const pattern = `%${filters.q}%`;
    const search = or(
      ilike(questionBank.text, pattern),
      ilike(questionBank.subject, pattern),
      ilike(questionBank.topic, pattern),
      ilike(questionBank.answer, pattern),
      sql`${questionBank.tags}::text ilike ${pattern}`,
    );
    if (search) conditions.push(search);
  }

  if (filters.subject) {
    conditions.push(eq(questionBank.subject, filters.subject));
  }
  if (filters.difficulty) {
    conditions.push(eq(questionBank.difficulty, filters.difficulty));
  }
  if (filters.bloomLevel) {
    conditions.push(eq(questionBank.bloomLevel, filters.bloomLevel));
  }

  return exec
    .select()
    .from(questionBank)
    .where(and(...conditions))
    .orderBy(desc(questionBank.updatedAt))
    .limit(filters.limit)
    .offset(filters.offset);
};

export const createBankQuestion = async (
  exec: DbExecutor,
  args: {
    workspaceId: string;
    userId: string;
    input: QuestionBankInput;
  },
): Promise<QuestionBankRow> => {
  const [row] = await exec
    .insert(questionBank)
    .values({
      workspaceId: args.workspaceId,
      subject: args.input.subject,
      topic: args.input.topic,
      grade: args.input.grade,
      questionType: args.input.questionType,
      difficulty: args.input.difficulty,
      bloomLevel: args.input.bloomLevel,
      text: args.input.text,
      options: args.input.options ?? null,
      answer: args.input.answer,
      rubric: args.input.rubric,
      marks: args.input.marks,
      tags: args.input.tags,
      sourcePaperId: args.input.sourcePaperId ?? null,
      createdBy: args.userId,
    })
    .returning();

  if (!row) {
    throw new Error("Could not save question");
  }
  return row;
};

export const softDeleteBankQuestion = async (
  exec: DbExecutor,
  workspaceId: string,
  questionId: string,
): Promise<boolean> => {
  const [deleted] = await exec
    .update(questionBank)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(questionBank.id, questionId),
        eq(questionBank.workspaceId, workspaceId),
        isNull(questionBank.deletedAt),
      ),
    )
    .returning({ id: questionBank.id });

  return Boolean(deleted);
};

export const toApiBankQuestion = (row: QuestionBankRow) => ({
  _id: row.id,
  subject: row.subject,
  topic: row.topic,
  grade: row.grade,
  questionType: row.questionType,
  difficulty: row.difficulty,
  bloomLevel: row.bloomLevel,
  text: row.text,
  options: row.options ?? undefined,
  answer: row.answer,
  rubric: row.rubric,
  marks: row.marks,
  tags: row.tags,
  sourcePaperId: row.sourcePaperId,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
