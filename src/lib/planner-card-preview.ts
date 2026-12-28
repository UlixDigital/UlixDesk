export const PLANNER_CARD_PREVIEW_MAX = 100;

/** Card-face preview. The stored description is never changed. */
export function clipCardDescriptionPreview(description: string | null | undefined, max = PLANNER_CARD_PREVIEW_MAX) {
  const text = description ?? "";
  if (text.length <= max) return text;
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const clipped = flat.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");
  return `${clipped.trimEnd()}…`;
}
