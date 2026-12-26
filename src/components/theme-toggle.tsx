"use client";

import { useEffect, useState } from "react";
import { saveThemePreferenceAction } from "@/app/settings/actions";
import { MoonIcon, SunIcon } from "@/components/icons";
import {
  DEFAULT_THEME,
  resolveTheme,
  THEME_STORAGE_KEY,
  themeCookieHeader,
  type Theme,
} from "@/lib/theme";
import { cn } from "@/lib/cn";

function readDomTheme(): Theme {
  if (typeof document === "undefined") return DEFAULT_THEME;
  return resolveTheme(document.documentElement.getAttribute("data-theme"));
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
  document.cookie = themeCookieHeader(theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private mode can block storage. The cookie still persists the choice.
  }
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);

  useEffect(() => {
    setTheme(readDomTheme());
  }, []);

  function choose(next: Theme) {
    applyTheme(next);
    setTheme(next);
    void saveThemePreferenceAction(next);
  }

  return (
    <div
      role="group"
      aria-label="Theme"
      className={cn(
        "grid gap-1 rounded-lg border border-line bg-page p-1",
        compact ? "w-fit grid-cols-2" : "w-full grid-cols-2",
      )}
    >
      <ThemeChoice
        label="Dark"
        compact={compact}
        pressed={theme === "dark"}
        onClick={() => choose("dark")}
      />
      <ThemeChoice
        label="Light"
        compact={compact}
        pressed={theme === "light"}
        onClick={() => choose("light")}
      />
    </div>
  );
}

function ThemeChoice({
  label,
  compact,
  pressed,
  onClick,
}: {
  label: "Dark" | "Light";
  compact: boolean;
  pressed: boolean;
  onClick: () => void;
}) {
  const accessible = label === "Dark" ? "Dark theme" : "Light theme";
  const Icon = label === "Dark" ? MoonIcon : SunIcon;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={compact ? accessible : undefined}
      title={compact ? accessible : label}
      data-theme-choice={label.toLowerCase()}
      onClick={onClick}
      className={cn(
        "rounded-md font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        compact ? "inline-flex h-8 w-8 items-center justify-center" : "px-2 py-1.5 text-xs",
        pressed
          ? "bg-surface-raised text-ink shadow-sm"
          : "text-slate-400 hover:text-ink",
      )}
    >
      {compact ? <Icon className="h-4 w-4" /> : label}
    </button>
  );
}
