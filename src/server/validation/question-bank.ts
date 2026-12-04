import "server-only";
import { z } from "zod";
import { QUESTION_TYPES } from "@/lib/question-types";
import { BLOOM_LEVELS, DIFFICULTIES, questionOptionSchema } from "@/server/paper/content";

export const questionBankInputSchema = z
  .object({
    subject: z.string().trim().min(1, "Subject is required").max(120),
    topic: z.string().trim().max(120).optional().default(""),
    grade: z.string().trim().max(60).optional().default(""),
    questionType: z.enum(QUESTION_TYPES),
    difficulty: z.enum(DIFFICULTIES),
    bloomLevel: z.enum(BLOOM_LEVELS),
    text: z.string().trim().min(1).max(2000),
    options: z.array(questionOptionSchema).min(2).max(6).optional(),
    answer: z.string().trim().min(1).max(4000),
    rubric: z.string().trim().max(2000).optional().default(""),
    marks: z.number().int().min(1).max(100),
    tags: z.array(z.string().trim().min(1).max(30)).max(10).optional().default([]),
    sourcePaperId: z.string().uuid().optional(),
  })
  .strict();

export const questionBankQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  subject: z.string().trim().max(120).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  bloomLevel: z.enum(BLOOM_LEVELS).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type QuestionBankInput = z.infer<typeof questionBankInputSchema>;
