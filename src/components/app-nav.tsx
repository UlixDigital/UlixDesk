"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType, SVGProps } from "react";
import {
  BuildingIcon,
  ChartIcon,
  ClockIcon,
  DashboardIcon,
  DeskIcon,
  DocumentIcon,
  FolderIcon,
  KeyIcon,
  MyDeskIcon,
  OnboardingIcon,
  PlannerIcon,
  UsersIcon,
} from "@/components/icons";
import { buildAppNav, currentAppNavHref, flattenAppNav, type AppNavLink } from "@/lib/app-nav";
import { cn } from "@/lib/cn";

const icons: Record<string, ComponentType<SVGProps<SVGSVGElement>>> = {
  "/dashboard": DashboardIcon,
  "/my-desk": MyDeskIcon,
  "/boards": FolderIcon,
  "/planner": PlannerIcon,
  "/desk": DeskIcon,
  "/desk/reports": ChartIcon,
  "/clients": BuildingIcon,
  "/projects": FolderIcon,
  "/onboarding": OnboardingIcon,
  "/timesheets": ClockIcon,
  "/reports": ChartIcon,
  "/invoices": DocumentIcon,
  "/quotations": DocumentIcon,
  "/team": UsersIcon,
  "/settings": KeyIcon,
};

function NavLink({
  item,
  currentHref,
  onNavigate,
}: {
  item: AppNavLink;
  currentHref: string | null;
  onNavigate?: () => void;
}) {
  const current = item.href === currentHref;
  const Icon = icons[item.href] ?? DocumentIcon;
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      title={item.label}
      onClick={onNavigate}
      className={cn(
        "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        current
          ? "bg-primary-50 text-accent"
          : "text-slate-600 hover:bg-primary-50 hover:text-accent",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {item.label}
    </Link>
  );
}

export function AppNav({
  role,
  showTeam = false,
  showFinancials,
  showDashboard,
  showPlanner = true,
  onNavigate,
}: {
  role?: string;
  showTeam?: boolean;
  /** Defaults to showTeam so existing owner and admin nav stays the same. */
  showFinancials?: boolean;
  showDashboard?: boolean;
  /** Planner is available to every workspace role. */
  showPlanner?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const inferredRole =
    role ??
    (showTeam
      ? "owner"
      : (showFinancials ?? showTeam)
        ? "admin"
        : (showDashboard ?? showTeam)
          ? "manager"
          : "member");
  const model = buildAppNav({ role: inferredRole });
  const top = model.top.filter((item) => {
    if (item.href === "/dashboard") return showDashboard ?? inferredRole !== "member";
    return true;
  });
  const groups = model.groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.href === "/planner") return showPlanner;
        if (item.href === "/invoices" || item.href === "/quotations") {
          return showFinancials ?? (inferredRole === "owner" || inferredRole === "admin");
        }
        return true;
      }),
    }))
    .filter((group) => group.items.length > 0);

  const currentHref = currentAppNavHref(flattenAppNav(model), pathname);

  return (
    <nav aria-label="Primary" className="flex flex-col gap-1 px-3 pb-4">
      {top.map((item) => (
        <NavLink key={item.href} item={item} currentHref={currentHref} onNavigate={onNavigate} />
      ))}
      {groups.map((group) => (
        <div key={group.id} className="mt-3" role="group" aria-label={group.label}>
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {group.label}
          </p>
          <div className="flex flex-col gap-1">
            {group.items.map((item) => (
              <NavLink key={item.href} item={item} currentHref={currentHref} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ))}
      <div className="mt-3 flex flex-col gap-1">
        {model.bottom.map((item) => (
          <NavLink key={item.href} item={item} currentHref={currentHref} onNavigate={onNavigate} />
        ))}
      </div>
    </nav>
  );
}
