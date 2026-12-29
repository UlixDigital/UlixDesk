import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCHEMA = "email_notification_settings_migration";
const APP_ROLES = ["ulixdesk_staging_app", "ulixdesk_production_app"];
const COLUMNS = [
  "emailInvoicesEnabled",
  "emailPortalInvitesEnabled",
  "emailTeamInvitesEnabled",
  "emailTicketUpdatesEnabled",
];

const migration = readFileSync(
  path.join(process.cwd(), "prisma/migrations/20261229150000_email_notification_settings/migration.sql"),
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
  await client.query(`CREATE TABLE "WorkspaceSettings" ("id" TEXT PRIMARY KEY, "timeZone" TEXT NOT NULL)`);
  await client.query(`INSERT INTO "WorkspaceSettings" ("id", "timeZone") VALUES ('workspace', 'Asia/Colombo')`);
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  for (const role of createdRoles) await client.query(`DROP ROLE ${role}`);
  await client.end();
});

describe("email notification settings migration", () => {
  it("adds four switches that start on, keeps a saved off, grants both app roles, and can run twice", async () => {
    await client.query(migration);
    await client.query(`UPDATE "WorkspaceSettings" SET "emailTicketUpdatesEnabled" = false`);
    await client.query(migration);

    const rows = await client.query(`SELECT * FROM "WorkspaceSettings"`);
    expect(rows.rows).toEqual([
      {
        id: "workspace",
        timeZone: "Asia/Colombo",
        emailInvoicesEnabled: true,
        emailPortalInvitesEnabled: true,
        emailTicketUpdatesEnabled: false,
        emailTeamInvitesEnabled: true,
      },
    ]);
    const columns = await client.query(
      `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
       WHERE table_schema = $1 AND column_name = ANY($2) ORDER BY column_name`,
      [SCHEMA, COLUMNS],
    );
    expect(columns.rows).toEqual(
      COLUMNS.map((name) => ({ column_name: name, data_type: "boolean", is_nullable: "NO", column_default: "true" })),
    );

    for (const role of APP_ROLES) {
      for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        const result = await client.query<{ ok: boolean }>(
          `SELECT has_table_privilege($1, '${SCHEMA}."WorkspaceSettings"', $2) AS ok`,
          [role, privilege],
        );
        expect(result.rows[0]?.ok, `${role} ${privilege}`).toBe(true);
      }
    }
  });
});
