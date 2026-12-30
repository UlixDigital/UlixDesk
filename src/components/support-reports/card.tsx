import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export const cardClass = "rounded-xl border border-slate-200 bg-surface shadow-[0_1px_2px_rgba(16,27,45,0.05)]";

export function Card({
  title,
  intro,
  aside,
  testId,
  className,
  children,
}: {
  title: string;
  intro?: string;
  aside?: ReactNode;
  testId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} data-testid={testId} className={cn(cardClass, "flex min-w-0 flex-col p-4", className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {intro ? <p className="mt-0.5 text-xs text-slate-500">{intro}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

const tones = {
  good: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  bad: "bg-rose-500/10 text-rose-700 dark:text-rose-400",
  info: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  neutral: "bg-slate-500/10 text-slate-600",
} as const;

export type PillTone = keyof typeof tones;

export function Pill({
  tone,
  dot = false,
  className,
  children,
  testId,
}: {
  tone: PillTone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      data-tone={tone}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
        tones[tone],
        className,
      )}
    >
      {dot ? <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}
