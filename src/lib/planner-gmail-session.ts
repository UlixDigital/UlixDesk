import { readSession } from "@/lib/session";
import type { PlannerActor } from "@/lib/planner-access";

export async function plannerGmailSessionActor(): Promise<PlannerActor | null> {
  const read = await readSession();
  if (read.status === "anonymous") return null;
  return { id: read.user.id, role: read.user.role };
}
