import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { ExpandSidebarButton } from "@/components/sidebar-collapse";
import { TimerBar } from "@/components/timer-bar";
import { cn } from "@/lib/cn";
import { requireUser } from "@/lib/auth";
import { dashboardLandingPath } from "@/lib/dashboard-format";
import { can } from "@/lib/permissions";
import { roleLabel } from "@/lib/users-validation";

export async function AppShell({
  children,
  wide = false,
  planner = false,
}: {
  children: ReactNode;
  wide?: boolean;
  planner?: boolean;
}) {
  const user = await requireUser();
  const frame = wide ? "mx-auto w-full max-w-6xl" : "mx-auto w-full max-w-5xl";
  return (
    <div className={cn("min-h-screen text-ink", planner ? "planner-shell planner-workspace-shell" : "bg-page")}>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <ExpandSidebarButton />
      <div
        className={cn(
          "app-shell-grid md:grid md:grid-cols-[248px_minmax(0,1fr)]",
          planner ? "md:h-screen md:min-h-0" : "md:min-h-screen",
        )}
      >
        <AppSidebar
          name={user.name}
          role={roleLabel(user.role)}
          showTeam={can(user, "manageTeam")}
          showFinancials={can(user, "viewFinancials")}
          showDashboard={can(user, "viewDashboard")}
          showPlanner={can(user, "usePlanner")}
          roleKey={user.role}
          homeHref={dashboardLandingPath(user.role)}
        />
        <div className={cn("min-w-0 max-w-full", planner && "flex min-h-0 flex-col md:h-screen")}>
          <TimerBar frameClass={planner ? "w-full" : frame} />
          <main
            id="main-content"
            className={
              planner
                ? "planner-canvas min-h-0 min-w-0 flex-1 overflow-hidden"
                : cn(frame, "min-w-0 overflow-x-clip px-4 py-6 sm:px-6 sm:py-8")
            }
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
