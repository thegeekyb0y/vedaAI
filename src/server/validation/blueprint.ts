import "server-only";
import { z } from "zod";
import { QUESTION_TYPES } from "@/lib/question-types";
import { bloomDistributionSchema } from "@/server/paper/content";
import { EMPTY_BLOOM } from "@/types/assignment.types";

export const blueprintSectionInputSchema = z
  .object({
    title: z.string().trim().min(1, "Section title is required").max(80),
    questionType: z.enum(QUESTION_TYPES),
    questionCount: z.number().int().min(1).max(50),
    marksPerQuestion: z.number().int().min(1).max(100),
    bloom: bloomDistributionSchema.default(EMPTY_BLOOM),
    instruction: z.string().trim().max(500).optional().default(""),
  })
  .strict();

export const blueprintInputSchema = z
  .object({
    name: z.string().trim().min(1, "Blueprint name is required").max(120),
    schoolName: z.string().trim().max(200).optional().default(""),
    examTitle: z.string().trim().max(200).optional().default(""),
    subject: z.string().trim().max(120).optional().default(""),
    grade: z.string().trim().max(60).optional().default(""),
    durationMinutes: z.number().int().min(5).max(600).default(60),
    instructions: z.string().trim().max(2000).optional().default(""),
    sections: z.array(blueprintSectionInputSchema).min(1).max(10),
  })
  .strict()
  .refine(
    (value) =>
      value.sections.reduce(
        (sum, section) => sum + section.questionCount * section.marksPerQuestion,
        0,
      ) <= 500,
    { message: "A blueprint cannot exceed 500 total marks", path: ["sections"] },
  );

export type BlueprintInput = z.infer<typeof blueprintInputSchema>;

export const blueprintTotals = (
  sections: { questionCount: number; marksPerQuestion: number }[],
) =>
  sections.reduce(
    (totals, section) => {
      totals.totalQuestions += section.questionCount;
      totals.totalMarks += section.questionCount * section.marksPerQuestion;
      return totals;
    },
    { totalQuestions: 0, totalMarks: 0 },
  );
