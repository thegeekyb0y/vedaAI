import "server-only";
import { z } from "zod";
import { AppError } from "@/server/errors";
import type {
  BloomDistribution,
  SectionPlan,
  StoredPaper,
  StoredSection,
} from "@/server/db/types";
import { BLOOM_LEVELS, questionOptionSchema } from "@/server/paper/content";

/**
 * Strict output schema. No coercion, no unknown keys, no unbounded text.
 * `jsonrepair` is deliberately NOT used: truncated output must fail, not be
 * silently closed into a plausible-looking paper.
 */
export const generatedQuestionSchema = z
  .object({
    text: z.string().trim().min(1).max(2000),
    options: z.array(questionOptionSchema).min(2).max(6).optional(),
    difficulty: z.enum(["Easy", "Moderate", "Challenging"]),
    bloomLevel: z.enum(BLOOM_LEVELS).optional(),
    marks: z.number().int().min(1).max(100),
    answer: z.string().trim().min(1).max(4000),
    rubric: z.string().trim().max(2000).optional(),
  })
  .strict();

export const generatedSectionSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    instruction: z.string().trim().max(500).default(""),
    questions: z.array(generatedQuestionSchema).min(1).max(50),
  })
  .strict();

export const sectionResponseSchema = z
  .object({
    section: generatedSectionSchema,
  })
  .strict();

export const paperContentSchema = z
  .object({
    sections: z.array(generatedSectionSchema).min(1).max(10),
  })
  .strict();

const stripFences = (raw: string): string =>
  raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/i, "")
    .trim();

/**
 * Parse model output with strict JSON + strict Zod. Any failure is a hard,
 * non-retryable generation failure — never a repaired "success".
 */
export const parseStrictJson = <T>(
  raw: string,
  schema: z.ZodType<T>,
): T => {
  const cleaned = stripFences(raw);

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new AppError(
      502,
      "INVALID_JSON",
      "The AI returned malformed JSON. The paper was not saved.",
    );
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new AppError(
      502,
      "SCHEMA_VALIDATION",
      "The AI response did not match the required paper schema. The paper was not saved.",
      {
        details: result.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    );
  }

  return result.data;
};

export const buildSectionPlan = (
  questionTypes: {
    type: string;
    noOfQuestions: number;
    marks: number;
    bloom?: BloomDistribution;
  }[],
): SectionPlan[] =>
  questionTypes.map((item, index) => ({
    index,
    title: `Section ${String.fromCharCode(65 + index)}`,
    type: item.type,
    noOfQuestions: item.noOfQuestions,
    marks: item.marks,
    bloom: item.bloom,
  }));

export const validateSectionAgainstPlan = (
  section: StoredSection,
  plan: SectionPlan,
): StoredSection => {
  if (section.questions.length !== plan.noOfQuestions) {
    throw new AppError(
      502,
      "SCHEMA_VALIDATION",
      `Section ${plan.title} returned ${section.questions.length} questions; expected ${plan.noOfQuestions}.`,
    );
  }

  const badMarks = section.questions.some(
    (question) => question.marks !== plan.marks,
  );
  if (badMarks) {
    throw new AppError(
      502,
      "SCHEMA_VALIDATION",
      `Section ${plan.title} contains questions with the wrong mark value; expected ${plan.marks}.`,
    );
  }

  return section;
};

export const validatePaperAgainstPlan = (
  paper: StoredPaper,
  plan: SectionPlan[],
): void => {
  if (paper.sections.length !== plan.length) {
    throw new AppError(
      502,
      "SCHEMA_VALIDATION",
      `Paper has ${paper.sections.length} sections; expected ${plan.length}.`,
    );
  }

  paper.sections.forEach((section, index) => {
    const expected = plan[index];
    if (!expected) return;
    if (section.questions.length !== expected.noOfQuestions) {
      throw new AppError(
        502,
        "SCHEMA_VALIDATION",
        `Section ${expected.title} has ${section.questions.length} questions; expected ${expected.noOfQuestions}.`,
      );
    }
    if (section.questions.some((q) => q.marks !== expected.marks)) {
      throw new AppError(
        502,
        "SCHEMA_VALIDATION",
        `Section ${expected.title} has questions with unexpected marks.`,
      );
    }
  });
};
