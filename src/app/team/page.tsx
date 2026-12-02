import type { Metadata } from "next";
import { TeamPanel } from "@/app/team/team-panel";
import { PermissionNote } from "@/components/permission-note";
import { denyManager } from "@/lib/auth";
import { authCopy } from "@/lib/auth-copy";
import { can } from "@/lib/permissions";
import { getCurrentUser } from "@/lib/session";
import { listTeam } from "@/lib/users";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Team",
};

export default async function TeamPage() {
  const user = await getCurrentUser();
  denyManager(user, "manageTeam");
  if (!user || !can(user, "manageTeam")) {
    return <PermissionNote message={authCopy.teamDenied} />;
  }
  const people = await listTeam();
  return (
    <TeamPanel
      actorId={user.id}
      actorRole={user.role}
      people={people.map((person) => ({
        id: person.id,
        name: person.name,
        email: person.email,
        role: person.role,
        deactivated: person.deactivatedAt !== null,
      }))}
    />
  );
}
