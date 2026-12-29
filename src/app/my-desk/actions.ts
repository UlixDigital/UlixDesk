"use server";

import { revalidatePath } from "next/cache";
import { gateMutation } from "@/lib/auth";
import { updateMyDeskStatus, type MyDeskItem } from "@/lib/my-desk";
import { myDeskCopy } from "@/lib/my-desk-copy";
import { can } from "@/lib/permissions";

export async function updateMyDeskStatusAction(input: {
  kind: MyDeskItem["kind"];
  id: string;
  status: string;
}): Promise<{ error: string | null }> {
  const gate = await gateMutation();
  if (!gate.ok) return { error: gate.error };
  if (!can(gate.user, "useMyDesk")) return { error: myDeskCopy.notOnDesk };
  const result = await updateMyDeskStatus({
    userId: gate.user.id,
    kind: input.kind,
    id: input.id,
    status: input.status,
  });
  // Also on failure: the item may have been reassigned or moved since the page loaded.
  revalidatePath("/my-desk");
  if (!result.ok) return { error: result.error };
  if (result.kind === "task") {
    revalidatePath("/boards");
    revalidatePath(`/boards/${result.projectId}`);
  } else {
    revalidatePath("/desk");
    revalidatePath(`/desk/${result.ticketId}`);
  }
  return { error: null };
}
