import { authorizeApiRequest, jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError, timerNoteFailureApiCode } from "@/lib/api-errors";
import { serializeStoppedEntry } from "@/lib/time-api";
import { MAX_ENTRY_MS, timeCopy, timerNoteFailureMessage } from "@/lib/time-copy";
import { durationMs, saveStoppedTimerNote } from "@/lib/time-entries";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

/** Saves the note on a stopped timer. The extension's Save and exit. */
export async function POST(request: Request) {
  const actor = await authorizeApiRequest(request, { requireJson: true });
  if (actor instanceof Response) return actor;

  const invalid = () =>
    jsonApi(request, apiError(timeCopy.invalidJsonBody, apiCodes.INVALID_JSON), 400);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalid();
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return invalid();
  const { entryId, note, baseNote } = body as Record<string, unknown>;
  if (typeof entryId !== "string" || typeof note !== "string" || typeof baseNote !== "string") {
    return invalid();
  }

  const result = await saveStoppedTimerNote({
    entryId,
    userId: actor.userId,
    note,
    baseNote,
    now: new Date(),
    source: actor.source,
  });
  if (!result.ok) {
    const status = result.code === "entry-gone" ? 404 : result.code === "note-too-long" ? 400 : 409;
    return jsonApi(
      request,
      apiError(timerNoteFailureMessage(result.code), timerNoteFailureApiCode(result.code)),
      status,
    );
  }
  return jsonApi(request, {
    entry: serializeStoppedEntry(result.entry, durationMs(result.entry) >= MAX_ENTRY_MS),
  });
}
