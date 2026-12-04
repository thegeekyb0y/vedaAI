import { AssignmentStatus, IGeneratedPaper } from "@/types/assignment.types";

export const formatAssignmentDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
};

export const getAssignmentTotals = (paper?: IGeneratedPaper | null) => {
  const sections = paper?.sections ?? [];

  const totalMarks = sections.reduce((sum, section) => sum + section.totalMarks, 0);
  const totalQuestions = sections.reduce(
    (sum, section) => sum + section.questions.length,
    0,
  );

  return { totalMarks, totalQuestions };
};

export const isAssignmentActive = (status?: AssignmentStatus) =>
  status === "pending" || status === "processing";
