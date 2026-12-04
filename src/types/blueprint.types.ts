import type { BloomDistribution } from "@/types/assignment.types";

export interface BlueprintSection {
  id?: string;
  title: string;
  questionType: string;
  questionCount: number;
  marksPerQuestion: number;
  bloom: BloomDistribution;
  instruction: string;
}

export interface Blueprint {
  _id: string;
  name: string;
  schoolName: string;
  examTitle: string;
  subject: string;
  grade: string;
  durationMinutes: number;
  totalMarks: number;
  totalQuestions: number;
  instructions: string;
  sections: BlueprintSection[];
  createdAt: string;
  updatedAt: string;
}

export interface BlueprintDraft {
  name: string;
  schoolName: string;
  examTitle: string;
  subject: string;
  grade: string;
  durationMinutes: number;
  instructions: string;
  sections: BlueprintSection[];
}

export interface BlueprintTemplate extends BlueprintDraft {
  key: string;
  description: string;
  level: string;
}
