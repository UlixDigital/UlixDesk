import { authorizeApiRequest, jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { authCopy } from "@/lib/auth-copy";
import { canUseDesk } from "@/lib/desk";
import { prisma } from "@/lib/db";

export async function requireDeskApiUser(request: Request, options: { requireJson: boolean }) {
  const actor = await authorizeApiRequest(request, options);
  if (actor instanceof Response) return actor;
  const user = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { id: true, role: true, email: true, name: true, deactivatedAt: true },
  });
  if (!user || user.deactivatedAt || !canUseDesk(user)) {
    return jsonApi(request, apiError(authCopy.apiAuthRequired, apiCodes.AUTH_REQUIRED), 401);
  }
  return user;
}

export async function readDeskJson(request: Request) {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { ok: false as const, error: "Send a JSON object." };
    }
    return { ok: true as const, body: body as Record<string, unknown> };
  } catch {
    return { ok: false as const, error: "Send a JSON object." };
  }
}

export async function filesFromFormData(form: FormData) {
  const files: Array<{ fileName: string; mimeType: string; sizeBytes: number; content: Buffer }> = [];
  for (const value of form.getAll("attachment").concat(form.getAll("attachments"), form.getAll("file"))) {
    if (!(value instanceof File)) continue;
    const buffer = Buffer.from(await value.arrayBuffer());
    files.push({
      fileName: value.name,
      mimeType: value.type,
      sizeBytes: buffer.byteLength,
      content: buffer,
    });
  }
  return files;
}
