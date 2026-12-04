import { apiFetch } from "@/lib/api";
import type {
  QuestionBankFilters,
  QuestionBankItem,
} from "@/types/question-bank.types";
import type { QuestionOption } from "@/types/assignment.types";

export interface SaveQuestionPayload {
  subject: string;
  topic?: string;
  grade?: string;
  questionType: string;
  difficulty: string;
  bloomLevel: string;
  text: string;
  options?: QuestionOption[];
  answer: string;
  rubric?: string;
  marks: number;
  tags?: string[];
  sourcePaperId?: string;
}

export const getQuestionBank = async (
  filters: QuestionBankFilters = {},
): Promise<QuestionBankItem[]> => {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.subject) params.set("subject", filters.subject);
  if (filters.difficulty) params.set("difficulty", filters.difficulty);
  if (filters.bloomLevel) params.set("bloomLevel", filters.bloomLevel);
  if (filters.limit) params.set("limit", String(filters.limit));
  if (filters.offset) params.set("offset", String(filters.offset));

  const response = await apiFetch<{ items: QuestionBankItem[] }>(
    `/api/question-bank?${params.toString()}`,
  );
  return response.items;
};

export const saveQuestion = async (
  payload: SaveQuestionPayload,
): Promise<QuestionBankItem> =>
  apiFetch<QuestionBankItem>("/api/question-bank", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const deleteQuestion = async (id: string): Promise<void> =>
  apiFetch<void>(`/api/question-bank/${id}`, { method: "DELETE" });
