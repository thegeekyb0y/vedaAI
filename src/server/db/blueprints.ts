import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { DbExecutor } from "./client";
import {
  blueprints,
  blueprintSections,
  type BlueprintRow,
  type BlueprintSectionRow,
} from "./schema";
import type { BlueprintInput } from "@/server/validation/blueprint";
import { blueprintTotals } from "@/server/validation/blueprint";

export interface BlueprintWithSections {
  blueprint: BlueprintRow;
  sections: BlueprintSectionRow[];
}

const hydrate = async (
  exec: DbExecutor,
  workspaceId: string,
  rows: BlueprintRow[],
): Promise<BlueprintWithSections[]> => {
  if (rows.length === 0) return [];

  const sections = await exec
    .select()
    .from(blueprintSections)
    .where(
      and(
        eq(blueprintSections.workspaceId, workspaceId),
        inArray(
          blueprintSections.blueprintId,
          rows.map((row) => row.id),
        ),
      ),
    )
    .orderBy(asc(blueprintSections.position));

  return rows.map((blueprint) => ({
    blueprint,
    sections: sections.filter(
      (section) => section.blueprintId === blueprint.id,
    ),
  }));
};

export const listBlueprints = async (
  exec: DbExecutor,
  workspaceId: string,
): Promise<BlueprintWithSections[]> => {
  const rows = await exec
    .select()
    .from(blueprints)
    .where(
      and(eq(blueprints.workspaceId, workspaceId), isNull(blueprints.deletedAt)),
    )
    .orderBy(desc(blueprints.updatedAt))
    .limit(50);

  return hydrate(exec, workspaceId, rows);
};

export const getBlueprintById = async (
  exec: DbExecutor,
  workspaceId: string,
  blueprintId: string,
): Promise<BlueprintWithSections | null> => {
  const [blueprint] = await exec
    .select()
    .from(blueprints)
    .where(
      and(
        eq(blueprints.id, blueprintId),
        eq(blueprints.workspaceId, workspaceId),
        isNull(blueprints.deletedAt),
      ),
    );

  if (!blueprint) return null;

  const rows = await hydrate(exec, workspaceId, [blueprint]);
  return rows[0] ?? null;
};

export const createBlueprint = async (
  exec: DbExecutor,
  args: {
    workspaceId: string;
    userId: string;
    input: BlueprintInput;
  },
): Promise<BlueprintWithSections> => {
  const totals = blueprintTotals(args.input.sections);
  const now = new Date();

  const [blueprint] = await exec
    .insert(blueprints)
    .values({
      workspaceId: args.workspaceId,
      name: args.input.name,
      schoolName: args.input.schoolName,
      examTitle: args.input.examTitle,
      subject: args.input.subject,
      grade: args.input.grade,
      durationMinutes: args.input.durationMinutes,
      instructions: args.input.instructions,
      totalMarks: totals.totalMarks,
      totalQuestions: totals.totalQuestions,
      createdBy: args.userId,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!blueprint) {
    throw new Error("Could not create blueprint");
  }

  await exec.insert(blueprintSections).values(
    args.input.sections.map((section, index) => ({
      workspaceId: args.workspaceId,
      blueprintId: blueprint.id,
      position: index,
      title: section.title,
      questionType: section.questionType,
      questionCount: section.questionCount,
      marksPerQuestion: section.marksPerQuestion,
      bloom: section.bloom,
      instruction: section.instruction,
    })),
  );

  const created = await getBlueprintById(
    exec,
    args.workspaceId,
    blueprint.id,
  );
  if (!created) throw new Error("Could not load created blueprint");
  return created;
};

export const updateBlueprint = async (
  exec: DbExecutor,
  args: {
    workspaceId: string;
    blueprintId: string;
    input: BlueprintInput;
  },
): Promise<BlueprintWithSections | null> => {
  const [existing] = await exec
    .select()
    .from(blueprints)
    .where(
      and(
        eq(blueprints.id, args.blueprintId),
        eq(blueprints.workspaceId, args.workspaceId),
        isNull(blueprints.deletedAt),
      ),
    )
    .for("update");

  if (!existing) return null;

  const totals = blueprintTotals(args.input.sections);
  const now = new Date();

  await exec
    .update(blueprints)
    .set({
      name: args.input.name,
      schoolName: args.input.schoolName,
      examTitle: args.input.examTitle,
      subject: args.input.subject,
      grade: args.input.grade,
      durationMinutes: args.input.durationMinutes,
      instructions: args.input.instructions,
      totalMarks: totals.totalMarks,
      totalQuestions: totals.totalQuestions,
      updatedAt: now,
    })
    .where(eq(blueprints.id, args.blueprintId));

  await exec
    .delete(blueprintSections)
    .where(eq(blueprintSections.blueprintId, args.blueprintId));

  await exec.insert(blueprintSections).values(
    args.input.sections.map((section, index) => ({
      workspaceId: args.workspaceId,
      blueprintId: args.blueprintId,
      position: index,
      title: section.title,
      questionType: section.questionType,
      questionCount: section.questionCount,
      marksPerQuestion: section.marksPerQuestion,
      bloom: section.bloom,
      instruction: section.instruction,
    })),
  );

  return getBlueprintById(exec, args.workspaceId, args.blueprintId);
};

export const softDeleteBlueprint = async (
  exec: DbExecutor,
  workspaceId: string,
  blueprintId: string,
): Promise<boolean> => {
  const [deleted] = await exec
    .update(blueprints)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(blueprints.id, blueprintId),
        eq(blueprints.workspaceId, workspaceId),
        isNull(blueprints.deletedAt),
      ),
    )
    .returning({ id: blueprints.id });

  return Boolean(deleted);
};

export const toApiBlueprint = (row: BlueprintWithSections) => ({
  _id: row.blueprint.id,
  name: row.blueprint.name,
  schoolName: row.blueprint.schoolName,
  examTitle: row.blueprint.examTitle,
  subject: row.blueprint.subject,
  grade: row.blueprint.grade,
  durationMinutes: row.blueprint.durationMinutes,
  totalMarks: row.blueprint.totalMarks,
  totalQuestions: row.blueprint.totalQuestions,
  instructions: row.blueprint.instructions,
  sections: row.sections.map((section) => ({
    id: section.id,
    title: section.title,
    questionType: section.questionType,
    questionCount: section.questionCount,
    marksPerQuestion: section.marksPerQuestion,
    bloom: section.bloom,
    instruction: section.instruction,
  })),
  createdAt: row.blueprint.createdAt.toISOString(),
  updatedAt: row.blueprint.updatedAt.toISOString(),
});
