"use client";

import { useRef, useState } from "react";
import { deskCopy } from "@/lib/desk-copy";
import { DESK_ATTACHMENT_MAX_BYTES, DESK_ATTACHMENT_MAX_FILES } from "@/lib/desk-attachments";
import { ui } from "@/lib/ui";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DeskDropzone({
  files,
  onChange,
}: {
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  function addFiles(list: FileList | File[]) {
    const next = [...files];
    for (const file of Array.from(list)) {
      if (next.length >= DESK_ATTACHMENT_MAX_FILES) break;
      if (file.size > DESK_ATTACHMENT_MAX_BYTES) continue;
      next.push(file);
    }
    onChange(next);
  }

  return (
    <div>
      <div
        className={`rounded-xl border border-dashed px-4 py-6 text-center ${
          dragOver ? "border-accent bg-primary-50" : "border-slate-300 bg-surface"
        }`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          addFiles(event.dataTransfer.files);
        }}
      >
        <p className="text-sm text-slate-600">{deskCopy.dropHint}</p>
        <button
          type="button"
          className={`${ui.secondaryButton} mt-3`}
          onClick={() => inputRef.current?.click()}
        >
          {deskCopy.browse}
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="sr-only"
          aria-label={deskCopy.attachmentLabel}
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files);
            event.target.value = "";
          }}
        />
      </div>
      {files.length ? (
        <ul className="mt-3 space-y-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-surface px-3 py-2 text-sm"
            >
              <span className="min-w-0 truncate text-ink">
                {file.name} <span className="text-slate-500">({formatSize(file.size)})</span>
              </span>
              <button
                type="button"
                className="text-sm font-medium text-rose-700 hover:underline"
                onClick={() => onChange(files.filter((_, item) => item !== index))}
              >
                {deskCopy.remove}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
