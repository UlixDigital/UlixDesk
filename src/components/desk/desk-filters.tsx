"use client";

import { useRouter } from "next/navigation";
import { deskCopy } from "@/lib/desk-copy";
import { DESK_TICKET_STATUSES, DESK_TICKET_URGENCIES, deskStatusMeta, deskUrgencyMeta } from "@/lib/desk-workflow";
import { ui } from "@/lib/ui";

export function DeskFilters({
  search,
  status,
  urgency,
  assigneeId,
  assignees,
}: {
  search: string;
  status: string;
  urgency: string;
  assigneeId: string;
  assignees: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();

  function apply(next: Record<string, string>) {
    const params = new URLSearchParams();
    const merged = { search, status, urgency, assigneeId, ...next };
    if (merged.search) params.set("search", merged.search);
    if (merged.status) params.set("status", merged.status);
    if (merged.urgency) params.set("urgency", merged.urgency);
    if (merged.assigneeId) params.set("assigneeId", merged.assigneeId);
    const query = params.toString();
    router.push(query ? `/desk?${query}` : "/desk");
  }

  const dirty = Boolean(search || status || urgency || assigneeId);

  return (
    <form
      className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-surface p-4 md:grid-cols-5"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        apply({ search: String(data.get("search") ?? "").trim() });
      }}
    >
      <label className="md:col-span-2">
        <span className="sr-only">Search tickets</span>
        <input
          name="search"
          defaultValue={search}
          placeholder={deskCopy.searchPlaceholder}
          className={ui.input}
        />
      </label>
      <label>
        <span className="sr-only">{deskCopy.statusFilter}</span>
        <select
          aria-label={deskCopy.statusFilter}
          className={ui.select}
          value={status}
          onChange={(event) => apply({ status: event.target.value })}
        >
          <option value="">{deskCopy.allStatuses}</option>
          {DESK_TICKET_STATUSES.map((value) => (
            <option key={value} value={value}>
              {deskStatusMeta[value].label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="sr-only">{deskCopy.urgencyFilter}</span>
        <select
          aria-label={deskCopy.urgencyFilter}
          className={ui.select}
          value={urgency}
          onChange={(event) => apply({ urgency: event.target.value })}
        >
          <option value="">{deskCopy.allUrgencies}</option>
          {DESK_TICKET_URGENCIES.map((value) => (
            <option key={value} value={value}>
              {deskUrgencyMeta[value].label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="sr-only">{deskCopy.assigneeFilter}</span>
        <select
          aria-label={deskCopy.assigneeFilter}
          className={ui.select}
          value={assigneeId}
          onChange={(event) => apply({ assigneeId: event.target.value })}
        >
          <option value="">{deskCopy.allAssignees}</option>
          <option value="unassigned">{deskCopy.unassigned}</option>
          {assignees.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-2 md:col-span-5">
        <button type="submit" className={ui.secondaryButton}>
          Search
        </button>
        {dirty ? (
          <button type="button" className={ui.secondaryButton} onClick={() => router.push("/desk")}>
            {deskCopy.clearFilters}
          </button>
        ) : null}
      </div>
    </form>
  );
}
