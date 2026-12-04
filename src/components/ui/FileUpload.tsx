"use client";

import { ChangeEvent, DragEvent, useRef, useState } from "react";
import { UploadCloud } from "lucide-react";

interface FileUploadProps {
  accept?: string;
  disabled?: boolean;
  error?: string;
  fileName?: string;
  hint?: string;
  isUploaded?: boolean;
  progress?: number;
  statusText?: string;
  onFileSelect: (file: File) => void;
}

export const FileUpload = ({
  accept = ".pdf,.txt,.md",
  disabled = false,
  error,
  fileName,
  hint = "PDF or TXT · up to 10 MB · text is extracted in your browser",
  isUploaded = false,
  progress,
  statusText,
  onFileSelect,
}: FileUploadProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const pickFile = (file?: File | null) => {
    if (!file || disabled) return;
    onFileSelect(file);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    pickFile(event.dataTransfer.files?.[0]);
  };

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    pickFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const isBusy = typeof progress === "number" && !isUploaded;
  const isExtracting = !isBusy && Boolean(statusText) && !isUploaded;

  return (
    <div className="space-y-2">
      {/* Drop zone */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-busy={isBusy || isExtracting}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        className={`rounded-[20px] border-2 border-dashed py-10 text-center transition-all ${
          isDragging
            ? "border-primary bg-white"
            : "border-[#d5d5d5] bg-[#f5f5f5]"
        } ${disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer"}`}
      >
        {/* Icon */}
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-sm">
          <UploadCloud size={22} className="text-primary" />
        </div>

        {/* Text */}
        <p className="text-sm font-semibold text-primary">
          {isBusy || isExtracting
            ? (statusText ?? `Processing… ${progress ?? ""}%`)
            : isUploaded && fileName
              ? fileName
              : "Choose a file or drag & drop it here"}
        </p>
        <p className="mt-1 text-sm text-muted">{hint}</p>

        {/* Progress bar */}
        {isBusy && (
          <div className="mx-auto mt-4 max-w-xs px-6">
            <div className="h-1.5 overflow-hidden rounded-full bg-border">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Browse / Replace button */}
        {!isBusy && !isExtracting && (
          <div className="mt-5">
            <span className="inline-flex items-center rounded-full border border-border bg-white px-5 py-2 text-sm font-medium text-primary">
              {isUploaded ? "Replace File" : "Browse Files"}
            </span>
          </div>
        )}

        {/* Extracted checkmark */}
        {isUploaded && fileName && (
          <p className="mt-2 text-xs text-emerald-600">
            ✓ Text extracted from {fileName}
          </p>
        )}
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={onInputChange}
      />
    </div>
  );
};
