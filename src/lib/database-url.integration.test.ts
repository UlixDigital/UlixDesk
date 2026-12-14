import { afterAll, expect, it } from "vitest";
import { prisma } from "@/lib/db";

afterAll(async () => {
  await prisma.$disconnect();
});

it("forces the Postgres session to UTC", async () => {
  const rows = await prisma.$queryRaw<Array<{ TimeZone: string }>>`SHOW timezone`;
  expect(rows[0]?.TimeZone).toBe("UTC");
});
