/** URL state for Support Reporting. Safe to import from client components. */

export const SUPPORT_RANGES = [
  { value: "7d", label: "Last 7 days", days: 7 },
  { value: "30d", label: "Last 30 days", days: 30 },
  { value: "90d", label: "Last 90 days", days: 90 },
  { value: "all", label: "All time", days: null },
] as const;

export type SupportRange = (typeof SUPPORT_RANGES)[number]["value"];
export const DEFAULT_SUPPORT_RANGE: SupportRange = "30d";

export type SupportReportTab = "overview" | "open-vs-resolved";

export type SupportReportFilters = {
  range: SupportRange;
  /** Empty means everyone. `unassigned` means no assignee. */
  assigneeId: string;
  /** Empty means every customer. `none` means tickets without a portal customer. */
  customerId: string;
};

function first(value: string | string[] | undefined | null) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function parseSupportReportFilters(
  params: Record<string, string | string[] | undefined> | URLSearchParams,
): SupportReportFilters {
  const read = (key: string) =>
    params instanceof URLSearchParams ? (params.get(key) ?? "") : first(params[key]);
  const range = read("range");
  return {
    range: SUPPORT_RANGES.some((item) => item.value === range) ? (range as SupportRange) : DEFAULT_SUPPORT_RANGE,
    assigneeId: read("assignee").trim(),
    customerId: read("customer").trim(),
  };
}

export function parseSupportReportTab(value: string | string[] | undefined): SupportReportTab {
  return first(value) === "open-vs-resolved" ? "open-vs-resolved" : "overview";
}

/** Query string for links and exports. Defaults are left out. */
export function supportReportQuery(filters: SupportReportFilters, extra: Record<string, string> = {}) {
  const query = new URLSearchParams();
  if (extra.tab && extra.tab !== "overview") query.set("tab", extra.tab);
  if (filters.range !== DEFAULT_SUPPORT_RANGE) query.set("range", filters.range);
  if (filters.assigneeId) query.set("assignee", filters.assigneeId);
  if (filters.customerId) query.set("customer", filters.customerId);
  for (const [key, value] of Object.entries(extra)) {
    if (key !== "tab" && value) query.set(key, value);
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}
