const UTC_TIME_ZONE = "-c TimeZone=UTC";

/**
 * Force the Postgres session to UTC so date columns do not shift when the
 * server timezone is Asia/Colombo. Existing query params stay. A TimeZone
 * setting already in `options` is replaced, not repeated.
 */
export function withUtcTimeZone(databaseUrl: string) {
  if (!databaseUrl.trim()) return databaseUrl;
  const url = new URL(databaseUrl);
  const current = url.searchParams.get("options") ?? "";
  const withoutTimeZone = current
    .replace(/(?:^|\s)-c\s+TimeZone=\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const options = withoutTimeZone ? `${withoutTimeZone} ${UTC_TIME_ZONE}` : UTC_TIME_ZONE;
  url.searchParams.set("options", options);
  return url.toString();
}
