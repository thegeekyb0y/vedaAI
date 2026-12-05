import "server-only";
import { z } from "zod";
import {
  MAX_DOCUMENT_CHARS,
  MAX_DOCUMENT_FILE_BYTES,
  MAX_DOCUMENT_PAGES,
} from "@/lib/extract-document";

const pageSchema = z
  .object({
    pageNumber: z.number().int().min(1).max(10_000),
    text: z.string().min(1).max(100_000),
  })
  .strict();

export const createSourceSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(200),
    fileName: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(1).max(120),
    sizeBytes: z.number().int().min(1).max(MAX_DOCUMENT_FILE_BYTES),
    subject: z.string().trim().max(120).default(""),
    grade: z.string().trim().max(60).default(""),
    pages: z.array(pageSchema).min(1).max(MAX_DOCUMENT_PAGES),
  })
  .strict()
  .refine(
    (value) =>
      value.pages.reduce((sum, page) => sum + page.text.length, 0) <=
      MAX_DOCUMENT_CHARS,
    { message: "Source text exceeds the 600,000 character limit" },
  );

export const listSourcesQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
});

export const sourceIdSchema = z.object({
  id: z.string().uuid("Invalid source id"),
});

export type CreateSourceInput = z.infer<typeof createSourceSchema>;
