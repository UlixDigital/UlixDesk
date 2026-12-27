import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { filesFromFormData, requireDeskApiUser } from "@/lib/desk-api";
import { addDeskAttachments } from "@/lib/desk";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireDeskApiUser(request, { requireJson: false });
  if (user instanceof Response) return user;
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    return jsonApi(request, apiError("Upload attachments as multipart form data.", apiCodes.UNSUPPORTED_MEDIA_TYPE), 415);
  }
  const { id } = await context.params;
  const files = await filesFromFormData(await request.formData());
  const uploaded = await addDeskAttachments(user, id, files);
  if (!uploaded.ok) {
    const code = uploaded.status === 404 ? apiCodes.DESK_NOT_FOUND : apiCodes.DESK_INVALID;
    return jsonApi(request, apiError(uploaded.error, code), uploaded.status);
  }
  return jsonApi(request, { attachments: uploaded.attachments }, 201);
}
