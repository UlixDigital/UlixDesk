"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { updateMyDeskStatusAction } from "@/app/my-desk/actions";
import { BoardPriorityBadge } from "@/components/boards/board-badges";
import { DeskUrgencyBadge } from "@/components/desk/desk-badges";
import { SearchIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import {
  DESK_TERMINAL_STATUSES,
  DESK_TICKET_STATUSES,
  canTransitionDeskTicket,
  deskStatusLabel,
  type DeskTicketStatus,
} from "@/lib/desk-workflow";
import type { MyDeskItem } from "@/lib/my-desk";
import { markTaskOpened } from "@/components/boards/task-return";
import { myDeskCopy } from "@/lib/my-desk-copy";
import { taskDetailHref } from "@/lib/task-fields";
import { formatTrackedDuration } from "@/lib/timesheet";
import { ui } from "@/lib/ui";

type Source = "all" | "task" | "ticket";

function isTerminal(status: DeskTicketStatus) {
  return (DESK_TERMINAL_STATUSES as readonly DeskTicketStatus[]).includes(status);
}

const ACTIVE_STATUSES = DESK_TICKET_STATUSES.filter((status) => !isTerminal(status));

function itemKey(item: MyDeskItem) {
  return `${item.kind}-${item.id}`;
}

function itemHref(item: MyDeskItem) {
  return item.kind === "task" ? `/boards/${item.projectId}` : `/desk/${item.id}`;
}

/** The title opens the item itself. A task opens its detail view over the board. */
function detailHref(item: MyDeskItem) {
  return item.kind === "task" ? taskDetailHref(item.projectId, item.id) : itemHref(item);
}

function searchText(item: MyDeskItem) {
  const parts =
    item.kind === "task"
      ? [item.title, item.projectName, item.clientName]
      : [item.title, item.ticketKey, item.customerName];
  return parts.filter(Boolean).join(" ").toLowerCase();
}

export function MyDeskWorkspace({ items }: { items: MyDeskItem[] }) {
  const [source, setSource] = useState<Source>("all");
  const [projectChoice, setProjectChoice] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [, startTransition] = useTransition();
  const [current, applyStatus] = useOptimistic(
    items,
    (list, change: { key: string; status: DeskTicketStatus }) =>
      list.flatMap((item) => {
        if (itemKey(item) !== change.key) return [item];
        return isTerminal(change.status) ? [] : [{ ...item, status: change.status }];
      }),
  );

  const projects = [
    ...new Map(
      current.flatMap((item) => (item.kind === "task" ? [[item.projectId, item.projectName] as const] : [])),
    ),
  ].sort((a, b) => a[1].localeCompare(b[1], "en", { sensitivity: "base" }));
  // A project leaves the list when its last assigned task is finished.
  const projectId = source !== "ticket" && projects.some(([id]) => id === projectChoice) ? projectChoice : "";

  const needle = query.trim().toLowerCase();
  const visible = current.filter((item) => {
    if (source !== "all" && item.kind !== source) return false;
    if (projectId && (item.kind !== "task" || item.projectId !== projectId)) return false;
    if (statusFilter && item.status !== statusFilter) return false;
    return !needle || searchText(item).includes(needle);
  });

  const tabs: Array<{ value: Source; label: string; count: number }> = [
    { value: "all", label: myDeskCopy.sourceAll, count: current.length },
    { value: "task", label: myDeskCopy.sourceTasks, count: current.filter((item) => item.kind === "task").length },
    { value: "ticket", label: myDeskCopy.sourceTickets, count: current.filter((item) => item.kind === "ticket").length },
  ];
  const filtered = Boolean(source !== "all" || projectId || statusFilter || needle);

  function changeStatus(item: MyDeskItem, status: DeskTicketStatus) {
    setError(null);
    setNotice("");
    startTransition(async () => {
      applyStatus({ key: itemKey(item), status });
      const result = await updateMyDeskStatusAction({ kind: item.kind, id: item.id, status });
      if (result.error) setError(result.error);
      else if (isTerminal(status)) setNotice(myDeskCopy.removed(item.title, deskStatusLabel(status)));
    });
  }

  function clearFilters() {
    setSource("all");
    setProjectChoice("");
    setStatusFilter("");
    setQuery("");
  }

  return (
    <div data-testid="my-desk">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">{myDeskCopy.title}</h1>
      <p className="mt-2 text-sm text-slate-600">{myDeskCopy.intro}</p>

      <div role="group" aria-label={myDeskCopy.sourceFilter} className="mt-6 flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            aria-pressed={source === tab.value}
            onClick={() => setSource(tab.value)}
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium ring-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              source === tab.value
                ? "bg-primary-50 text-accent ring-primary-200"
                : "bg-surface text-slate-600 ring-slate-200 hover:text-accent",
            )}
          >
            {tab.label}
            <span className="rounded-full bg-surface px-1.5 text-xs ring-1 ring-slate-300">{tab.count}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-surface p-3 sm:grid-cols-4">
        <label className="relative sm:col-span-2">
          <span className="sr-only">{myDeskCopy.searchLabel}</span>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={myDeskCopy.searchPlaceholder}
            autoComplete="off"
            className={cn(ui.input, "pl-9")}
          />
        </label>
        <select
          aria-label={myDeskCopy.projectFilter}
          className={cn(ui.select, "disabled:opacity-60")}
          value={projectId}
          disabled={source === "ticket"}
          onChange={(event) => setProjectChoice(event.target.value)}
        >
          <option value="">{myDeskCopy.allProjects}</option>
          {projects.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label={myDeskCopy.statusFilter}
          className={ui.select}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="">{myDeskCopy.allStatuses}</option>
          {ACTIVE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {deskStatusLabel(status)}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-rose-700 px-3 py-2 text-sm text-white">
          {error}
        </p>
      ) : null}
      <p role="status" className={cn("text-sm text-slate-600", notice && "mt-4")}>
        {notice}
      </p>

      {visible.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-surface px-6 py-12 text-center">
          <h2 className="text-lg font-semibold text-ink">
            {filtered ? myDeskCopy.noMatchesTitle : myDeskCopy.emptyTitle}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            {filtered ? myDeskCopy.noMatchesBody : myDeskCopy.emptyBody}
          </p>
          {filtered ? (
            <button type="button" className={cn(ui.secondaryButton, "mt-4")} onClick={clearFilters}>
              {myDeskCopy.clearFilters}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-surface">
            <table className="min-w-full text-left text-sm" data-testid="my-desk-list">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">{myDeskCopy.itemColumn}</th>
                  <th className="px-3 py-2 font-medium">{myDeskCopy.projectColumn}</th>
                  <th className="px-3 py-2 font-medium">{myDeskCopy.statusColumn}</th>
                  <th className="px-3 py-2 font-medium">{myDeskCopy.priorityColumn}</th>
                  <th className="px-3 py-2 font-medium">{myDeskCopy.timeColumn}</th>
                  <th className="px-3 py-2 font-medium">{myDeskCopy.openColumn}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <MyDeskRow key={itemKey(item)} item={item} onStatus={changeStatus} />
                ))}
              </tbody>
            </table>
          </div>
          {visible.some((item) => item.kind === "ticket") ? (
            <p className="mt-2 text-xs text-slate-500">{myDeskCopy.workflowHint}</p>
          ) : null}
        </>
      )}
    </div>
  );
}

