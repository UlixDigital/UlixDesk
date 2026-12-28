import Link from "next/link";
import { portalCopy } from "@/lib/portal-copy";
import { ui } from "@/lib/ui";

export default function PortalNotFound() {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-surface px-6 py-12 text-center shadow-sm">
      <h1 className="text-xl font-semibold text-ink">{portalCopy.notFoundTitle}</h1>
      <p className="mt-2 text-sm text-slate-600">{portalCopy.notFoundBody}</p>
      <Link href="/portal" className={`${ui.primaryButton} mt-6`}>
        {portalCopy.notFoundAction}
      </Link>
    </div>
  );
}
