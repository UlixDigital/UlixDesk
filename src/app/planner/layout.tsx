import { AppShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";

export default function PlannerLayout({ children }: { children: React.ReactNode }) {
  return <AppShell planner>{children}</AppShell>;
}
