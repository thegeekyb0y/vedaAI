"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  UploadCloud,
} from "lucide-react";
import { createSource } from "@/features/sources/api";
import { extractDocument, titleFromFileName } from "@/lib/extract-document";
import { getApiErrorMessage } from "@/lib/api";
import type { SourceDocument } from "@/types/source.types";

type UploadStatus = "extracting" | "uploading" | "ready" | "failed";

interface UploadItem {
  id: string;
  name: string;
  status: UploadStatus;
  error?: string;
}

interface SourceUploaderProps {
  compact?: boolean;
  onUploaded: (source: SourceDocument) => void;
  onBusyChange?: (busy: boolean) => void;
}

const statusLabel: Record<UploadStatus, string> = {
  extracting: "Extracting text",
  uploading: "Indexing passages",
  ready: "Ready",
  failed: "Failed",
};

export const SourceUploader = ({
  compact = false,
  onUploaded,
  onBusyChange,
}: SourceUploaderProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragging, setDragging] = useState(false);

  const busy = items.some(
    (item) => item.status === "extracting" || item.status === "uploading",
  );

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  const updateItem = (id: string, patch: Partial<UploadItem>) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const processFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    const queued: UploadItem[] = list.map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      status: "extracting",
    }));

    setItems((current) => [...current, ...queued]);

    for (let index = 0; index < list.length; index += 1) {
      const file = list[index];
      const item = queued[index];
      if (!file || !item) continue;

      try {
        const extracted = await extractDocument(file);
        updateItem(item.id, { status: "uploading" });

        const source = await createSource({
          title: titleFromFileName(file.name),
          fileName: extracted.fileName,
          mimeType: extracted.mimeType,
          sizeBytes: extracted.sizeBytes,
          pages: extracted.pages,
        });

        updateItem(item.id, { status: "ready" });
        onUploaded(source);
      } catch (error) {
        updateItem(item.id, {
          status: "failed",
          error: getApiErrorMessage(error, "Could not process this file"),
        });
      }
    }
  };

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={busy ? -1 : 0}
        aria-busy={busy}
        onClick={() => !busy && inputRef.current?.click()}
        onKeyDown={(event) => {
          if (busy) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!busy) void processFiles(event.dataTransfer.files);
        }}
        className={`rounded-[22px] border-2 border-dashed transition-colors ${
          dragging
            ? "border-primary bg-white"
            : "border-border-strong bg-surface-raised"
        } ${busy ? "cursor-wait opacity-80" : "cursor-pointer hover:border-primary"}`}
      >
        <div
          className={`flex flex-col items-center text-center ${compact ? "px-4 py-6" : "px-5 py-9"}`}
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm">
            {busy ? (
              <Loader2 size={20} className="animate-spin text-primary" />
            ) : (
              <UploadCloud size={20} className="text-primary" />
            )}
          </div>
          <p className="mt-3 text-[14px] font-semibold text-primary">
            {busy ? "Processing your sources…" : "Upload source documents"}
          </p>
          <p className="mt-1 max-w-md text-[12px] leading-5 text-secondary">
            PDF, TXT, or Markdown · up to 10 MB each · text is extracted in your
            browser
          </p>
          {!busy && (
            <span className="mt-4 inline-flex h-11 items-center rounded-full border border-border bg-white px-5 text-[12px] font-semibold text-primary">
              Browse files
            </span>
          )}
        </div>
      </div>

      {items.length > 0 && (
        <ul className="space-y-2" aria-live="polite">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-start gap-3 rounded-xl border border-border bg-white px-3 py-2.5"
            >
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-subtle">
                {item.status === "ready" ? (
                  <CheckCircle2 size={16} className="text-success" />
                ) : item.status === "failed" ? (
                  <AlertCircle size={16} className="text-danger" />
                ) : item.status === "uploading" ? (
                  <Loader2 size={16} className="animate-spin text-primary" />
                ) : (
                  <FileText size={16} className="text-secondary" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold text-primary">
                  {item.name}
                </p>
                <p
                  className={`text-[11px] ${
                    item.status === "failed" ? "text-danger" : "text-secondary"
                  }`}
                >
                  {item.error ?? statusLabel[item.status]}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files) void processFiles(event.target.files);
          event.target.value = "";
        }}
      />
    </div>
  );
};
