import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { deskAttachmentDisposition, sanitizeDeskFileName } from "@/lib/desk-attachments";
import { requirePortalApiCustomer } from "@/lib/portal-api";
import { getPortalAttachment } from "@/lib/portal-tickets";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; attachmentId: string }> },
) {
  const customer = await requirePortalApiCustomer(request, { requireJson: false });
  if (customer instanceof Response) return customer;
  const { id, attachmentId } = await context.params;
  const file = await getPortalAttachment(customer.id, id, attachmentId);
  if (!file) return jsonApi(request, apiError("Attachment not found.", apiCodes.DESK_NOT_FOUND), 404);

  const fileName = sanitizeDeskFileName(file.fileName);
  const disposition = deskAttachmentDisposition(file.mimeType);
  const headers = new Headers();
  headers.set("Content-Type", file.mimeType);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", "private, no-store");
  headers.set("Content-Disposition", `${disposition}; filename="${fileName.replace(/"/g, "")}"`);
  headers.set("Content-Length", String(file.sizeBytes));
  return new Response(new Uint8Array(file.content), { status: 200, headers });
}
