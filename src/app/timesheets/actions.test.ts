import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  forbidden: () => {
    const error = new Error("Forbidden");
    (error as Error & { digest: string }).digest = "NEXT_HTTP_ERROR_FALLBACK;403";
    throw error;
  },
}));

import {
  deleteTimeEntryAction,
  saveTimeEntryAction,
  startTimerAction,
} from "@/app/timesheets/actions";
import { prisma } from "@/lib/db";
import { createProject } from "@/lib/projects";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { signInAs } from "@/lib/test-actor";
import { timeCopy } from "@/lib/time-copy";
import { getRunningTimer } from "@/lib/time-entries";
import {
  emptyTimeEntryFormValues,
  type TimeEntryFormState,
} from "@/lib/time-validation";

const initialState: TimeEntryFormState = {
  errors: {},
  values: emptyTimeEntryFormValues("UTC", "2026-10-09"),
};

function form(entries: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) formData.set(key, value);
  return formData;
}

let userId = "";

beforeEach(async () => {
  await resetTestDatabase();
  userId = (await signInAs("member", "timesheets@ulix.test")).user.id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("time entry actions", () => {
  it("rejects a blank project and an end date that is not after the start", async () => {
    const missing = await saveTimeEntryAction(
      initialState,
      form({
        projectId: "",
        date: "2026-01-15",
        startTime: "09:00",
        endTime: "10:00",
        billable: "true",
        timeZone: "UTC",
      }),
    );
    expect(missing.errors.projectId).toBe(timeCopy.projectRequired);

    const project = await createProject({
      name: "Website",
      description: null,
      clientId: null,
      billable: true,
    });
    const backwards = await saveTimeEntryAction(
      initialState,
      form({
        projectId: project.id,
        date: "2026-01-15",
        endDate: "2026-01-14",
        startTime: "10:00",
        endTime: "11:00",
        billable: "true",
        timeZone: "UTC",
      }),
    );
    expect(backwards.errors.endTime).toBe(timeCopy.endAfterStart);
    expect(await prisma.timeEntry.count()).toBe(0);
  });

  it("saves an overnight entry when To is not after From", async () => {
    const project = await createProject({
      name: "Website",
      description: null,
      clientId: null,
      billable: true,
    });
    await expect(
      saveTimeEntryAction(
        initialState,
        form({
          projectId: project.id,
          date: "2026-01-15",
          startTime: "23:00",
          endTime: "00:30",
          billable: "true",
          timeZone: "UTC",
        }),
      ),
    ).rejects.toThrow("REDIRECT:/timesheets?date=2026-01-15");
    const saved = await prisma.timeEntry.findFirstOrThrow();
    expect(saved.startedAt.toISOString()).toBe("2026-01-15T23:00:00.000Z");
    expect(saved.endedAt?.toISOString()).toBe("2026-01-16T00:30:00.000Z");
  });

  it("saves a manual entry in the requested timezone and warns on overlap", async () => {
    const project = await createProject({
      name: "Website",
      description: null,
      clientId: null,
      billable: false,
    });
    const fields = {
      projectId: project.id,
      date: "2026-01-15",
      startTime: "23:00",
      endTime: "23:30",
      billable: "true",
      note: "Late",
      timeZone: "America/Los_Angeles",
    };

    await expect(saveTimeEntryAction(initialState, form(fields))).rejects.toThrow(
      "REDIRECT:/timesheets?date=2026-01-15",
    );

    const saved = await prisma.timeEntry.findFirstOrThrow();
    expect(saved.startedAt.toISOString()).toBe("2026-01-16T07:00:00.000Z");
    expect(saved.billable).toBe(true);
    expect(saved.source).toBe("manual");

    await expect(
      saveTimeEntryAction(
        initialState,
        form({ ...fields, startTime: "23:15", endTime: "23:45" }),
      ),
    ).rejects.toThrow("REDIRECT:/timesheets?date=2026-01-15&notice=overlap");
  });

  it("saves a short timer entry without rewriting or zeroing its times", async () => {
    const project = await createProject({
      name: "Website",
      description: null,
      clientId: null,
      billable: true,
    });
    const entry = await prisma.timeEntry.create({
      data: {
        projectId: project.id,
        userId,
        startedAt: new Date("2026-01-15T14:36:12.417Z"),
        endedAt: new Date("2026-01-15T14:36:17.717Z"),
        billable: true,
        source: "timer",
      },
    });
    const fields = {
      id: entry.id,
      projectId: project.id,
      date: "2026-01-15",
      startTime: "20:06:12",
      endTime: "20:06:17",
      billable: "true",
      note: "Renamed",
      timeZone: "Asia/Colombo",
    };

    await expect(saveTimeEntryAction(initialState, form(fields))).rejects.toThrow(
      "REDIRECT:/timesheets?date=2026-01-15",
    );
    const renamed = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(renamed.note).toBe("Renamed");
    expect(renamed.startedAt).toEqual(entry.startedAt);
    expect(renamed.endedAt).toEqual(entry.endedAt);

    await expect(
      saveTimeEntryAction(initialState, form({ ...fields, endTime: "20:06:30" })),
    ).rejects.toThrow("REDIRECT:/timesheets?date=2026-01-15");
    const longer = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(longer.endedAt!.getTime() - longer.startedAt.getTime()).toBe(18_000);
  });

  it("refuses a new entry on an archived project", async () => {
    const project = await createProject({
      name: "Old",
      description: null,
      clientId: null,
      billable: true,
    });
    await prisma.project.update({
      where: { id: project.id },
      data: { archivedAt: new Date() },
    });
    const result = await saveTimeEntryAction(
      initialState,
      form({
        projectId: project.id,
        date: "2026-01-15",
        startTime: "09:00",
        endTime: "10:00",
        billable: "true",
        timeZone: "UTC",
      }),
    );
    expect(result.errors.projectId).toBe(timeCopy.projectInactive);

    const missingProject = await saveTimeEntryAction(
      initialState,
      form({
        projectId: "missing-project",
        date: "2026-01-15",
        startTime: "09:00",
        endTime: "10:00",
        billable: "true",
        timeZone: "UTC",
      }),
    );
    expect(missingProject.errors.projectId).toBe(timeCopy.projectMissing);
  });

  it("deletes a saved entry and leaves a running timer in place", async () => {
    const project = await createProject({
      name: "Website",
      description: null,
      clientId: null,
      billable: true,
    });
    await expect(
      saveTimeEntryAction(
        initialState,
        form({
          projectId: project.id,
          date: "2026-01-15",
          startTime: "09:00",
          endTime: "10:00",
          billable: "true",
          timeZone: "UTC",
        }),
      ),
    ).rejects.toThrow("REDIRECT:");
    const saved = await prisma.timeEntry.findFirstOrThrow();

    await expect(
      deleteTimeEntryAction(form({ id: saved.id, date: "2026-01-15" })),
    ).rejects.toThrow("REDIRECT:/timesheets?date=2026-01-15");
    expect(await prisma.timeEntry.count()).toBe(0);

    const started = await startTimerAction(
      { error: null, warnings: [] },
      form({ projectId: project.id }),
    );
    expect(started.error).toBeNull();
    const again = await startTimerAction(
      { error: null, warnings: [] },
      form({ projectId: project.id }),
    );
    expect(again.error).toBe(timeCopy.timerAlready);
    const running = await getRunningTimer(userId);
    expect(running).not.toBeNull();
    await expect(
      deleteTimeEntryAction(form({ id: running!.id, date: "2026-01-15" })),
    ).rejects.toThrow("REDIRECT:/timesheets?date=2026-01-15&notice=running");
    expect(await getRunningTimer(userId)).not.toBeNull();
    expect(await prisma.timeEntry.count({ where: { endedAt: null } })).toBe(1);
  });

  it("lets a manager add time for another member and rejects a forged member userId", async () => {
    const project = await createProject({
      name: "Website",
      description: null,
      clientId: null,
      billable: true,
    });
    const other = await prisma.user.create({
      data: { email: "other-time@ulix.test", name: "Other Member", role: "member", passwordHash: "unused" },
    });
    const inactive = await prisma.user.create({
      data: {
        email: "inactive-time@ulix.test",
        name: "Inactive",
        role: "member",
        passwordHash: "unused",
        deactivatedAt: new Date(),
      },
    });
    const fields = {
      projectId: project.id,
      date: "2026-10-09",
      startTime: "09:00",
      endTime: "10:00",
      billable: "true",
      timeZone: "UTC",
      note: "forged",
      userId: other.id,
    };
    await expect(saveTimeEntryAction(initialState, form(fields))).rejects.toMatchObject({
      digest: expect.stringContaining("403"),
    });
    expect(await prisma.timeEntry.count({ where: { note: "forged" } })).toBe(0);

    const manager = await signInAs("manager", "manager-time@ulix.test");
    const { resolveCreateEntryOwner } = await import("@/lib/time-entry-owner");
    expect(await resolveCreateEntryOwner({ actor: manager.user, requestedUserId: other.id })).toEqual({
      ok: true,
      userId: other.id,
    });
    expect(await resolveCreateEntryOwner({ actor: manager.user, requestedUserId: inactive.id })).toMatchObject({
      ok: false,
      status: 400,
    });
    expect(
      await resolveCreateEntryOwner({ actor: { id: userId, role: "member" }, requestedUserId: other.id }),
    ).toMatchObject({ ok: false, status: 403 });

    await expect(
      saveTimeEntryAction(initialState, form({ ...fields, note: "Covering", userId: other.id })),
    ).rejects.toThrow(`REDIRECT:/timesheets?date=2026-10-09&user=${other.id}`);
    const saved = await prisma.timeEntry.findFirstOrThrow({ where: { note: "Covering" } });
    expect(saved.userId).toBe(other.id);
    const change = await prisma.timeChange.findFirstOrThrow({
      where: { timeEntryId: saved.id, action: "added" },
    });
    expect(change.actorId).toBe(manager.user.id);
    expect(change.entryUserId).toBe(other.id);

    const denied = await saveTimeEntryAction(
      initialState,
      form({ ...fields, note: "inactive", userId: inactive.id }),
    );
    expect(denied.errors.form).toBe(timeCopy.entryOwnerInvalid);
    expect(await prisma.timeEntry.count({ where: { note: "inactive" } })).toBe(0);
  });
});
