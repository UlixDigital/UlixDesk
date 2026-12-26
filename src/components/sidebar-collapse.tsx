"use client";

import { useEffect, useState } from "react";
import { authCopy } from "@/lib/auth-copy";
import {
  resolveSidebarCollapsed,
  SIDEBAR_STORAGE_KEY,
  sidebarCookieHeader,
} from "@/lib/sidebar";

function readCollapsed() {
  if (typeof document === "undefined") return false;
  return document.documentElement.getAttribute("data-sidebar-collapsed") === "true";
}

export function applySidebarCollapsed(collapsed: boolean) {
  document.documentElement.setAttribute("data-sidebar-collapsed", collapsed ? "true" : "false");
  document.cookie = sidebarCookieHeader(collapsed);
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // Private mode can block storage. The cookie still persists the choice.
  }
}

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(readCollapsed());
    function onStorage(event: StorageEvent) {
      if (event.key !== SIDEBAR_STORAGE_KEY) return;
      const next = resolveSidebarCollapsed(event.newValue);
      applySidebarCollapsed(next);
      setCollapsed(next);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return [collapsed, setCollapsed] as const;
}

export function CollapseSidebarButton() {
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  return (
    <button
      type="button"
      className="absolute right-2 top-3 hidden rounded-lg p-1.5 text-slate-500 hover:bg-primary-50 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:inline-flex"
      aria-label={authCopy.collapseSidebar}
      aria-expanded={!collapsed}
      data-testid="collapse-sidebar"
      onClick={() => {
        applySidebarCollapsed(true);
        setCollapsed(true);
      }}
    >
      <ChevronIcon direction="left" />
    </button>
  );
}

export function ExpandSidebarButton() {
  const [, setCollapsed] = useSidebarCollapsed();
  return (
    <button
      type="button"
      className="sidebar-expand fixed left-0 top-1/2 z-30 hidden -translate-y-1/2 items-center rounded-r-lg border border-l-0 border-slate-200 bg-surface px-1.5 py-3 text-slate-600 shadow-md hover:bg-primary-50 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      aria-label={authCopy.expandSidebar}
      data-testid="expand-sidebar"
      onClick={() => {
        applySidebarCollapsed(false);
        setCollapsed(false);
      }}
    >
      <ChevronIcon direction="right" />
    </button>
  );
}

function ChevronIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      {direction === "left" ? (
        <path strokeLinecap="round" strokeLinejoin="round" d="M14.5 6.5 9 12l5.5 5.5" />
      ) : (
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 6.5 15 12l-5.5 5.5" />
      )}
    </svg>
  );
}
