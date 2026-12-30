import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCHEMA = "support_sla_migration";
const APP_ROLES = ["ulixdesk_staging_app", "ulixdesk_production_app"];
const TABLES = ["DeskTicket", "DeskTicketComment"];

const migration = readFileSync(
  path.join(process.cwd(), "prisma/migrations/20261230120000_desk_support_sla_tracking/migration.sql"),
  "utf8",
);

const client = new Client({ connectionString: "postgresql://ulixdesk:ulixdesk@127.0.0.1:5432/ulixdesk_test" });
const createdRoles: string[] = [];

beforeAll(async () => {
  await client.connect();
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await client.query(`CREATE SCHEMA ${SCHEMA}`);
  await client.query(`SET search_path TO ${SCHEMA}`);
  for (const role of APP_ROLES) {
    const found = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
    if (found.rowCount) continue;
    await client.query(`CREATE ROLE ${role} NOLOGIN`);
    createdRoles.push(role);
  }
  // The two tables as they stood before this migration, reduced to the columns it reads.
  await client.query(`CREATE TABLE "DeskTicket" (
    "id" TEXT PRIMARY KEY, "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL
  )`);
  await client.query(`CREATE TABLE "DeskTicketComment" (
    "id" TEXT PRIMARY KEY, "ticketId" TEXT NOT NULL, "authorType" TEXT NOT NULL,
    "visibility" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL
  )`);
  await client.query(`INSERT INTO "DeskTicket" VALUES
    ('answered', 'OPEN', '2026-12-01 00:00', '2026-12-05 00:00'),
    ('internal-only', 'IN_PROGRESS', '2026-12-01 00:00', '2026-12-02 00:00'),
    ('done', 'COMPLETED', '2026-12-01 00:00', '2026-12-03 09:30'),
    ('cancelled', 'CANCELLED', '2026-12-01 00:00', '2026-12-02 00:00')`);
  await client.query(`INSERT INTO "DeskTicketComment" VALUES
    ('c1', 'answered', 'CUSTOMER', 'PUBLIC', '2026-12-01 00:10'),
    ('c2', 'answered', 'STAFF', 'INTERNAL', '2026-12-01 00:20'),
    ('c3', 'answered', 'STAFF', 'PUBLIC', '2026-12-01 03:00'),
    ('c4', 'answered', 'STAFF', 'PUBLIC', '2026-12-01 01:00'),
    ('c5', 'internal-only', 'STAFF', 'INTERNAL', '2026-12-01 00:30'),
    ('c6', 'internal-only', 'CUSTOMER', 'PUBLIC', '2026-12-01 00:40')`);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  for (const role of createdRoles) await client.query(`DROP ROLE ${role}`);
  await client.end();
});

async function rows() {
  const result = await client.query(
    `SELECT "id", "status",
       to_char("firstRespondedAt", 'DD HH24:MI') AS "responded",
       to_char("resolvedAt", 'DD HH24:MI') AS "resolved",
       to_char("updatedAt", 'DD HH24:MI') AS "updated",
       "reopenedCount", "reopenedAt"
     FROM "DeskTicket" ORDER BY "id"`,
  );
  return result.rows;
}

const row = (id: string, status: string, responded: string | null, resolved: string | null, updated: string) => ({
  id,
  status,
  responded,
  resolved,
  updated,
  reopenedCount: 0,
  reopenedAt: null,
});

describe("support SLA tracking migration", () => {
  it("backfills from existing rows without losing any, and can run twice", async () => {
    await client.query(migration);
    const expected = [
      row("answered", "OPEN", "01 01:00", null, "05 00:00"),
      row("cancelled", "CANCELLED", null, null, "02 00:00"),
      row("done", "COMPLETED", null, "03 09:30", "03 09:30"),
      row("internal-only", "IN_PROGRESS", null, null, "02 00:00"),
    ];
    expect(await rows()).toEqual(expected);

    await client.query(migration);
    expect(await rows()).toEqual(expected);
    const comments = await client.query(`SELECT count(*)::int AS count FROM "DeskTicketComment"`);
    expect(comments.rows[0].count).toBe(6);
  });

  it("keeps values recorded after the first run", async () => {
    await client.query(`UPDATE "DeskTicket" SET "resolvedAt" = '2026-12-02 12:00',
      "firstRespondedAt" = '2026-12-01 00:05', "reopenedCount" = 3, "reopenedAt" = '2026-12-04 00:00'
      WHERE "id" = 'done'`);
    await client.query(migration);
    const done = (await rows()).find((item) => item.id === "done");
    expect(done).toMatchObject({ responded: "01 00:05", resolved: "02 12:00", reopenedCount: 3 });
    expect(done?.reopenedAt).not.toBeNull();
  });

  it("adds the indexes and grants both app roles row access", async () => {
    const indexes = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND indexname LIKE 'DeskTicket_%_idx' ORDER BY 1`,
      [SCHEMA],
    );
    expect(indexes.rows.map((item) => item.indexname)).toEqual([
      "DeskTicket_firstRespondedAt_idx",
      "DeskTicket_reopenedAt_idx",
      "DeskTicket_resolvedAt_idx",
    ]);
    for (const role of APP_ROLES) {
      for (const table of TABLES) {
        for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
          const result = await client.query<{ ok: boolean }>(
            `SELECT has_table_privilege($1, '${SCHEMA}."${table}"', $2) AS ok`,
            [role, privilege],
          );
          expect(result.rows[0]?.ok, `${role} ${table} ${privilege}`).toBe(true);
        }
      }
    }
  });
});
