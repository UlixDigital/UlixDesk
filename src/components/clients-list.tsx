import Link from "next/link";
import { ArchiveButton, RestoreButton } from "@/components/client-row-actions";
import { clientSummary } from "@/lib/client-display";
import { ui } from "@/lib/ui";

/** Fields the clients list renders. Currency stays off this object so the page payload has no money. */
export type ClientListItem = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  emails: string[];
};

export function ClientsList({
  clients,
  archived,
  canManage = true,
}: {
  clients: ClientListItem[];
  archived: boolean;
  canManage?: boolean;
}) {
  return (
    <section aria-label={archived ? "Archived clients" : "Active clients"}>
      <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(16,27,45,0.05)]">
        {clients.map((client) => (
          <li
            key={client.id}
            className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
          >
            <div className="min-w-0">
              {canManage ? (
                <Link
                  href={`/clients/${client.id}/edit`}
                  className="text-base font-semibold break-words text-ink hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {client.name}
                  <span className="sr-only">, edit client</span>
                </Link>
              ) : (
                <p className="text-base font-semibold break-words text-ink">{client.name}</p>
              )}
              <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                {clientSummary(client)}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {canManage ? (
                <>
                  <Link
                    href={`/clients/${client.id}/edit`}
                    className={ui.secondaryButton}
                  >
                    Edit
                    <span className="sr-only"> {client.name}</span>
                  </Link>
                  {archived ? (
                    <RestoreButton id={client.id} name={client.name} />
                  ) : (
                    <ArchiveButton id={client.id} name={client.name} />
                  )}
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
