import { revalidatePath } from "next/cache";
import { jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { requireBoardApiActor } from "@/lib/board-api";
import { deskAttachmentResponse } from "@/lib/desk-attachments";
import { taskCopy } from "@/lib/task-copy";
import { deleteTaskAttachment, getTaskAttachment } from "@/lib/task-detail";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ taskId: string; attachmentId: string }> };

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function GET(request: Request, context: Context) {
  const user = await requireBoardApiActor(request, false);
  if (user instanceof Response) return user;
  const { taskId, attachmentId } = await context.params;
  const file = await getTaskAttachment(user, taskId, attachmentId);
  if (!file) return jsonApi(request, apiError(taskCopy.attachmentNotFound, apiCodes.BOARD_NOT_FOUND), 404);
  return deskAttachmentResponse(file);
}

export async function DELETE(request: Request, context: Context) {
  const user = await requireBoardApiActor(request, false);
  if (user instanceof Response) return user;
  const { taskId, attachmentId } = await context.params;
  const removed = await deleteTaskAttachment(user, taskId, attachmentId);
  if (!removed.ok) {
    const code =
      removed.status === 404 ? apiCodes.BOARD_NOT_FOUND : removed.status === 403 ? apiCodes.FORBIDDEN : apiCodes.BOARD_INVALID;
    return jsonApi(request, apiError(removed.error, code), removed.status);
  }
  revalidatePath(`/boards/${removed.projectId}`);
  return jsonApi(request, { deleted: true });
}
