import "server-only";
import type { ExtractedPage } from "@/types/source.types";

const TARGET_CHARS = 1_200;
const MAX_CHARS = 1_800;
const MIN_CHARS = 40;

export interface SourceChunkInput {
  chunkIndex: number;
  pageStart: number;
  pageEnd: number;
  heading: string;
  content: string;
  charCount: number;
}

const splitLongParagraph = (paragraph: string): string[] => {
  if (paragraph.length <= MAX_CHARS) return [paragraph];

  const sentences = paragraph.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [
    paragraph,
  ];
  const parts: string[] = [];
  let current = "";

  const pushWordSplit = (value: string) => {
    for (let index = 0; index < value.length; index += MAX_CHARS) {
      parts.push(value.slice(index, index + MAX_CHARS));
    }
  };

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    if (trimmed.length > MAX_CHARS) {
      if (current) {
        parts.push(current.trim());
        current = "";
      }
      pushWordSplit(trimmed);
      continue;
    }

    if ((current + " " + trimmed).trim().length > MAX_CHARS) {
      if (current) parts.push(current.trim());
      current = trimmed;
    } else {
      current = `${current} ${trimmed}`.trim();
    }
  }

  if (current) parts.push(current.trim());
  return parts.filter(Boolean);
};

const headingFor = (content: string): string => {
  const firstLine = content.split("\n")[0]?.trim() ?? "";
  if (
    firstLine.length > 3 &&
    firstLine.length <= 100 &&
    !/[.!?]$/.test(firstLine)
  ) {
    return firstLine;
  }
  const compact = content.replace(/\s+/g, " ").trim();
  return compact.slice(0, 80);
};

export const chunkPages = (pages: ExtractedPage[]): SourceChunkInput[] => {
  const chunks: SourceChunkInput[] = [];
  let chunkIndex = 0;

  for (const page of pages) {
    const normalized = page.text
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    if (!normalized) continue;

    const paragraphs = normalized
      .split(/\n{2,}/)
      .flatMap((paragraph) => splitLongParagraph(paragraph.trim()))
      .filter((paragraph) => paragraph.length >= MIN_CHARS);

    let buffer: string[] = [];
    let bufferLength = 0;

    const flush = () => {
      const content = buffer.join("\n\n").trim();
      if (content.length < MIN_CHARS) {
        buffer = [];
        bufferLength = 0;
        return;
      }

      chunks.push({
        chunkIndex,
        pageStart: page.pageNumber,
        pageEnd: page.pageNumber,
        heading: headingFor(content),
        content,
        charCount: content.length,
      });
      chunkIndex += 1;
      buffer = [];
      bufferLength = 0;
    };

    for (const paragraph of paragraphs) {
      if (bufferLength + paragraph.length > MAX_CHARS && buffer.length > 0) {
        flush();
      }

      buffer.push(paragraph);
      bufferLength += paragraph.length + 2;

      if (bufferLength >= TARGET_CHARS) {
        flush();
      }
    }

    if (buffer.length > 0) flush();
  }

  return chunks;
};
