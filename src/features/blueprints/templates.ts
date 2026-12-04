import type { BlueprintTemplate } from "@/types/blueprint.types";

export const BLUEPRINT_TEMPLATES: BlueprintTemplate[] = [
  {
    key: "cbse-board",
    name: "CBSE / Board Standard",
    description:
      "Balanced board-style paper with objective, short-answer, and long-answer sections.",
    level: "Grades 9–12 · 3 hours",
    schoolName: "",
    examTitle: "Term Examination",
    subject: "",
    grade: "10",
    durationMinutes: 180,
    instructions:
      "All questions are compulsory. Write answers in the space provided. Marks are indicated against each question.",
    sections: [
      {
        title: "Section A — Objective",
        questionType: "Multiple Choice Questions",
        questionCount: 10,
        marksPerQuestion: 1,
        bloom: { remember: 50, understand: 40, apply: 10, analyze: 0 },
        instruction: "Choose the correct option. Each question carries 1 mark.",
      },
      {
        title: "Section B — Short Answer",
        questionType: "Short Answer Questions",
        questionCount: 5,
        marksPerQuestion: 3,
        bloom: { remember: 20, understand: 40, apply: 30, analyze: 10 },
        instruction: "Answer in 60–80 words. Each question carries 3 marks.",
      },
      {
        title: "Section C — Long Answer",
        questionType: "Long Answer Questions",
        questionCount: 3,
        marksPerQuestion: 5,
        bloom: { remember: 0, understand: 30, apply: 40, analyze: 30 },
        instruction: "Answer in 150–200 words. Each question carries 5 marks.",
      },
    ],
  },
  {
    key: "university-mid-sem",
    name: "University Mid-Sem",
    description:
      "Higher-education mix with application-heavy short answers and a case study.",
    level: "Undergraduate · 90 minutes",
    schoolName: "",
    examTitle: "Mid-Semester Examination",
    subject: "",
    grade: "Semester 4",
    durationMinutes: 90,
    instructions:
      "Attempt all sections. Calculators are permitted. Clearly label diagrams and assumptions.",
    sections: [
      {
        title: "Section A — Concepts",
        questionType: "Multiple Choice Questions",
        questionCount: 10,
        marksPerQuestion: 2,
        bloom: { remember: 30, understand: 40, apply: 20, analyze: 10 },
        instruction: "Select the best option. Each question carries 2 marks.",
      },
      {
        title: "Section B — Analytical",
        questionType: "Short Answer Questions",
        questionCount: 4,
        marksPerQuestion: 5,
        bloom: { remember: 10, understand: 30, apply: 40, analyze: 20 },
        instruction: "Justify your reasoning. Each question carries 5 marks.",
      },
      {
        title: "Section C — Case Study",
        questionType: "Diagram/Graph-Based Questions",
        questionCount: 2,
        marksPerQuestion: 10,
        bloom: { remember: 0, understand: 20, apply: 40, analyze: 40 },
        instruction:
          "Analyse the scenario and support your answer with a diagram. Each question carries 10 marks.",
      },
    ],
  },
  {
    key: "quick-quiz",
    name: "Quick 20-Mark Quiz",
    description:
      "A fast classroom check-in: five objective questions and three short answers.",
    level: "Any grade · 30 minutes",
    schoolName: "",
    examTitle: "Class Quiz",
    subject: "",
    grade: "",
    durationMinutes: 30,
    instructions: "Attempt all questions. Each question carries the marks shown.",
    sections: [
      {
        title: "Section A — Quick Check",
        questionType: "Multiple Choice Questions",
        questionCount: 5,
        marksPerQuestion: 1,
        bloom: { remember: 40, understand: 40, apply: 20, analyze: 0 },
        instruction: "Choose the correct option. Each question carries 1 mark.",
      },
      {
        title: "Section B — Explain",
        questionType: "Short Answer Questions",
        questionCount: 3,
        marksPerQuestion: 5,
        bloom: { remember: 0, understand: 40, apply: 40, analyze: 20 },
        instruction: "Answer in 2–3 sentences. Each question carries 5 marks.",
      },
    ],
  },
];

export const getTemplate = (key?: string | null) =>
  BLUEPRINT_TEMPLATES.find((template) => template.key === key);
