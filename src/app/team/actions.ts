"use server";

import { revalidatePath } from "next/cache";
import { SETUP_TTL_MS, authCopy } from "@/lib/auth-copy";
import { gateManager, publicOrigin } from "@/lib/auth";
import { linkEmailMessage } from "@/lib/email-copy";
import { sendTeamLinkEmail } from "@/lib/email-notifications";
import { setupLink, createTeamMember, resetTeamPassword, setTeamRole, setUserActive } from "@/lib/users";

export type TeamState = {
  error: string | null;
  link: string | null;
  linkNote: string | null;
  emailNote: string | null;
  name: string;
  email: string;
  role: string;
};

const empty = { name: "", email: "", role: "member" };

export async function createTeamMemberAction(
  _previous: TeamState,
  formData: FormData,
): Promise<TeamState> {
  const values = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    role: String(formData.get("role") ?? "member"),
  };
  const gate = await gateManager();
  if (!gate.ok) {
    return { error: gate.error === authCopy.manageDenied ? authCopy.teamDenied : gate.error, link: null, linkNote: null, emailNote: null, ...values };
  }
  const created = await createTeamMember({ actor: gate.user, ...values });
  if (!created.ok) return { error: created.error, link: null, linkNote: null, emailNote: null, ...values };
  revalidatePath("/team");
  const link = setupLink(await publicOrigin(), created.token);
  const outcome = await sendTeamLinkEmail({
    kind: "invite",
    email: created.user.email,
    name: created.user.name,
    url: link,
    expiresAt: new Date(Date.now() + SETUP_TTL_MS),
  });
  return {
    error: null,
    link,
    linkNote: authCopy.linkOnce,
    emailNote: linkEmailMessage(outcome, created.user.email),
    ...empty,
  };
}

export async function resetPasswordAction(
  _previous: TeamState,
  formData: FormData,
): Promise<TeamState> {
  const gate = await gateManager();
  if (!gate.ok) {
    return { error: gate.error, link: null, linkNote: null, emailNote: null, ...empty };
  }
  const result = await resetTeamPassword({
    actor: gate.user,
    userId: String(formData.get("userId") ?? ""),
  });
  if (!result.ok) return { error: result.error, link: null, linkNote: null, emailNote: null, ...empty };
  const link = setupLink(await publicOrigin(), result.token);
  // A deactivated account cannot use the link, so it is not emailed one.
  const outcome = result.deactivated
    ? "skipped"
    : await sendTeamLinkEmail({
        kind: "reset",
        email: result.email,
        name: result.name,
        url: link,
        expiresAt: new Date(Date.now() + SETUP_TTL_MS),
      });
  return {
    error: null,
    link,
    linkNote: authCopy.resetLink,
    emailNote: linkEmailMessage(outcome, result.email),
    ...empty,
  };
}

export type RowState = { error: string | null };

export async function setRoleAction(_previous: RowState, formData: FormData): Promise<RowState> {
  const gate = await gateManager();
  if (!gate.ok) {
    return { error: gate.error === authCopy.manageDenied ? authCopy.teamDenied : gate.error };
  }
  const result = await setTeamRole({
    actor: gate.user,
    userId: String(formData.get("userId") ?? ""),
    role: String(formData.get("role") ?? ""),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/team");
  return { error: null };
}

export async function setActiveAction(_previous: RowState, formData: FormData): Promise<RowState> {
  const gate = await gateManager();
  if (!gate.ok) {
    return { error: gate.error === authCopy.manageDenied ? authCopy.teamDenied : gate.error };
  }
  const result = await setUserActive({
    actor: gate.user,
    userId: String(formData.get("userId") ?? ""),
    active: formData.get("active") === "1",
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/team");
  return { error: null };
}
