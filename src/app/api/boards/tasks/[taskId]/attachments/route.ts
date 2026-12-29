import { revalidatePath } from "next/cache";
import { jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { requireBoardApiActor } from "@/lib/board-api";
import { filesFromFormData } from "@/lib/desk-api";
import { addTaskAttachments } from "@/lib/task-detail";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function POST(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const user = await requireBoardApiActor(request, false);
  if (user instanceof Response) return user;
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    return jsonApi(request, apiError("Upload attachments as multipart form data.", apiCodes.UNSUPPORTED_MEDIA_TYPE), 415);
  }
  const { taskId } = await context.params;
  const files = await filesFromFormData(await request.formData());
  const uploaded = await addTaskAttachments(user, taskId, files);
  if (!uploaded.ok) {
    const code = uploaded.status === 404 ? apiCodes.BOARD_NOT_FOUND : apiCodes.BOARD_INVALID;
    return jsonApi(request, apiError(uploaded.error, code), uploaded.status);
  }
  revalidatePath(`/boards/${uploaded.projectId}`);
  return jsonApi(request, { attachments: uploaded.attachments }, 201);
}
