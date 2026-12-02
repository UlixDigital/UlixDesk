import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { timeCopy } from "@/lib/time-copy";

export type EntryOwnerResult =
  | { ok: true; userId: string }
  | { ok: false; status: 403 | 400; error: string };

/**
 * Who a new manual entry belongs to. A blank id, or the actor's own id, is
 * the actor. Only people who can edit everyone's time may name someone else,
 * and that person must be an active workspace user.
 */
export async function resolveCreateEntryOwner(input: {
  actor: { id: string; role: string };
  requestedUserId: string;
}): Promise<EntryOwnerResult> {
  const requested = input.requestedUserId.trim();
  if (!requested || requested === input.actor.id) {
    return { ok: true, userId: input.actor.id };
  }
  if (!can(input.actor, "editAllTime")) {
    return { ok: false, status: 403, error: timeCopy.entryOwnerForbidden };
  }
  const target = await prisma.user.findUnique({
    where: { id: requested },
    select: { id: true, deactivatedAt: true },
  });
  if (!target || target.deactivatedAt) {
    return { ok: false, status: 400, error: timeCopy.entryOwnerInvalid };
  }
  return { ok: true, userId: target.id };
}
