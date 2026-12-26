import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { cookies } from "next/headers";
import { StagingBanner } from "@/components/staging-banner";
import { TimezoneSync } from "@/components/timezone-sync";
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
  const theme = resolveTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en" data-theme={theme} style={{ colorScheme: theme }} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
      </head>
      <body className={`${geistSans.className} antialiased`}>
        <StagingBanner />
        <TimezoneSync />
        {children}
      </body>
    </html>
  );
}
