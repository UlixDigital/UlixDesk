import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MyDeskWorkspace } from "@/components/my-desk/my-desk-workspace";
import { requireUser } from "@/lib/auth";
import { listMyDeskItems } from "@/lib/my-desk";
import { myDeskCopy } from "@/lib/my-desk-copy";
import { can } from "@/lib/permissions";

export const metadata: Metadata = {
  title: myDeskCopy.title,
};

export default async function MyDeskPage() {
  const user = await requireUser();
  if (!can(user, "useMyDesk")) notFound();
  const items = await listMyDeskItems(user.id);
  return <MyDeskWorkspace items={items} />;
}
