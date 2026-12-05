export type SourceStatus = "processing" | "ready" | "failed";

export interface SourceDocument {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  subject: string;
  grade: string;
  pageCount: number;
  charCount: number;
  chunkCount: number;
  status: SourceStatus;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SourceChunkPreview {
  chunkIndex: number;
  pageStart: number;
  pageEnd: number;
  heading: string;
  content: string;
}

export interface SourceDetail extends SourceDocument {
  preview: SourceChunkPreview[];
}

export interface SourcePageInput {
  pageNumber: number;
  text: string;
}

export interface CreateSourcePayload {
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  subject?: string;
  grade?: string;
  pages: SourcePageInput[];
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface ExtractedDocument {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pages: ExtractedPage[];
  totalChars: number;
  truncated: boolean;
}

export interface SourceRef {
  documentId: string;
  documentTitle: string;
  pageStart: number;
  pageEnd: number;
  heading: string;
}
