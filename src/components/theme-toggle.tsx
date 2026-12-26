"use client";

import { useEffect, useState } from "react";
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

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);

  useEffect(() => {
    setTheme(readDomTheme());
  }, []);

  function choose(next: Theme) {
    applyTheme(next);
    setTheme(next);
  }

  return (
    <div
      role="group"
      aria-label="Theme"
      className="grid w-full grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
    >
      <ThemeChoice
        label="Dark"
        pressed={theme === "dark"}
        onClick={() => choose("dark")}
      />
      <ThemeChoice
        label="Light"
        pressed={theme === "light"}
        onClick={() => choose("light")}
      />
    </div>
  );
}

function ThemeChoice({
  label,
  pressed,
  onClick,
}: {
  label: "Dark" | "Light";
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      data-theme-choice={label.toLowerCase()}
      onClick={onClick}
      className={cn(
        "rounded-md px-2 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        pressed
          ? "bg-surface text-ink shadow-sm"
          : "text-slate-600 hover:text-ink",
      )}
    >
      {label}
    </button>
  );
}
