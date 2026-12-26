import {
  PLANNER_BOARD_TITLE_MAX,
  PLANNER_HEADLINE_MAX,
  PLANNER_LIST_TITLE_MAX,
  PLANNER_SHORT_DESCRIPTION_MAX,
  PLANNER_TITLE_MAX,
  plannerCopy,
} from "@/lib/planner-copy";
import { isPlannerBackground, PLANNER_DEFAULT_BACKGROUND } from "@/lib/planner-backgrounds";

export type PlannerVisibility = "private" | "shared";

export function normalizePlannerText(value: string) {
  return value.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

export function validateBoardTitle(raw: string): { ok: true; title: string } | { ok: false; error: string } {
  const title = normalizePlannerText(raw);
  if (!title) return { ok: false, error: plannerCopy.boardTitleRequired };
  if (title.length > PLANNER_BOARD_TITLE_MAX) return { ok: false, error: plannerCopy.boardTitleTooLong };
  return { ok: true, title };
}

export function validateListTitle(raw: string): { ok: true; title: string } | { ok: false; error: string } {
  const title = normalizePlannerText(raw);
  if (!title) return { ok: false, error: plannerCopy.listTitleRequired };
  if (title.length > PLANNER_LIST_TITLE_MAX) return { ok: false, error: plannerCopy.listTitleTooLong };
  return { ok: true, title };
}

export function validateCardTitle(raw: string): { ok: true; title: string } | { ok: false; error: string } {
  const title = normalizePlannerText(raw);
  if (!title) return { ok: false, error: plannerCopy.titleRequired };
  if (title.length > PLANNER_TITLE_MAX) return { ok: false, error: plannerCopy.titleTooLong };
  return { ok: true, title };
}

export function validateHeadline(raw: string | null | undefined): { ok: true; headline: string | null } | { ok: false; error: string } {
  if (raw == null) return { ok: true, headline: null };
  const headline = normalizePlannerText(raw);
  if (!headline) return { ok: true, headline: null };
  if (headline.length > PLANNER_HEADLINE_MAX) return { ok: false, error: plannerCopy.headlineTooLong };
  return { ok: true, headline };
}

export function validateShortDescription(
  raw: string | null | undefined,
): { ok: true; shortDescription: string | null } | { ok: false; error: string } {
  if (raw == null) return { ok: true, shortDescription: null };
  const shortDescription = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (shortDescription.length > PLANNER_SHORT_DESCRIPTION_MAX) {
    return { ok: false, error: plannerCopy.shortDescriptionTooLong };
  }
  const trimmed = shortDescription.trim();
  return { ok: true, shortDescription: trimmed ? trimmed : null };
}

export function validateVisibility(raw: string): { ok: true; visibility: PlannerVisibility } | { ok: false; error: string } {
  if (raw === "private" || raw === "shared") return { ok: true, visibility: raw };
  return { ok: false, error: plannerCopy.saveFailed };
}

export function validateBackground(raw: string | null | undefined): { ok: true; background: string } | { ok: false; error: string } {
  const background = (raw ?? PLANNER_DEFAULT_BACKGROUND).trim() || PLANNER_DEFAULT_BACKGROUND;
  if (!isPlannerBackground(background)) return { ok: false, error: plannerCopy.saveFailed };
  return { ok: true, background };
}
