"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { resolveTheme, THEME_STORAGE_KEY, themeCookieHeader } from "@/lib/theme";

/** Keeps cookie and localStorage aligned with the SSR theme after login or reload. */
export function ThemeSync() {
  const pathname = usePathname();
  useEffect(() => {
    const locked = document.documentElement.getAttribute("data-theme-locked");
    const theme =
      locked === "anon" ? "dark" : resolveTheme(document.documentElement.getAttribute("data-theme"));
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.style.colorScheme = theme;
    document.cookie = themeCookieHeader(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Private mode can block storage. The cookie still persists the choice.
    }
  }, [pathname]);
  return null;
}
