import type { SourceDocument, SourceRef } from "./source.types";

export type BloomLevel = "Remember" | "Understand" | "Apply" | "Analyze";
export type Difficulty = "Easy" | "Moderate" | "Challenging";
export type AssignmentStatus = "pending" | "processing" | "done" | "failed";

export interface BloomDistribution {
  remember: number;
  understand: number;
  apply: number;
  analyze: number;
}

export const EMPTY_BLOOM: BloomDistribution = {
  remember: 25,
  understand: 40,
  apply: 25,
  analyze: 10,
};

export interface QuestionOption {
  label: string;
  text: string;
}

export interface QuestionTypeInput {
  type: string;
  noOfQuestions: number;
  marks: number;
  bloom?: BloomDistribution;
}

export type IQuestionTypeInput = QuestionTypeInput;

export interface IQuestion {
  id: string;
  questionNumber: number;
  questionType?: string;
  text: string;
  options?: QuestionOption[];
  difficulty: "Easy" | "Moderate" | "Challenging";
  bloomLevel: BloomLevel;
  marks: number;
  answer: string;
  rubric?: string;
}

export interface ISection {
  title: string;
  instruction: string;
  totalMarks: number;
  questions: IQuestion[];
  sourceRefs?: SourceRef[];
}

export interface IGeneratedPaper {
  sections: ISection[];
}

export interface PaperMeta {
  schoolName: string;
  subject: string;
  className: string;
  section: string;
  timeAllowed: string;
  maxMarks: string;
  instructions: string;
}

export interface AssignmentError {
  code: string;
  message: string;
  retryable?: boolean;
}

export interface ActiveRun {
  id: string;
  status: "queued" | "running";
  nextSection: number;
  totalSections: number;
  sections?: ISection[];
}

export interface IAssignment {
  _id: string;
  title: string;
  dueDate: string;
  questionTypes: QuestionTypeInput[];
  additionalInstructions?: string;
  syllabusText?: string;
  paperMeta?: PaperMeta | null;
  status: "pending" | "processing" | "done" | "failed";
  result?: IGeneratedPaper;
  version?: number;
  versionId?: string;
  totalMarks?: number;
  questionCount?: number;
  error?: AssignmentError;
  activeRun?: ActiveRun;
  sources?: SourceDocument[];
  createdAt: string;
  updatedAt: string;
}

export interface Credits {
  balance: number;
  reserved: number;
  costPerGeneration: number;
}
