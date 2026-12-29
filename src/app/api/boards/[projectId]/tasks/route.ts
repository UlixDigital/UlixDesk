import { jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { readJsonObject, requireBoardApiActor, stringIds } from "@/lib/board-api";
import { boardCopy } from "@/lib/board-copy";
import { createBoardTask, serializeBoardTask } from "@/lib/boards";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const user = await requireBoardApiActor(request, true);
  if (user instanceof Response) return user;
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const { projectId } = await context.params;
  const created = await createBoardTask({
    actor: user,
    projectId,
    title: typeof parsed.body.title === "string" ? parsed.body.title : "",
    description: typeof parsed.body.description === "string" ? parsed.body.description : null,
    detailsHtml:
      parsed.body.detailsHtml === undefined
        ? undefined
        : typeof parsed.body.detailsHtml === "string"
          ? parsed.body.detailsHtml
          : null,
    boardStatus: typeof parsed.body.boardStatus === "string" ? parsed.body.boardStatus : null,
    priority: typeof parsed.body.priority === "string" ? parsed.body.priority : null,
    assigneeIds: stringIds(parsed.body.assigneeIds),
    inBacklog: parsed.body.inBacklog === true,
    dueDate: typeof parsed.body.dueDate === "string" ? parsed.body.dueDate : parsed.body.dueDate === null ? null : undefined,
    source: "API",
  });
  if (!created.ok) {
    const missing = created.error === boardCopy.notFound;
    return jsonApi(
      request,
      apiError(created.error, missing ? apiCodes.BOARD_NOT_FOUND : apiCodes.BOARD_INVALID),
      missing ? 404 : 400,
    );
  }
  return jsonApi(request, { task: serializeBoardTask(created.task) }, 201);
}
