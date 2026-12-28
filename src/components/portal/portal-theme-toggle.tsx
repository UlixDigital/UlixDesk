"use client";

import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "@/components/icons";
import { applyTheme } from "@/components/theme-toggle";
import { cn } from "@/lib/cn";
import { DEFAULT_THEME, resolveTheme, type Theme } from "@/lib/theme";

function readDomTheme(): Theme {
  if (typeof document === "undefined") return DEFAULT_THEME;
  return resolveTheme(document.documentElement.getAttribute("data-theme"));
}

/** Cookie-only theme toggle. Portal customers have no staff theme preference. */
export function PortalThemeToggle() {
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);

  useEffect(() => {
    setTheme(readDomTheme());
  }, []);

  function choose(next: Theme) {
    applyTheme(next);
    setTheme(next);
  }

  return (
    <div role="group" aria-label="Theme" className="grid w-fit grid-cols-2 gap-1 rounded-lg border border-line bg-page p-1">
      <button
        type="button"
        aria-pressed={theme === "dark"}
        aria-label="Dark theme"
        title="Dark theme"
        onClick={() => choose("dark")}
        className={cn(
          "inline-flex h-8 w-8 items-center justify-center rounded-md",
          theme === "dark" ? "bg-surface-raised text-ink shadow-sm" : "text-slate-400 hover:text-ink",
        )}
      >
        <MoonIcon className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-pressed={theme === "light"}
        aria-label="Light theme"
        title="Light theme"
        onClick={() => choose("light")}
        className={cn(
          "inline-flex h-8 w-8 items-center justify-center rounded-md",
          theme === "light" ? "bg-surface-raised text-ink shadow-sm" : "text-slate-400 hover:text-ink",
        )}
      >
        <SunIcon className="h-4 w-4" />
      </button>
    </div>
  );
}
