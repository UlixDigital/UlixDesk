import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCHEMA = "todo_detail_parity_migration";
const APP_ROLES = ["ulixdesk_staging_app", "ulixdesk_production_app"];
const NEW_COLUMNS = ["customerId", "detailsHtml", "dueDate", "reporterEmail", "reporterId", "source", "websiteUrl"];

const migration = readFileSync(
  path.join(process.cwd(), "prisma/migrations/20261229120000_todo_detail_parity/migration.sql"),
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
  await client.query(`CREATE TABLE "User" ("id" TEXT PRIMARY KEY)`);
  await client.query(`CREATE TABLE "DeskCustomer" ("id" TEXT PRIMARY KEY)`);
  await client.query(`CREATE TABLE "Todo" ("id" TEXT PRIMARY KEY, "title" TEXT NOT NULL, "description" TEXT)`);
  await client.query(`INSERT INTO "Todo" ("id", "title", "description") VALUES ('old', 'Old task', 'Kept')`);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  for (const role of createdRoles) await client.query(`DROP ROLE ${role}`);
  await client.end();
});

describe("task detail parity migration", () => {
  it("is additive, keeps existing rows, grants both app roles, and can run twice", async () => {
    await client.query(migration);
    await client.query(`INSERT INTO "TodoComment" ("id", "todoId", "body") VALUES ('c1', 'old', '<p>Hi</p>')`);
    await client.query(migration);

    const rows = await client.query(`SELECT * FROM "Todo"`);
    expect(rows.rows).toEqual([
      { id: "old", title: "Old task", description: "Kept", ...Object.fromEntries(NEW_COLUMNS.map((name) => [name, null])) },
    ]);
    const columns = await client.query<{ column_name: string; is_nullable: string }>(
      `SELECT column_name, is_nullable FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = 'Todo' AND column_name = ANY($2) ORDER BY column_name`,
      [SCHEMA, NEW_COLUMNS],
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(NEW_COLUMNS);
    expect(columns.rows.every((row) => row.is_nullable === "YES")).toBe(true);
    const comment = await client.query<{ visibility: string }>(`SELECT "visibility" FROM "TodoComment"`);
    expect(comment.rows).toEqual([{ visibility: "INTERNAL" }]);

    for (const role of APP_ROLES) {
      for (const table of ["Todo", "TodoComment", "TodoAttachment"]) {
        for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
          const result = await client.query<{ ok: boolean }>(
            `SELECT has_table_privilege($1, '${SCHEMA}."${table}"', $2) AS ok`,
            [role, privilege],
          );
          expect(result.rows[0]?.ok, `${role} ${table} ${privilege}`).toBe(true);
        }
      }
    }

    await client.query(`DELETE FROM "Todo" WHERE "id" = 'old'`);
    expect((await client.query(`SELECT 1 FROM "TodoComment"`)).rowCount).toBe(0);
  });
});
