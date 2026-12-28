import { jsonApi } from "@/lib/api-auth";
import { requireDeskApiUser } from "@/lib/desk-api";
import { listDeskCustomers } from "@/lib/portal-customers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireDeskApiUser(request, { requireJson: false });
  if (user instanceof Response) return user;
  return jsonApi(request, { customers: await listDeskCustomers() });
}
