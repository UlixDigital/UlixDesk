import { describe, expect, it } from "vitest";
import {
  DESK_ATTACHMENT_MAX_BYTES,
  DESK_ATTACHMENT_MAX_FILES,
  deskAttachmentDisposition,
  validateDeskAttachment,
} from "@/lib/desk-attachments";

describe("desk attachment validation", () => {
  it("allows images, PDFs, and office files", () => {
    expect(
      validateDeskAttachment({
        fileName: "shot.png",
        mimeType: "image/png",
        sizeBytes: 1200,
        existingCount: 0,
      }).ok,
    ).toBe(true);
    expect(
      validateDeskAttachment({
        fileName: "notes.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1200,
        existingCount: 0,
      }).ok,
    ).toBe(true);
  });

  it("rejects disallowed MIME types, oversized files, and too many files", () => {
    expect(
      validateDeskAttachment({
        fileName: "malware.exe",
        mimeType: "application/x-msdownload",
        sizeBytes: 1200,
        existingCount: 0,
      }).ok,
    ).toBe(false);
    expect(
      validateDeskAttachment({
        fileName: "huge.pdf",
        mimeType: "application/pdf",
        sizeBytes: DESK_ATTACHMENT_MAX_BYTES + 1,
        existingCount: 0,
      }).ok,
    ).toBe(false);
    expect(
      validateDeskAttachment({
        fileName: "extra.txt",
        mimeType: "text/plain",
        sizeBytes: 12,
        existingCount: DESK_ATTACHMENT_MAX_FILES,
      }).ok,
    ).toBe(false);
  });

  it("serves safe images inline and other files as downloads", () => {
    expect(deskAttachmentDisposition("image/png")).toBe("inline");
    expect(deskAttachmentDisposition("application/pdf")).toBe("attachment");
  });
});
