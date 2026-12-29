import Link from "next/link";
import { boardCopy } from "@/lib/board-copy";
import { ui } from "@/lib/ui";

export default function BoardNotFound() {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-surface px-6 py-12 text-center shadow-sm">
      <h1 className="text-xl font-semibold text-ink">Project board not found</h1>
      <p className="mt-2 text-sm text-slate-600">{boardCopy.notFound}</p>
      <Link href="/boards" className={`${ui.primaryButton} mt-6`}>
        Back to projects
      </Link>
    </div>
  );
}
