import { describe, expect, it } from "vitest";
import { withUtcTimeZone as scriptWithUtcTimeZone } from "../../scripts/lib/database-url.mjs";
import { withUtcTimeZone } from "@/lib/database-url";

const plain = "postgresql://ulixdesk:ulixdesk@127.0.0.1:5432/ulixdesk_test";

describe("database URL timezone", () => {
  it("adds TimeZone=UTC and does not repeat it", () => {
    const once = withUtcTimeZone(plain);
    const twice = withUtcTimeZone(once);
    expect(new URL(once).searchParams.get("options")).toBe("-c TimeZone=UTC");
    expect(new URL(twice).searchParams.get("options")).toBe("-c TimeZone=UTC");
    expect(new URL(twice).pathname).toBe("/ulixdesk_test");
  });

  it("keeps other options and replaces a different TimeZone", () => {
    const merged = withUtcTimeZone(`${plain}?schema=public&options=-c%20statement_timeout%3D5s`);
    const params = new URL(merged).searchParams;
    expect(params.get("schema")).toBe("public");
    expect(params.get("options")).toContain("statement_timeout=5s");
    expect(params.get("options")).toContain("-c TimeZone=UTC");
    expect(params.get("options")?.match(/TimeZone=/gi)).toHaveLength(1);

    const replaced = withUtcTimeZone(`${plain}?options=-c%20TimeZone%3DAsia%2FColombo`);
    expect(new URL(replaced).searchParams.get("options")).toBe("-c TimeZone=UTC");
  });

  it("matches the script copy used by bootstrap and seed", () => {
    const samples = [
      plain,
      withUtcTimeZone(plain),
      `${plain}?schema=public&options=-c%20statement_timeout%3D5s`,
    ];
    for (const sample of samples) {
      expect(scriptWithUtcTimeZone(sample)).toBe(withUtcTimeZone(sample));
    }
  });
});
