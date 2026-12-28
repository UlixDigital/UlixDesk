import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { filesFromFormData } from "@/lib/desk-api";
import { requirePortalApiCustomer } from "@/lib/portal-api";
import { addPortalAttachments } from "@/lib/portal-tickets";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const customer = await requirePortalApiCustomer(request, { requireJson: false });
  if (customer instanceof Response) return customer;
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    return jsonApi(request, apiError("Upload attachments as multipart form data.", apiCodes.UNSUPPORTED_MEDIA_TYPE), 415);
  }
  const { id } = await context.params;
  const files = await filesFromFormData(await request.formData());
  const uploaded = await addPortalAttachments(customer.id, id, files);
  if (!uploaded.ok) {
    const code = uploaded.status === 404 ? apiCodes.DESK_NOT_FOUND : apiCodes.DESK_INVALID;
    return jsonApi(request, apiError(uploaded.error, code), uploaded.status);
  }
  return jsonApi(request, { attachments: uploaded.attachments }, 201);
}
