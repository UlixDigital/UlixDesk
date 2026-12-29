import Link from "next/link";
import { projectPageLabel, projectsHref, type ProjectStatus } from "@/lib/project-display";
import { ui } from "@/lib/ui";

export function ProjectPagination({
  status,
  query,
  clientId,
  page,
  pageCount,
  total,
}: {
  status: ProjectStatus;
  query: string;
  clientId: string;
  page: number;
  pageCount: number;
  total: number;
}) {
  if (total === 0 || pageCount <= 1) return null;
  const previous = page > 1 ? projectsHref(status, query, clientId, page - 1) : null;
  const next = page < pageCount ? projectsHref(status, query, clientId, page + 1) : null;

  return (
    <nav
      aria-label="Project pages"
      className="mt-4 flex flex-wrap items-center justify-between gap-3"
      data-testid="project-pagination"
    >
      <p className="text-sm text-slate-600">
        {projectPageLabel(page, pageCount)}
        <span className="text-slate-500"> · {total} {total === 1 ? "project" : "projects"}</span>
      </p>
      <div className="flex gap-2">
        {previous ? (
          <Link href={previous} className={ui.secondaryButton}>
            Previous
          </Link>
        ) : (
          <span className={`${ui.secondaryButton} pointer-events-none opacity-50`} aria-disabled="true">
            Previous
          </span>
        )}
        {next ? (
          <Link href={next} className={ui.secondaryButton}>
            Next
          </Link>
        ) : (
          <span className={`${ui.secondaryButton} pointer-events-none opacity-50`} aria-disabled="true">
            Next
          </span>
        )}
      </div>
    </nav>
  );
}
