import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { requireDeskApiUser } from "@/lib/desk-api";
import { getDeskAttachment } from "@/lib/desk";
import { deskAttachmentResponse } from "@/lib/desk-attachments";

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

  return deskAttachmentResponse(file);
}
