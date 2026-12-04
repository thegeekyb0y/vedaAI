import type {
  BloomLevel,
  IQuestion,
} from "@/types/assignment.types";

export interface QuestionBankItem {
  _id: string;
  subject: string;
  topic: string;
  grade: string;
  questionType: string;
  difficulty: IQuestion["difficulty"];
  bloomLevel: BloomLevel;
  text: string;
  options?: IQuestion["options"];
  answer: string;
  rubric: string;
  marks: number;
  tags: string[];
  sourcePaperId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionBankFilters {
  q?: string;
  subject?: string;
  difficulty?: string;
  bloomLevel?: string;
  limit?: number;
  offset?: number;
}
