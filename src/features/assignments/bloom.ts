import type { BloomLevel } from "@/types/assignment.types";

export const BLOOM_LEVELS: BloomLevel[] = [
  "Remember",
  "Understand",
  "Apply",
  "Analyze",
];

export const BLOOM_TONE: Record<BloomLevel, string> = {
  Remember: "bg-sky-50 text-sky-700",
  Understand: "bg-emerald-50 text-emerald-700",
  Apply: "bg-amber-50 text-amber-800",
  Analyze: "bg-violet-50 text-violet-700",
};
