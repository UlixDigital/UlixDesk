/** Desk attachment size, count, and MIME allowlist. */

export const DESK_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const DESK_ATTACHMENT_MAX_FILES = 10;

export const DESK_ATTACHMENT_MIME_ALLOWLIST = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/csv",
  "application/zip",
  "application/x-zip-compressed",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

const ALLOWED = new Set<string>(DESK_ATTACHMENT_MIME_ALLOWLIST);

const EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  zip: "application/zip",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const DESK_SAFE_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

export function deskFileExtension(fileName: string) {
  const base = fileName.split(/[/\\]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1).toLowerCase();
}

export function resolveDeskAttachmentMime(fileName: string, declaredType: string) {
  const declared = declaredType.trim().toLowerCase();
  if (declared && declared !== "application/octet-stream" && ALLOWED.has(declared)) {
    return declared;
  }
  const fromExt = EXT_TO_MIME[deskFileExtension(fileName)];
  return fromExt ?? declared;
}

export function sanitizeDeskFileName(fileName: string) {
  const base = (fileName.split(/[/\\]/).pop() ?? "attachment").replace(/[\u0000-\u001F\u007F]/g, "");
  const cleaned = base.replace(/[<>:"|?*]/g, "_").trim() || "attachment";
  return cleaned.slice(0, 180);
}

export type DeskAttachmentCheck =
  | { ok: true; fileName: string; mimeType: string; sizeBytes: number }
  | { ok: false; error: string };

export function validateDeskAttachment(input: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  existingCount: number;
  incomingCount?: number;
  /** Names the record in the count limit message. */
  subject?: "ticket" | "task";
}): DeskAttachmentCheck {
  const incomingCount = input.incomingCount ?? 1;
  if (input.existingCount + incomingCount > DESK_ATTACHMENT_MAX_FILES) {
    const subject = input.subject ?? "ticket";
    return { ok: false, error: `A ${subject} can have at most ${DESK_ATTACHMENT_MAX_FILES} attachments.` };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, error: "Choose a file to upload." };
  }
  if (input.sizeBytes > DESK_ATTACHMENT_MAX_BYTES) {
    return { ok: false, error: "Each attachment must be 5 MB or smaller." };
  }
  const fileName = sanitizeDeskFileName(input.fileName);
  const mimeType = resolveDeskAttachmentMime(fileName, input.mimeType);
  if (!ALLOWED.has(mimeType)) {
    return { ok: false, error: "That file type is not allowed." };
  }
  return { ok: true, fileName, mimeType, sizeBytes: input.sizeBytes };
}

export function deskAttachmentDisposition(mimeType: string) {
  return DESK_SAFE_IMAGE_MIMES.has(mimeType) ? "inline" : "attachment";
}

/** Images open inline and everything else downloads. Used by ticket and task files. */
export function deskAttachmentResponse(file: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  content: Uint8Array;
}) {
  const fileName = sanitizeDeskFileName(file.fileName).replace(/"/g, "");
  // Header values must be Latin-1, so other names travel in `filename*`.
  const ascii = fileName.replace(/[^\x20-\x7E]/g, "_");
  const encoded = ascii === fileName ? "" : `; filename*=UTF-8''${encodeURIComponent(fileName)}`;
  return new Response(new Uint8Array(file.content), {
    status: 200,
    headers: {
      "Content-Type": file.mimeType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Disposition": `${deskAttachmentDisposition(file.mimeType)}; filename="${ascii}"${encoded}`,
      "Content-Length": String(file.sizeBytes),
    },
  });
}
