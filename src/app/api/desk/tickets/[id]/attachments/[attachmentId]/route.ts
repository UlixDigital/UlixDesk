import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { requireDeskApiUser } from "@/lib/desk-api";
import { getDeskAttachment } from "@/lib/desk";
import { deskAttachmentDisposition, sanitizeDeskFileName } from "@/lib/desk-attachments";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; attachmentId: string }> },
) {
  const user = await requireDeskApiUser(request, { requireJson: false });
  if (user instanceof Response) return user;
  const { id, attachmentId } = await context.params;
  const file = await getDeskAttachment(id, attachmentId);
  if (!file) return jsonApi(request, apiError("Attachment not found.", apiCodes.DESK_NOT_FOUND), 404);

  const fileName = sanitizeDeskFileName(file.fileName);
  const disposition = deskAttachmentDisposition(file.mimeType);
  const headers = new Headers();
  headers.set("Content-Type", file.mimeType);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", "private, no-store");
  headers.set(
    "Content-Disposition",
    `${disposition}; filename="${fileName.replace(/"/g, "")}"`,
  );
  headers.set("Content-Length", String(file.sizeBytes));
  return new Response(new Uint8Array(file.content), { status: 200, headers });
}
