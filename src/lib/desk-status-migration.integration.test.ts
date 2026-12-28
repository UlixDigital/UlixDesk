import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DESK_TICKET_STATUSES } from "@/lib/desk-workflow";

const SCHEMA = "desk_status_migration";
const APP_ROLES = ["ulixdesk_staging_app", "ulixdesk_production_app"];
const LEGACY = [
  ["WAITING_TO_START", "OPEN"],
  ["TASK_IN_PROGRESS", "IN_PROGRESS"],
  ["ON_HOLD", "IN_PROGRESS"],
  ["CHANGES_REQUIRED", "CHANGES_REQUIRED"],
  ["SUPPORT_NEEDED_FROM_TEAM_LEAD", "ESCALATED_TO_TEAM_LEAD"],
  ["UNDER_REVIEW", "HUMAN_QA"],
  ["COMPLETED_BY_DEV_TEAM", "HUMAN_QA"],
  ["AI_REVIEW", "AI_REVIEW"],
  ["WAITING_FOR_CUSTOMER", "WAITING_FOR_CUSTOMER"],
  ["CUSTOMER_RESPONDED", "CUSTOMER_RESPONDED"],
  ["CANCELLED", "CANCELLED"],
  ["DONE", "COMPLETED"],
] as const;

const migration = readFileSync(
  path.join(process.cwd(), "prisma/migrations/20261228180000_desk_status_workflow/migration.sql"),
  "utf8",
);

const client = new Client({ connectionString: "postgresql://ulixdesk:ulixdesk@127.0.0.1:5432/ulixdesk_test" });
const createdRoles: string[] = [];

beforeAll(async () => {
  await client.connect();
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await client.query(`CREATE SCHEMA ${SCHEMA}`);
  // Only this schema, so the migration cannot touch the real tables.
  await client.query(`SET search_path TO ${SCHEMA}`);
  for (const role of APP_ROLES) {
    const found = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
    if (found.rowCount) continue;
    await client.query(`CREATE ROLE ${role} NOLOGIN`);
    createdRoles.push(role);
  }
  await client.query(
    `CREATE TYPE "DeskTicketStatus" AS ENUM (${LEGACY.map(([from]) => `'${from}'`).join(", ")})`,
  );
  await client.query(
    `CREATE TABLE "DeskTicket" ("id" TEXT PRIMARY KEY, "status" "DeskTicketStatus" NOT NULL DEFAULT 'WAITING_TO_START')`,
  );
  await client.query(`CREATE INDEX "DeskTicket_status_idx" ON "DeskTicket"("status")`);
  for (const [from] of LEGACY) {
    await client.query(`INSERT INTO "DeskTicket" ("id", "status") VALUES ($1, $1::text::"DeskTicketStatus")`, [from]);
  }
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  for (const role of createdRoles) await client.query(`DROP ROLE ${role}`);
  await client.end();
});

async function snapshot() {
  const rows = await client.query<{ id: string; status: string }>(
    `SELECT "id", "status"::text AS status FROM "DeskTicket"`,
  );
  const labels = await client.query<{ label: string }>(
    `SELECT enumlabel::text AS label FROM pg_enum
     WHERE enumtypid = to_regtype('"DeskTicketStatus"') ORDER BY enumsortorder`,
  );
  await client.query(`INSERT INTO "DeskTicket" ("id") VALUES ('default-probe')`);
  const probe = await client.query<{ status: string }>(
    `DELETE FROM "DeskTicket" WHERE "id" = 'default-probe' RETURNING "status"::text AS status`,
  );
  return {
    rows: Object.fromEntries(rows.rows.map((row) => [row.id, row.status])),
    labels: labels.rows.map((row) => row.label),
    defaultStatus: probe.rows[0]?.status,
  };
}

describe("desk status migration", () => {
  it("maps legacy rows, grants the app roles, and is a no-op when run again", async () => {
    const expected = {
      rows: Object.fromEntries(LEGACY),
      labels: [...DESK_TICKET_STATUSES],
      defaultStatus: "OPEN",
    };

    await client.query(migration);
    expect(await snapshot()).toEqual(expected);
    const typeId = async () =>
      (await client.query<{ oid: string }>(`SELECT to_regtype('"DeskTicketStatus"')::oid::text AS oid`)).rows[0]?.oid;
    const swapped = await typeId();

    await client.query(migration);
    expect(await snapshot()).toEqual(expected);
    expect(await typeId()).toBe(swapped);

    for (const role of APP_ROLES) {
      for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        const result = await client.query<{ ok: boolean }>(
          `SELECT has_table_privilege($1, '${SCHEMA}."DeskTicket"', $2) AS ok`,
          [role, privilege],
        );
        expect(result.rows[0]?.ok, `${role} ${privilege}`).toBe(true);
      }
      const usage = await client.query<{ ok: boolean }>(
        `SELECT has_type_privilege($1, '${SCHEMA}."DeskTicketStatus"', 'USAGE') AS ok`,
        [role],
      );
      expect(usage.rows[0]?.ok, `${role} type usage`).toBe(true);
    }
  });
});
