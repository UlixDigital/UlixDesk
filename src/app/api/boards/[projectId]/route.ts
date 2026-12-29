import { jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { requireBoardApiActor } from "@/lib/board-api";
import { boardCopy } from "@/lib/board-copy";
import { getBoardWorkspace, serializeBoardTask } from "@/lib/boards";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function GET(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const user = await requireBoardApiActor(request, false);
  if (user instanceof Response) return user;
  const { projectId } = await context.params;
  const workspace = await getBoardWorkspace(projectId);
  if (!workspace) {
    return jsonApi(request, apiError(boardCopy.notFound, apiCodes.BOARD_NOT_FOUND), 404);
  }
  return jsonApi(request, {
    project: workspace.project,
    people: workspace.people,
    tasks: workspace.tasks.map(serializeBoardTask),
  });
}
