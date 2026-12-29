import { jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { readJsonObject, requireBoardApiActor } from "@/lib/board-api";
import { boardCopy } from "@/lib/board-copy";
import { moveBoardTaskToBacklog, moveBoardTaskToBoard, serializeBoardTask } from "@/lib/boards";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function POST(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const user = await requireBoardApiActor(request, true);
  if (user instanceof Response) return user;
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const { taskId } = await context.params;
  const destination = parsed.body.destination;
  const moved =
    destination === "board"
      ? await moveBoardTaskToBoard(user, taskId)
      : destination === "backlog"
        ? await moveBoardTaskToBacklog(user, taskId)
        : { ok: false as const, error: "Choose Board or Backlog." };
  if (!moved.ok) {
    const missing = moved.error === boardCopy.taskNotFound;
    return jsonApi(
      request,
      apiError(moved.error, missing ? apiCodes.BOARD_NOT_FOUND : apiCodes.BOARD_INVALID),
      missing ? 404 : 400,
    );
  }
  return jsonApi(request, { task: serializeBoardTask(moved.task) });
}
