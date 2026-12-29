import { revalidatePath } from "next/cache";
import { jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { readJsonObject, requireBoardApiActor } from "@/lib/board-api";
import { addTaskComment, listTaskComments } from "@/lib/task-detail";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function GET(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const user = await requireBoardApiActor(request, false);
  if (user instanceof Response) return user;
  const { taskId } = await context.params;
  const listed = await listTaskComments(user, taskId);
  if (!listed.ok) return jsonApi(request, apiError(listed.error, apiCodes.BOARD_NOT_FOUND), listed.status);
  return jsonApi(request, { comments: listed.comments });
}

export async function POST(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const user = await requireBoardApiActor(request, true);
  if (user instanceof Response) return user;
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const { taskId } = await context.params;
  const created = await addTaskComment(user, taskId, parsed.body.body, parsed.body.visibility);
  if (!created.ok) {
    const code = created.status === 404 ? apiCodes.BOARD_NOT_FOUND : apiCodes.BOARD_INVALID;
    return jsonApi(request, apiError(created.error, code), created.status);
  }
  revalidatePath(`/boards/${created.projectId}`);
  return jsonApi(request, { comment: created.comment }, 201);
}
