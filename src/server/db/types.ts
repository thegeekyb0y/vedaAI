export interface QuestionTypeInput {
  type: string;
  noOfQuestions: number;
  marks: number;
  bloom?: BloomDistribution;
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

export type Difficulty = "Easy" | "Moderate" | "Challenging";
export type BloomLevel = "Remember" | "Understand" | "Apply" | "Analyze";

export interface BloomDistribution {
  remember: number;
  understand: number;
  apply: number;
  analyze: number;
}

export interface QuestionOption {
  label: string;
  text: string;
}

export interface StoredQuestion {
  id: string;
  questionNumber: number;
  questionType?: string;
  text: string;
  options?: QuestionOption[];
  difficulty: Difficulty;
  bloomLevel: BloomLevel;
  marks: number;
  answer: string;
  rubric?: string;
}

export interface SourceRef {
  documentId: string;
  documentTitle: string;
  pageStart: number;
  pageEnd: number;
  heading: string;
}

export interface StoredSection {
  title: string;
  instruction: string;
  totalMarks: number;
  questions: StoredQuestion[];
  sourceRefs?: SourceRef[];
}

export interface StoredPaper {
  sections: StoredSection[];
}

export interface SectionPlan {
  index: number;
  title: string;
  type: string;
  noOfQuestions: number;
  marks: number;
  bloom?: BloomDistribution;
}
