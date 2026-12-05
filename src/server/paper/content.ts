import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type {
  BloomLevel,
  Difficulty,
  QuestionOption,
  SourceRef,
  StoredPaper,
  StoredQuestion,
  StoredSection,
} from "@/server/db/types";

export const BLOOM_LEVELS = [
  "Remember",
  "Understand",
  "Apply",
  "Analyze",
] as const;

export const DIFFICULTIES = ["Easy", "Moderate", "Challenging"] as const;

export const bloomLevelSchema = z.enum(BLOOM_LEVELS);

export const bloomDistributionSchema = z
  .object({
    remember: z.number().int().min(0).max(100),
    understand: z.number().int().min(0).max(100),
    apply: z.number().int().min(0).max(100),
    analyze: z.number().int().min(0).max(100),
  })
  .strict()
  .refine(
    (value) =>
      value.remember + value.understand + value.apply + value.analyze === 100,
    { message: "Bloom's distribution must total 100%" },
  );

export const questionOptionSchema = z
  .object({
    label: z.string().trim().min(1).max(2),
    text: z.string().trim().min(1).max(500),
  })
  .strict();

export const editableQuestionSchema = z
  .object({
    id: z.string().trim().min(1).max(100).optional(),
    questionNumber: z.number().int().min(0).optional(),
    questionType: z.string().trim().max(80).optional(),
    text: z.string().trim().min(1).max(2000),
    options: z.array(questionOptionSchema).min(2).max(6).optional(),
    difficulty: z.enum(DIFFICULTIES),
    bloomLevel: bloomLevelSchema.optional(),
    marks: z.number().int().min(1).max(100),
    answer: z.string().trim().min(1).max(4000),
    rubric: z.string().trim().max(2000).optional(),
  })
  .strict();

export const sourceRefSchema = z
  .object({
    documentId: z.string().uuid(),
    documentTitle: z.string().trim().min(1).max(200),
    pageStart: z.number().int().min(1).max(10_000),
    pageEnd: z.number().int().min(1).max(10_000),
    heading: z.string().trim().max(200),
  })
  .strict();

export const editableSectionSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    instruction: z.string().trim().max(500).optional().default(""),
    totalMarks: z.number().optional(),
    sourceRefs: z.array(sourceRefSchema).max(20).optional(),
    questions: z.array(editableQuestionSchema).min(1).max(50),
  })
  .strict();

export type EditablePaper = {
  sections: z.infer<typeof editableSectionSchema>[];
};

interface QuestionLike {
  id?: string;
  questionNumber?: number;
  questionType?: string;
  text: string;
  options?: QuestionOption[];
  difficulty: Difficulty;
  bloomLevel?: BloomLevel;
  marks: number;
  answer: string;
  rubric?: string;
}

interface SectionLike {
  title: string;
  instruction?: string;
  sourceRefs?: SourceRef[];
  questions: QuestionLike[];
}

const OPTION_PATTERN = /\(([a-d])\)\s*([^(\n]+)/gi;

export const parseOptionsFromText = (
  text: string,
): { stem: string; options: QuestionOption[] } | null => {
  const first = text.search(/\(a\)/i);
  if (first === -1) return null;

  const matches = [...text.matchAll(OPTION_PATTERN)];
  if (matches.length < 2) return null;

  return {
    stem: text.slice(0, first).trim(),
    options: matches.map((match, index) => ({
      label: (match[1] ?? String.fromCharCode(65 + index)).toUpperCase(),
      text: (match[2] ?? "").trim(),
    })),
  };
};

const normalizeOptions = (options: QuestionOption[]): QuestionOption[] =>
  options.map((option, index) => ({
    label:
      option.label.trim().replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase() ||
      String.fromCharCode(65 + index),
    text: option.text.trim(),
  }));

export const normalizeQuestion = (
  question: QuestionLike,
  id: string,
  questionNumber: number,
): StoredQuestion => {
  const parsed = parseOptionsFromText(question.text);
  const options = question.options?.length
    ? normalizeOptions(question.options)
    : parsed?.options;

  return {
    id: question.id ?? id,
    questionNumber,
    questionType: question.questionType,
    text: parsed ? parsed.stem : question.text.trim(),
    options: options?.length ? options : undefined,
    difficulty: question.difficulty,
    bloomLevel: question.bloomLevel ?? "Understand",
    marks: question.marks,
    answer: question.answer.trim(),
    rubric: question.rubric?.trim() || undefined,
  };
};

export interface NormalizedPaper {
  content: StoredPaper;
  totalMarks: number;
  questionCount: number;
}

const normalizeSections = (
  sections: SectionLike[],
  idFor: (sectionIndex: number, questionIndex: number) => string,
): NormalizedPaper => {
  let questionNumber = 1;
  let totalMarks = 0;

  const normalizedSections: StoredSection[] = sections.map(
    (section, sectionIndex) => {
      const questions = section.questions.map((question, questionIndex) =>
        normalizeQuestion(
          question,
          idFor(sectionIndex, questionIndex),
          questionNumber++,
        ),
      );

      const sectionMarks = questions.reduce(
        (sum, question) => sum + question.marks,
        0,
      );
      totalMarks += sectionMarks;

      return {
        title: section.title.trim(),
        instruction: section.instruction?.trim() || "Attempt all questions.",
        totalMarks: sectionMarks,
        sourceRefs: section.sourceRefs?.length ? section.sourceRefs : undefined,
        questions,
      };
    },
  );

  return {
    content: { sections: normalizedSections },
    totalMarks,
    questionCount: questionNumber - 1,
  };
};

/** Used when editing/saving: missing IDs become stable random UUIDs. */
export const normalizeEditablePaper = (
  input: EditablePaper,
): NormalizedPaper =>
  normalizeSections(input.sections, () => randomUUID());

/**
 * Used when reading old versions: IDs are deterministic and stable across
 * reads, so the editor can target a question before the first save.
 */
export const normalizeStoredPaper = (paper: StoredPaper): NormalizedPaper =>
  normalizeSections(paper.sections as SectionLike[], (sectionIndex, index) =>
    `legacy-${sectionIndex + 1}-${index + 1}`,
  );
