/**
 * Owners on the dashboard do not get the idle project timer: the dropdown,
 * the "choose a project" hint, Start, and the to-do picker. A running timer
 * stays so they can stop it. Other roles and other pages keep the timer.
 */
export function hideIdleTimerOnOwnerDashboard(role: string | null | undefined, pathname: string) {
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return role === "owner" && path === "/dashboard";
}
