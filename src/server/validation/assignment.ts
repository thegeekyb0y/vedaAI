import "server-only";
import { z } from "zod";
import { QUESTION_TYPES } from "@/lib/question-types";
import { bloomDistributionSchema } from "@/server/paper/content";

const startOfToday = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
};

export const questionTypeInputSchema = z
  .object({
    type: z.enum(QUESTION_TYPES),
    noOfQuestions: z.number().int().min(1).max(50),
    marks: z.number().int().min(1).max(100),
    bloom: bloomDistributionSchema.optional(),
  })
  .strict();

export const paperMetaSchema = z
  .object({
    schoolName: z.string().trim().max(200).default(""),
    subject: z.string().trim().max(120).default(""),
    className: z.string().trim().max(60).default(""),
    section: z.string().trim().max(40).default(""),
    timeAllowed: z.string().trim().max(60).default(""),
    maxMarks: z.string().trim().max(20).default(""),
    instructions: z.string().trim().max(2000).default(""),
  })
  .strict();

export const createAssignmentSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(200),
    dueDate: z.coerce
      .date()
      .refine((value) => !Number.isNaN(value.getTime()), "Invalid due date")
      .refine(
        // Due dates are date-only values. The client sends local midnight,
        // which can be the previous UTC day, so allow a 24h tolerance.
        (value) =>
          value.getTime() >= startOfToday().getTime() - 24 * 60 * 60 * 1000,
        "Due date cannot be in the past",
      ),
    questionTypes: z
      .array(questionTypeInputSchema)
      .min(1, "Add at least one question type")
      .max(10, "At most 10 question types"),
    additionalInstructions: z
      .string()
      .trim()
      .max(4000, "Additional instructions must be 4,000 characters or fewer")
      .default(""),
    syllabusText: z
      .string()
      .trim()
      .max(15000, "Syllabus text must be 15,000 characters or fewer")
      .default(""),
    sourceIds: z
      .array(z.string().uuid("Invalid source id"))
      .max(5, "Select at most 5 sources")
      .default([]),
    paperMeta: paperMetaSchema.optional(),
    idempotencyKey: z.string().min(8).max(100).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.questionTypes.reduce(
        (sum, item) => sum + item.noOfQuestions * item.marks,
        0,
      ) <= 500,
    { message: "A paper cannot exceed 500 total marks", path: ["questionTypes"] },
  );

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

export const regenerateSchema = z
  .object({
    idempotencyKey: z.string().min(8).max(100).optional(),
  })
  .strict()
  .default({});

export const idQuerySchema = z.object({
  id: z.string().uuid("Invalid assignment id"),
});

export const pdfQuerySchema = z.object({
  variant: z.enum(["student", "answer-key"]).default("student"),
});
