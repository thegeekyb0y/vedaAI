import "server-only";
import { randomUUID } from "node:crypto";
import Groq from "groq-sdk";
import { getEnv } from "@/lib/env";
import { AppError, classifyProviderError, isAppError } from "@/server/errors";
import type {
  PaperMeta,
  SectionPlan,
  StoredSection,
} from "@/server/db/types";
import {
  parseStrictJson,
  sectionResponseSchema,
  validateSectionAgainstPlan,
} from "./schema";
import { SYSTEM_PROMPT, buildSectionPrompt } from "./prompts";
import {
  aiMockDelayMs,
  aiMockEnabled,
  mockSection,
  mockSectionJson,
  splitForStreaming,
} from "./mock";
import type { RetrievedPassage } from "@/server/sources/retrieve";

let client: Groq | null = null;

const getClient = (): Groq => {
  if (!client) {
    client = new Groq({
      apiKey: getEnv().GROQ_API_KEY,
      timeout: 25_000,
      maxRetries: 0,
    });
  }
  return client;
};

export interface GenerateSectionArgs {
  paper: {
    title: string;
    paperMeta: PaperMeta | null;
    additionalInstructions: string;
    syllabusText: string;
    sourcePassages?: RetrievedPassage[];
  };
  plan: SectionPlan;
  totalSections: number;
  signal: AbortSignal;
  onDelta?: (text: string) => void;
}

/**
 * Generates one section with a bounded call. Truncation, invalid JSON, or a
 * schema mismatch throws — the caller refunds the credit and saves nothing.
 */
export const generateSection = async (
  args: GenerateSectionArgs,
): Promise<StoredSection> => {
  if (aiMockEnabled()) {
    const section = mockSection(args.plan);
    const delay = aiMockDelayMs();

    for (const chunk of splitForStreaming(mockSectionJson(section))) {
      args.onDelta?.(chunk);
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    return section;
  }

  const maxTokens = Math.min(4096, 500 + args.plan.noOfQuestions * 380);

  try {
    const stream = await getClient().chat.completions.create(
      {
        model: getEnv().GROQ_MODEL,
        temperature: 0.4,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: buildSectionPrompt(
              args.paper,
              args.plan,
              args.totalSections,
            ),
          },
        ],
        stream: true,
      },
      { signal: args.signal },
    );

    let raw = "";
    let finishReason: string | null = null;

    for await (const chunk of stream) {
      const choice = chunk.choices?.[0];
      const delta = choice?.delta?.content;
      if (delta) {
        raw += delta;
        args.onDelta?.(delta);
      }
      if (choice?.finish_reason) {
        finishReason = choice.finish_reason;
      }
    }

    if (finishReason === "length") {
      throw new AppError(
        502,
        "TRUNCATED",
        "The AI response was truncated before the section was complete. The paper was not saved.",
        { retryable: true },
      );
    }

    if (!raw.trim()) {
      throw new AppError(
        502,
        "PROVIDER_ERROR",
        "The AI returned an empty response. The paper was not saved.",
        { retryable: true },
      );
    }

    const parsed = parseStrictJson(raw, sectionResponseSchema);

    const section: StoredSection = {
      title: args.plan.title,
      instruction: parsed.section.instruction || "Attempt all questions",
      totalMarks: parsed.section.questions.reduce(
        (sum, question) => sum + question.marks,
        0,
      ),
      questions: parsed.section.questions.map((question) => ({
        id: randomUUID(),
        questionNumber: 0,
        questionType: args.plan.type,
        text: question.text,
        options: question.options?.map((option) => ({
          label: option.label.toUpperCase(),
          text: option.text,
        })),
        difficulty: question.difficulty,
        bloomLevel: question.bloomLevel ?? "Understand",
        marks: question.marks,
        answer: question.answer,
        rubric: question.rubric,
      })),
    };

    return validateSectionAgainstPlan(section, args.plan);
  } catch (error) {
    if (isAppError(error)) throw error;
    throw classifyProviderError(error);
  }
};
