import { ThemeToggle } from "@/components/theme-toggle";

export function ThemeSettings() {
  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-4 shadow-[0_1px_2px_rgba(16,27,45,0.05)] sm:p-6">
      <h2 className="text-lg font-semibold text-ink">Appearance</h2>
      <p className="mt-1 text-sm text-slate-600">
        Dark is the default. Switch to Light anytime; the choice stays on this browser.
      </p>
      <div className="mt-4 max-w-xs">
        <ThemeToggle />
      </div>
    </section>
  );
}
