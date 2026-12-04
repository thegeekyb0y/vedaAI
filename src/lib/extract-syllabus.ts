export const MAX_SYLLABUS_CHARS = 15_000;
export const MAX_SYLLABUS_FILE_BYTES = 10 * 1024 * 1024;

export interface SyllabusExtraction {
  text: string;
  totalChars: number;
  truncated: boolean;
  fileName: string;
}

const normalize = (value: string): string =>
  value
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const extractPdfText = async (file: File): Promise<string> => {
  const pdfjs = await import("pdfjs-dist");

  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const document = await loadingTask.promise;

  const pages: string[] = [];
  let collected = 0;

  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      pages.push(text);
      collected += text.length;
      if (collected > MAX_SYLLABUS_CHARS * 1.5) break;
    }
  } finally {
    await loadingTask.destroy();
  }

  return pages.join("\n\n");
};

const extractPlainText = async (file: File): Promise<string> => file.text();

/**
 * Extracts syllabus text in the browser. File bytes never leave the device;
 * only the capped text is sent to the API.
 */
export const extractSyllabusText = async (
  file: File,
): Promise<SyllabusExtraction> => {
  if (file.size > MAX_SYLLABUS_FILE_BYTES) {
    throw new Error("File is larger than 10 MB");
  }

  const isPdf =
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf");
  const isText =
    file.type === "text/plain" ||
    file.type === "text/markdown" ||
    /\.(txt|md|markdown)$/i.test(file.name);

  if (!isPdf && !isText) {
    throw new Error("Only PDF, TXT, or Markdown files are supported");
  }

  const raw = isPdf ? await extractPdfText(file) : await extractPlainText(file);
  const normalized = normalize(raw);

  if (!normalized) {
    throw new Error(
      "No selectable text was found. Scanned PDFs need OCR before upload.",
    );
  }

  return {
    text: normalized.slice(0, MAX_SYLLABUS_CHARS),
    totalChars: normalized.length,
    truncated: normalized.length > MAX_SYLLABUS_CHARS,
    fileName: file.name,
  };
};
