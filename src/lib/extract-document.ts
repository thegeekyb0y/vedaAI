import type {
  ExtractedDocument,
  ExtractedPage,
} from "@/types/source.types";

export const MAX_DOCUMENT_CHARS = 600_000;
export const MAX_DOCUMENT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENT_PAGES = 400;

const normalize = (value: string): string =>
  value
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const extractPdfPages = async (file: File): Promise<ExtractedPage[]> => {
  const pdfjs = await import("pdfjs-dist");

  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const document = await loadingTask.promise;
  const pages: ExtractedPage[] = [];
  let collected = 0;

  try {
    const pageLimit = Math.min(document.numPages, MAX_DOCUMENT_PAGES);

    for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = normalize(
        content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" "),
      );

      if (!text) continue;

      const remaining = MAX_DOCUMENT_CHARS - collected;
      if (remaining <= 0) break;

      pages.push({
        pageNumber,
        text: text.length > remaining ? text.slice(0, remaining) : text,
      });
      collected += Math.min(text.length, remaining);

      if (collected >= MAX_DOCUMENT_CHARS) break;
    }
  } finally {
    await loadingTask.destroy();
  }

  return pages;
};

const extractTextPages = async (file: File): Promise<ExtractedPage[]> => {
  const text = normalize(await file.text());
  if (!text) return [];

  return [
    {
      pageNumber: 1,
      text: text.slice(0, MAX_DOCUMENT_CHARS),
    },
  ];
};

export const titleFromFileName = (fileName: string): string => {
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  if (!base) return "Untitled source";
  return base.replace(/\b\w/g, (character) => character.toUpperCase());
};

/**
 * Extracts text in the browser. Original files never leave the device; only
 * the extracted pages are sent to the API for chunking and indexing.
 */
export const extractDocument = async (
  file: File,
): Promise<ExtractedDocument> => {
  if (file.size > MAX_DOCUMENT_FILE_BYTES) {
    throw new Error("File is larger than 10 MB");
  }

  const lowerName = file.name.toLowerCase();
  const isPdf =
    file.type === "application/pdf" || lowerName.endsWith(".pdf");
  const isText =
    file.type === "text/plain" ||
    file.type === "text/markdown" ||
    /\.(txt|md|markdown)$/.test(lowerName);

  if (!isPdf && !isText) {
    throw new Error("Only PDF, TXT, or Markdown files are supported");
  }

  const pages = isPdf
    ? await extractPdfPages(file)
    : await extractTextPages(file);

  const totalChars = pages.reduce((sum, page) => sum + page.text.length, 0);

  if (totalChars === 0) {
    throw new Error(
      "No selectable text was found. Scanned PDFs need OCR before upload.",
    );
  }

  return {
    fileName: file.name,
    mimeType: isPdf ? "application/pdf" : file.type || "text/plain",
    sizeBytes: file.size,
    pages,
    totalChars,
    truncated: totalChars >= MAX_DOCUMENT_CHARS,
  };
};
