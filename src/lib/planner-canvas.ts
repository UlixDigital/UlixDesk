/** Theme-driven Planner canvas. Per-board background ids stay in the database unused by the UI. */
export const PLANNER_LIGHT_CANVAS = "#ffffff";
export const PLANNER_DARK_CANVAS =
  "linear-gradient(145deg, #04101f 0%, #082047 30%, #1f108c 68%, #2053d7 100%)";

export function plannerCanvasBackground(theme: "dark" | "light") {
  return theme === "light" ? PLANNER_LIGHT_CANVAS : PLANNER_DARK_CANVAS;
}
