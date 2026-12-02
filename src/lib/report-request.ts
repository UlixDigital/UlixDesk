import { scopeActivityView } from "@/lib/activity-grouping";
import { getWorkspaceTimeZone } from "@/lib/bill-rates";
import { listClientsForFilter } from "@/lib/projects";
import {
  defaultGroupBy,
  isDefaultActivitySort,
  parseReportSearchParams,
  resolveColumns,
  type ReportKind,
  type ReportQuery,
} from "@/lib/report-query";
import { buildReport, loadReportEntries, type BuiltReport, type SourceEntry } from "@/lib/reports";
import { listProjectsForTimesheetFilter } from "@/lib/time-entries";
import { listReportTodoOptions } from "@/lib/todos";
import { todayInTimeZone, zonedDayEnd, zonedDayStart } from "@/lib/time-zone";
import { listActiveUsers } from "@/lib/users";
import { can } from "@/lib/permissions";
import { canSeeMoney } from "@/lib/users-validation";

type Search = Record<string, string | string[] | undefined>;

export type PreparedReport = {
  timeZone: string;
  manager: boolean;
  showMoney: boolean;
  query: ReportQuery;
  /** Columns exactly as resolved for the screen and the CSV. */
  columns: string[];
  columnsInUrl: boolean;
  /** The URL named a group, a second group, or a sort. */
  viewInUrl: boolean;
  filtered: boolean;
  projects: Array<{ id: string; name: string; archivedAt: Date | null }>;
  todos: Array<{ id: string; projectId: string; name: string }>;
  clients: Array<{ id: string; name: string; archivedAt: Date | null }>;
  people: Array<{ id: string; name: string }>;
  failure: "range" | "large" | null;
  report: BuiltReport | null;
  /** Priced entries for the PDF. Empty when the range is invalid or over the cap. */
  entries: SourceEntry[];
};

export async function prepareReport(input: {
  actor: { id: string; role: string };
  kind: ReportKind;
  params: Search;
  allRows?: boolean;
}): Promise<PreparedReport> {
  const timeZone = await getWorkspaceTimeZone();
  const today = todayInTimeZone(timeZone);
  const { query, rangeError, viewInUrl } = parseReportSearchParams(input.params, today, input.kind);
  const manager = can(input.actor, "viewAllTime");
  const showMoney = canSeeMoney(input.actor.role);
  const view = scopeActivityView({
    kind: input.kind,
    manager,
    showMoney,
    groupBy: query.groupBy,
    groupBy2: query.groupBy2,
    sort: query.sort,
  });
  const groupBy = view.groupBy;
  const [projects, clients, people, todoOptions] = await Promise.all([
    listProjectsForTimesheetFilter(),
    listClientsForFilter(),
    manager ? listActiveUsers() : Promise.resolve([]),
    listReportTodoOptions(input.actor),
  ]);
  const project = projects.find((item) => item.id === query.projectId) ?? null;
  const todos = todoOptions.filter((todo) => !project || todo.projectId === project.id);
  const todo = todos.find((item) => item.id === query.todoId) ?? null;
  const client = clients.find((item) => item.id === query.clientId) ?? null;
  const member = manager ? (people.find((person) => person.id === query.memberId) ?? null) : null;
  const columns = resolveColumns(input.kind, query.columns, showMoney, manager);
  const resolved: ReportQuery = {
    ...query,
    projectId: project?.id ?? "",
    todoId: todo?.id ?? "",
    clientId: client?.id ?? "",
    memberId: member?.id ?? "",
    groupBy,
    groupBy2: view.groupBy2,
    sort: view.sort,
    columns,
  };
  const filtered = Boolean(
    resolved.preset !== "this-week" ||
      resolved.memberId ||
      resolved.clientId ||
      resolved.projectId ||
      resolved.todoId ||
      resolved.billable !== "all" ||
      resolved.groupBy !== defaultGroupBy(input.kind) ||
      resolved.groupBy2 ||
      (input.kind === "time-activity" && !isDefaultActivitySort(resolved.groupBy, resolved.sort)) ||
      query.columns,
  );
  const base = {
    timeZone,
    manager,
    showMoney,
    query: resolved,
    columns,
    columnsInUrl: query.columns !== null,
    viewInUrl,
    filtered,
    projects,
    todos,
    clients,
    people,
  };
  if (rangeError) {
    return { ...base, failure: "range", report: null, entries: [] };
  }
  const from = zonedDayStart(resolved.from, timeZone);
  const to = zonedDayEnd(resolved.to, timeZone);
  const loaded = await loadReportEntries({
    actor: input.actor,
    from,
    to,
    memberId: resolved.memberId || null,
    clientId: resolved.clientId || null,
    projectId: resolved.projectId || null,
    todoId: resolved.todoId || null,
    billable: resolved.billable,
    timeZone,
  });
  if (!loaded.ok) return { ...base, failure: "large", report: null, entries: [] };
  return {
    ...base,
    failure: null,
    entries: loaded.entries,
    report: buildReport({
      kind: input.kind,
      entries: loaded.entries,
      rangeStart: from,
      rangeEnd: to,
      timeZone,
      groupBy: resolved.groupBy,
      groupBy2: resolved.groupBy2,
      sort: resolved.sort,
      columns,
      showMoney: loaded.showMoney,
      manager: loaded.manager,
      page: resolved.page,
      allRows: input.allRows,
    }),
  };
}
