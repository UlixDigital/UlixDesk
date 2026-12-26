import Link from "next/link";
import { plannerCopy } from "@/lib/planner-copy";

export default function PlannerNotFound() {
  return (
    <div className="planner-canvas planner-board-canvas flex h-full items-center justify-center px-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">{plannerCopy.notFound}</h1>
        <Link href="/planner" className="mt-4 inline-flex rounded-lg bg-white/10 px-3 py-2 text-sm">
          Back to Planner
        </Link>
      </div>
    </div>
  );
}
