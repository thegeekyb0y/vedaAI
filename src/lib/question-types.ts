export const QUESTION_TYPES = [
  "Multiple Choice Questions",
  "Short Answer Questions",
  "Long Answer Questions",
  "Diagram/Graph-Based Questions",
  "Numerical Problems",
  "True or False",
  "Fill in the Blanks",
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export const isQuestionType = (value: string): value is QuestionType =>
  (QUESTION_TYPES as readonly string[]).includes(value);
