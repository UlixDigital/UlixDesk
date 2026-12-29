import { jsonApi, optionsResponse } from "@/lib/api-auth";
import { requireBoardApiActor } from "@/lib/board-api";
import { listBoardDirectory } from "@/lib/boards";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function GET(request: Request) {
  const user = await requireBoardApiActor(request, false);
  if (user instanceof Response) return user;
  const query = new URL(request.url).searchParams.get("q") ?? "";
  const projects = await listBoardDirectory(query);
  return jsonApi(request, { projects });
}
