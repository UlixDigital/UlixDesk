import type { Metadata } from "next";
import Link from "next/link";
import { SearchIcon } from "@/components/icons";
import { boardCopy } from "@/lib/board-copy";
import { listBoardDirectory } from "@/lib/boards";
import { formatTrackedDuration } from "@/lib/timesheet";
import { ui } from "@/lib/ui";

export const metadata: Metadata = {
  title: "Projects",
};

export default async function BoardsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").trim();
  const projects = await listBoardDirectory(query);

  return (
    <div data-testid="boards-directory">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">{boardCopy.title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600">{boardCopy.intro}</p>
      <form role="search" action="/boards" method="get" className="mt-6">
        <label htmlFor="boards-search" className="sr-only">
          {boardCopy.searchLabel}
        </label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="boards-search"
            name="q"
            type="search"
            defaultValue={query}
            placeholder={boardCopy.searchPlaceholder}
            autoComplete="off"
            className={`${ui.input} pl-9`}
          />
        </div>
      </form>

      {projects.length === 0 ? (
        <div className="mt-8 rounded-xl border border-slate-200 bg-surface px-6 py-12 text-center">
          <h2 className="text-lg font-semibold text-ink">{query ? boardCopy.noMatchesTitle : boardCopy.emptyTitle}</h2>
          <p className="mt-2 text-sm text-slate-600">{query ? boardCopy.noMatchesBody : boardCopy.emptyBody}</p>
        </div>
      ) : (
        <ul className="mt-6 grid gap-3">
          {projects.map((project) => (
            <li key={project.id}>
              <Link
                href={`/boards/${project.id}`}
                data-testid={`board-project-${project.id}`}
                className="block rounded-xl border border-slate-200 bg-surface px-4 py-4 shadow-[0_1px_2px_rgba(16,27,45,0.05)] hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-semibold break-words text-ink">{project.name}</p>
                    {project.clientName ? (
                      <span className="mt-1 inline-flex rounded-full bg-primary-50 px-2 py-0.5 text-xs font-medium text-accent">
                        {project.clientName}
                      </span>
                    ) : null}
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-slate-600 sm:grid-cols-4">
                    <div>
                      <dt className="text-xs uppercase tracking-wide text-slate-500">{boardCopy.openTasks}</dt>
                      <dd className="font-medium text-ink">{project.openCount}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wide text-slate-500">{boardCopy.completedTasks}</dt>
                      <dd className="font-medium text-ink">{project.completedCount}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wide text-slate-500">{boardCopy.backlogTasks}</dt>
                      <dd className="font-medium text-ink">{project.backlogCount}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wide text-slate-500">{boardCopy.trackedTime}</dt>
                      <dd className="font-medium text-ink">{formatTrackedDuration(project.trackedMs)}</dd>
                    </div>
                  </dl>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
