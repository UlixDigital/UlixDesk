/**
 * Keep this in step with src/lib/database-url.ts.
 * Scripts cannot import that TypeScript module.
 */
const UTC_TIME_ZONE = "-c TimeZone=UTC";

export function withUtcTimeZone(databaseUrl) {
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
