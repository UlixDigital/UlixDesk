import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { cookies } from "next/headers";
import { StagingBanner } from "@/components/staging-banner";
import { ThemeSync } from "@/components/theme-sync";
import { TimezoneSync } from "@/components/timezone-sync";
import { getCurrentUser } from "@/lib/session";
import { resolveSidebarCollapsed, SIDEBAR_BOOTSTRAP_SCRIPT, SIDEBAR_COOKIE } from "@/lib/sidebar";
import { resolveTheme, THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";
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
  const user = await getCurrentUser();
  const theme = user ? resolveTheme(user.themePreference) : "dark";
  const sidebarCollapsed = resolveSidebarCollapsed(jar.get(SIDEBAR_COOKIE)?.value);
  return (
    <html
      lang="en"
      data-theme={theme}
      data-theme-locked={user ? "user" : "anon"}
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
