"use client";

import { useEffect, useState } from "react";

function formatUtc(iso: string, dateOnly: boolean) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  if (dateOnly) {
    return date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "UTC",
  });
}

function formatLocal(iso: string, dateOnly: boolean) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  if (dateOnly) {
    return date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** SSR renders UTC so the first paint matches. The browser then switches to local time. */
export function LocalDateTime({
  iso,
  dateOnly = false,
}: {
  iso: string | null | undefined;
  dateOnly?: boolean;
}) {
  const [text, setText] = useState(() => (iso ? formatUtc(iso, dateOnly) : "—"));

  useEffect(() => {
    if (!iso) {
      setText("—");
      return;
    }
    setText(formatLocal(iso, dateOnly));
  }, [iso, dateOnly]);

  if (!iso) return <span>—</span>;
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}
