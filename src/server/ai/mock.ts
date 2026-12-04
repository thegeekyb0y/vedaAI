import "server-only";
import { randomUUID } from "node:crypto";
import type {
  BloomLevel,
  SectionPlan,
  StoredSection,
} from "@/server/db/types";

const BLOOM_CYCLE: BloomLevel[] = [
  "Remember",
  "Understand",
  "Apply",
  "Analyze",
];

/** Test-only deterministic provider. Never enabled on Vercel. */
export const aiMockEnabled = (): boolean =>
  process.env.AI_MOCK_MODE === "true" && process.env.VERCEL !== "1";

export const aiMockDelayMs = (): number => {
  const value = Number(process.env.AI_MOCK_DELAY_MS ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

export const mockSection = (plan: SectionPlan): StoredSection => ({
  title: plan.title,
  instruction: "Attempt all questions. Mock generation for E2E.",
  totalMarks: plan.noOfQuestions * plan.marks,
  questions: Array.from({ length: plan.noOfQuestions }, (_, index) => ({
    id: randomUUID(),
    questionNumber: 0,
    questionType: plan.type,
    text: `MOCK_QUESTION_${plan.index + 1}_${index + 1}: Explain the key idea ${index + 1} for ${plan.type.toLowerCase()}.`,
    options:
      plan.type === "Multiple Choice Questions"
        ? [
            { label: "A", text: "Option A" },
            { label: "B", text: "Option B" },
            { label: "C", text: "Option C" },
            { label: "D", text: "Option D" },
          ]
        : undefined,
    difficulty: index % 2 === 0 ? "Easy" : "Moderate",
    bloomLevel: BLOOM_CYCLE[index % BLOOM_CYCLE.length] ?? "Understand",
    marks: plan.marks,
    answer: `MOCK_ANSWER_${plan.index + 1}_${index + 1}: A complete mock answer.`,
    rubric: "Mock marking scheme: award full marks for a complete answer.",
  })),
});

export const mockSectionJson = (section: StoredSection): string =>
  JSON.stringify({
    section: {
      title: section.title,
      instruction: section.instruction,
      questions: section.questions.map((question) => ({
        text: question.text,
        options: question.options,
        difficulty: question.difficulty,
        bloomLevel: question.bloomLevel,
        marks: question.marks,
        answer: question.answer,
        rubric: question.rubric,
      })),
    },
  });

export const splitForStreaming = (value: string, size = 90): string[] => {
  const chunks: string[] = [];
  for (let index = 0; index < value.length; index += size) {
    chunks.push(value.slice(index, index + size));
  }
  return chunks;
};
