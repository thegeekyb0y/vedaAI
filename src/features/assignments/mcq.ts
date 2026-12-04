import type { QuestionOption } from "@/types/assignment.types";

export interface ParsedMcq {
  stem: string;
  options: QuestionOption[];
}

export const parseMcqOptions = (text: string): ParsedMcq | null => {
  const first = text.search(/\(a\)/i);
  if (first === -1) return null;

  const matches = [...text.matchAll(/\(([a-d])\)\s*([^(\n]+)/gi)];
  if (matches.length < 2) return null;

  return {
    stem: text.slice(0, first).trim(),
    options: matches.map((match, index) => ({
      label: (match[1] ?? String.fromCharCode(65 + index)).toUpperCase(),
      text: (match[2] ?? "").trim(),
    })),
  };
};

export const getQuestionOptions = (question: {
  text: string;
  options?: QuestionOption[];
}): ParsedMcq | null => {
  if (question.options?.length) {
    return { stem: question.text, options: question.options };
  }
  return parseMcqOptions(question.text);
};
