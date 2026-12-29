import { AppShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";

export default function MyDeskLayout({ children }: { children: React.ReactNode }) {
  return <AppShell wide>{children}</AppShell>;
}
