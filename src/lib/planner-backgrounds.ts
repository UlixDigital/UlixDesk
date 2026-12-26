export const PLANNER_DEFAULT_BACKGROUND = "indigo-magenta";

export type PlannerBackground = {
  id: string;
  label: string;
  css: string;
};

/** Featured first: the dark indigo-to-magenta diagonal used as the default board. */
export const plannerBackgrounds: readonly PlannerBackground[] = [
  {
    id: "indigo-magenta",
    label: "Indigo magenta",
    css: "linear-gradient(135deg, #1a0b3d 0%, #3b1578 38%, #7a1f8a 72%, #c026d3 100%)",
  },
  {
    id: "deep-ocean",
    label: "Deep ocean",
    css: "linear-gradient(135deg, #071525 0%, #0b3a5b 48%, #147a8a 100%)",
  },
  {
    id: "forest-night",
    label: "Forest night",
    css: "linear-gradient(135deg, #07140f 0%, #0f3d2e 50%, #1f7a4d 100%)",
  },
  {
    id: "ember",
    label: "Ember",
    css: "linear-gradient(135deg, #2a0d12 0%, #7a1f2b 52%, #d97706 100%)",
  },
  {
    id: "slate",
    label: "Slate",
    css: "linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #334155 100%)",
  },
  {
    id: "midnight",
    label: "Midnight",
    css: "#0b1220",
  },
  {
    id: "ink",
    label: "Ink",
    css: "#111827",
  },
  {
    id: "ulix-blue",
    label: "Ulix blue",
    css: "linear-gradient(135deg, #082047 0%, #1f108c 55%, #2177ff 100%)",
  },
];

const byId = new Map(plannerBackgrounds.map((item) => [item.id, item]));

export function plannerBackground(id: string | null | undefined): PlannerBackground {
  return byId.get(id ?? "") ?? plannerBackgrounds[0]!;
}

export function isPlannerBackground(id: string) {
  return byId.has(id);
}
