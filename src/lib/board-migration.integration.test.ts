import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCHEMA = "project_board_tasks_migration";
const APP_ROLES = ["ulixdesk_staging_app", "ulixdesk_production_app"];

const migration = readFileSync(
  path.join(process.cwd(), "prisma/migrations/20261229100000_project_board_tasks/migration.sql"),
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
  await client.query(`
    CREATE TABLE "Todo" (
      "id" TEXT PRIMARY KEY,
      "status" TEXT NOT NULL DEFAULT 'open'
    )
  `);
  await client.query(`INSERT INTO "Todo" ("id", "status") VALUES ('open-row', 'open'), ('done-row', 'done')`);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  for (const role of createdRoles) await client.query(`DROP ROLE ${role}`);
  await client.end();
});

describe("project board task migration", () => {
  it("adds board columns, backfills done rows, grants app roles, and is a no-op when run again", async () => {
    await client.query(migration);
    const first = await client.query<{ id: string; boardStatus: string; inBacklog: boolean; priority: string }>(
      `SELECT "id", "boardStatus", "inBacklog", "priority" FROM "Todo" ORDER BY "id"`,
    );
    expect(first.rows).toEqual([
      { id: "done-row", boardStatus: "COMPLETED", inBacklog: false, priority: "MEDIUM" },
      { id: "open-row", boardStatus: "OPEN", inBacklog: false, priority: "MEDIUM" },
    ]);

    await client.query(`UPDATE "Todo" SET "boardStatus" = 'IN_PROGRESS' WHERE "id" = 'open-row'`);
    await client.query(migration);
    const second = await client.query<{ boardStatus: string }>(`SELECT "boardStatus" FROM "Todo" WHERE "id" = 'open-row'`);
    expect(second.rows[0]?.boardStatus).toBe("IN_PROGRESS");

    for (const role of APP_ROLES) {
      for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        const result = await client.query<{ ok: boolean }>(
          `SELECT has_table_privilege($1, '${SCHEMA}."Todo"', $2) AS ok`,
          [role, privilege],
        );
        expect(result.rows[0]?.ok, `${role} ${privilege}`).toBe(true);
      }
    }
  });
});
