import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { cookies, headers } from "next/headers";
import { StagingBanner } from "@/components/staging-banner";
import { ThemeSync } from "@/components/theme-sync";
import { TimezoneSync } from "@/components/timezone-sync";
import { isPortalPath } from "@/lib/portal-host";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { getCurrentUser } from "@/lib/session";
import { resolveSidebarCollapsed, SIDEBAR_BOOTSTRAP_SCRIPT, SIDEBAR_COOKIE } from "@/lib/sidebar";
import { resolveTheme, THEME_BOOTSTRAP_SCRIPT, THEME_COOKIE } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "UlixDesk",
    template: "%s · UlixDesk",
  },
  description: "Internal time tracking for UlixDesk.",
  robots: { index: false, follow: false },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jar = await cookies();
  const pathname = (await headers()).get(REQUEST_PATH_HEADER) ?? "";
  const portal = isPortalPath(pathname);
  const user = portal ? null : await getCurrentUser();
  const theme = portal
    ? resolveTheme(jar.get(THEME_COOKIE)?.value)
    : user
      ? resolveTheme(user.themePreference)
      : "dark";
  const themeLocked = portal ? "portal" : user ? "user" : "anon";
  const sidebarCollapsed = resolveSidebarCollapsed(jar.get(SIDEBAR_COOKIE)?.value);
  return (
    <html
      lang="en"
      data-theme={theme}
      data-theme-locked={themeLocked}
      data-sidebar-collapsed={sidebarCollapsed ? "true" : "false"}
      style={{ colorScheme: theme }}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_BOOTSTRAP_SCRIPT }} />
      </head>
      <body className={`${geistSans.className} antialiased`}>
        <StagingBanner />
        <TimezoneSync />
        <ThemeSync />
        {children}
      </body>
    </html>
  );
}
