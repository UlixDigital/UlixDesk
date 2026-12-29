import { jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { readJsonObject, requireBoardApiActor, stringIds } from "@/lib/board-api";
import { boardCopy } from "@/lib/board-copy";
import { serializeBoardTask, updateBoardTask } from "@/lib/boards";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function PATCH(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const user = await requireBoardApiActor(request, true);
  if (user instanceof Response) return user;
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const { taskId } = await context.params;
  const updated = await updateBoardTask({
    actor: user,
    id: taskId,
    title: typeof parsed.body.title === "string" ? parsed.body.title : undefined,
    description:
      parsed.body.description === undefined
        ? undefined
        : typeof parsed.body.description === "string"
          ? parsed.body.description
          : null,
    boardStatus: typeof parsed.body.boardStatus === "string" ? parsed.body.boardStatus : undefined,
    priority: typeof parsed.body.priority === "string" ? parsed.body.priority : undefined,
    assigneeIds: parsed.body.assigneeIds === undefined ? undefined : stringIds(parsed.body.assigneeIds),
    inBacklog: typeof parsed.body.inBacklog === "boolean" ? parsed.body.inBacklog : undefined,
  });
  if (!updated.ok) {
    const missing = updated.error === boardCopy.taskNotFound;
    return jsonApi(
      request,
      apiError(updated.error, missing ? apiCodes.BOARD_NOT_FOUND : apiCodes.BOARD_INVALID),
      missing ? 404 : 400,
    );
  }
  return jsonApi(request, { task: serializeBoardTask(updated.task) });
}
