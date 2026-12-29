"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { logoutAction } from "@/app/login/actions";
import { AppNav } from "@/components/app-nav";
import { CollapseSidebarButton } from "@/components/sidebar-collapse";
import { ThemeToggle } from "@/components/theme-toggle";
import { UlixLogo } from "@/components/ulix-logo";
import { authCopy } from "@/lib/auth-copy";

export function AppSidebar({
  name,
  role,
  showTeam,
  showFinancials,
  showDashboard,
  showPlanner = true,
  roleKey,
  homeHref = "/clients",
}: {
  name: string;
  role: string;
  showTeam: boolean;
  showFinancials?: boolean;
  showDashboard?: boolean;
  showPlanner?: boolean;
  roleKey?: string;
  homeHref?: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target)) return;
      if (buttonRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    // Desktop pins this column to the viewport. The nav list scrolls on its
    // own so the footer (theme, user, Sign out) stays visible. Below md the
    // header stays in normal flow.
    <aside className="app-sidebar border-b border-slate-200 bg-sidebar text-ink md:relative md:sticky md:top-0 md:flex md:h-screen md:max-h-screen md:min-h-0 md:flex-col md:self-start md:overflow-hidden md:border-r md:border-b-0">
      <div className="flex items-center justify-between gap-3 px-4 py-4 md:block md:px-5 md:py-5 md:pr-10">
        <Link
          href={homeHref}
          className="block rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <UlixLogo height={44} />
        </Link>
        <CollapseSidebarButton />
        <button
          ref={buttonRef}
          type="button"
          className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-primary-50 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:hidden"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
        >
          {authCopy.menu}
        </button>
      </div>
      <div
        id={panelId}
        ref={panelRef}
        className={open ? "flex min-h-0 flex-1 flex-col" : "hidden md:flex md:min-h-0 md:flex-1 md:flex-col"}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
          <AppNav
            role={roleKey}
            showTeam={showTeam}
            showFinancials={showFinancials}
            showDashboard={showDashboard}
            showPlanner={showPlanner}
            onNavigate={() => setOpen(false)}
          />
        </div>
        <div className="mt-2 shrink-0 border-t border-slate-200 px-3 py-2 md:mt-0">
          <div className="px-3 pb-2">
            <ThemeToggle compact />
          </div>
          <p className="px-3 text-sm font-medium text-ink">{name}</p>
          <p className="px-3 text-xs text-slate-500">{role}</p>
          <form action={logoutAction} className="mt-2">
            <button
              type="submit"
              className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-primary-50 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {authCopy.signOut}
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
