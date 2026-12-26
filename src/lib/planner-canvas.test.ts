import { describe, expect, it } from "vitest";
import { PLANNER_DARK_CANVAS, PLANNER_LIGHT_CANVAS, plannerCanvasBackground } from "@/lib/planner-canvas";

describe("planner canvas backgrounds", () => {
  it("uses a white canvas in light mode", () => {
    expect(plannerCanvasBackground("light")).toBe(PLANNER_LIGHT_CANVAS);
    expect(PLANNER_LIGHT_CANVAS).toBe("#ffffff");
  });

  it("uses the Ulix navy-to-royal-blue gradient in dark mode", () => {
    expect(plannerCanvasBackground("dark")).toBe(PLANNER_DARK_CANVAS);
    expect(PLANNER_DARK_CANVAS).toContain("#082047");
    expect(PLANNER_DARK_CANVAS).toContain("#1f108c");
    expect(PLANNER_DARK_CANVAS).toContain("#2053d7");
  });
});
