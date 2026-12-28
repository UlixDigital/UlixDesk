export function plannerListDisplayTitle(list: { title: string; projectName?: string | null }) {
  return list.projectName?.trim() || list.title;
}
