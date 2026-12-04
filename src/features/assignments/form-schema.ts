import { z } from "zod";
import { QUESTION_TYPE_OPTIONS } from "@/features/assignments/constants";

// Helper to reliably normalize any raw browser string to standard local Midnight
const parseToLocalMidnight = (dateStr: string): Date | null => {
  if (!dateStr) return null;

  let year: number, month: number, day: number;

  // Handle native element YYYY-MM-DD format mappings
  if (dateStr.includes("-")) {
    const parts = dateStr.split("-").map(Number);
    if (parts[0] > 1000) {
      [year, month, day] = parts;
    } else {
      [day, month, year] = parts;
    }
  } else if (dateStr.includes("/")) {
    const parts = dateStr.split("/").map(Number);
    if (parts[2] > 1000) {
      [day, month, year] = parts;
    } else {
      [year, month, day] = parts;
    }
  } else {
    const fallback = new Date(dateStr);
    if (Number.isNaN(fallback.getTime())) return null;
    fallback.setHours(0, 0, 0, 0);
    return fallback;
  }

  const result = new Date(year, month - 1, day);
  if (Number.isNaN(result.getTime())) return null;
  result.setHours(0, 0, 0, 0);
  return result;
};

const bloomDistributionSchema = z.object({
  remember: z.number().int().min(0).max(100),
  understand: z.number().int().min(0).max(100),
  apply: z.number().int().min(0).max(100),
  analyze: z.number().int().min(0).max(100),
});

export const questionTypeSchema = z.object({
  type: z
    .string()
    .min(1, "Question type is required")
    .refine(
      (value) =>
        QUESTION_TYPE_OPTIONS.includes(
          value as (typeof QUESTION_TYPE_OPTIONS)[number],
        ),
      "Select a valid question type",
    ),
  noOfQuestions: z
    .number()
    .int()
    .min(1, "Must be at least 1")
    .max(50, "At most 50 questions per section"),
  marks: z
    .number()
    .int()
    .min(1, "Must be at least 1")
    .max(100, "At most 100 marks per question"),
  bloom: bloomDistributionSchema.optional(),
});

export const assignmentCreateSchema = z
  .object({
    title: z.string().trim().min(1, "Assignment title is required").max(200),
    dueDate: z
      .string()
      .min(1, "Due date is required")
      .refine(
        (value) => parseToLocalMidnight(value) !== null,
        "Invalid date format",
      )
      .refine((value) => {
        const targetDate = parseToLocalMidnight(value);
        if (!targetDate) return false;

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        return targetDate >= today;
      }, "Due date cannot be in the past")
      .transform((value) => {
        const targetDate = parseToLocalMidnight(value);
        return targetDate ? targetDate.toISOString() : value;
      }),
    questionTypes: z
      .array(questionTypeSchema)
      .min(1, "Add at least one question type")
      .max(10, "At most 10 question types"),
    additionalInstructions: z
      .string()
      .trim()
      .max(4000, "Keep additional instructions under 4,000 characters")
      .optional()
      .default(""),
    syllabusText: z
      .string()
      .trim()
      .max(15000, "Syllabus text must be 15,000 characters or fewer")
      .optional()
      .default(""),
  })
  .refine(
    (value) =>
      value.questionTypes.reduce(
        (sum, item) => sum + item.noOfQuestions * item.marks,
        0,
      ) <= 500,
    { message: "A paper cannot exceed 500 total marks", path: ["questionTypes"] },
  );

export type AssignmentCreateFormInput = z.input<typeof assignmentCreateSchema>;
export type AssignmentCreateFormValues = z.output<
  typeof assignmentCreateSchema
>;