function MyDeskRow({
  item,
  onStatus,
}: {
  item: MyDeskItem;
  onStatus: (item: MyDeskItem, status: DeskTicketStatus) => void;
}) {
  const href = itemHref(item);
  return (
    <tr data-testid={`my-desk-row-${itemKey(item)}`} className="border-b border-slate-200 last:border-0">
      <td className="min-w-52 px-3 py-3">
        <Link
          href={detailHref(item)}
          onClick={item.kind === "task" ? markTaskOpened : undefined}
          className="font-medium break-words text-ink hover:text-accent"
        >
          {item.title}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex rounded-full bg-primary-50 px-2 py-0.5 text-xs font-medium text-accent">
            {item.kind === "task" ? item.projectName : `${item.ticketKey} · ${myDeskCopy.sourceTickets}`}
          </span>
          {item.kind === "task" && item.inBacklog ? (
            <span className="inline-flex rounded-full px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-300">
              {myDeskCopy.backlog}
            </span>
          ) : null}
        </div>
      </td>
      <td className="px-3 py-3">
        {item.kind === "task" ? (
          <>
            <p className="text-ink">{item.projectName}</p>
            <p className="text-xs text-slate-500">{item.clientName ?? myDeskCopy.noClient}</p>
          </>
        ) : (
          <p className="text-slate-600">{item.customerName ?? "—"}</p>
        )}
      </td>
      <td className="px-3 py-3">
        <select
          aria-label={myDeskCopy.statusFor(item.title)}
          className={cn(ui.select, "w-52 py-1.5")}
          value={item.status}
          onChange={(event) => onStatus(item, event.target.value as DeskTicketStatus)}
        >
          {DESK_TICKET_STATUSES.map((status) => (
            <option
              key={status}
              value={status}
              disabled={
                item.kind === "ticket" && status !== item.status && !canTransitionDeskTicket(item.status, status)
              }
            >
              {deskStatusLabel(status)}
            </option>
          ))}
        </select>
      </td>
      <td className="px-3 py-3">
        {item.kind === "task" ? (
          <BoardPriorityBadge priority={item.priority} />
        ) : (
          <DeskUrgencyBadge urgency={item.urgency} />
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-slate-600">
        {item.kind === "task" ? formatTrackedDuration(item.trackedMs) : <span title={myDeskCopy.noTime}>—</span>}
      </td>
      <td className="whitespace-nowrap px-3 py-3">
        <Link href={href} className="font-medium text-accent hover:underline">
          {item.kind === "task" ? myDeskCopy.openBoard : myDeskCopy.openTicket}
        </Link>
      </td>
    </tr>
  );
}
