/** Cookie and localStorage key for the desktop sidebar collapsed state. */
export const SIDEBAR_COOKIE = "ulixdesk_sidebar_collapsed";
export const SIDEBAR_STORAGE_KEY = "ulixdesk_sidebar_collapsed";
export const SIDEBAR_MAX_AGE = 60 * 60 * 24 * 365;

/** Expanded is the default. Only an explicit collapsed value hides the desktop sidebar. */
export function resolveSidebarCollapsed(value: string | null | undefined): boolean {
  return value === "1" || value === "true";
}

export function sidebarCookieHeader(collapsed: boolean) {
  return `${SIDEBAR_COOKIE}=${collapsed ? "1" : "0"}; Path=/; Max-Age=${SIDEBAR_MAX_AGE}; SameSite=Lax`;
}

/**
 * Runs before first paint. Cookie wins so SSR and the client stay aligned;
 * localStorage is a fallback when the cookie is missing.
 */
export const SIDEBAR_BOOTSTRAP_SCRIPT = `(function(){try{var k=${JSON.stringify(SIDEBAR_COOKIE)};var m=document.cookie.match(/(?:^|; )${SIDEBAR_COOKIE}=([^;]*)/);var v=m?decodeURIComponent(m[1]):"";if(v!=="1"&&v!=="0"&&v!=="true"&&v!=="false"){try{v=localStorage.getItem(k)||"";}catch(e){v="";}}var c=v==="1"||v==="true";document.documentElement.setAttribute("data-sidebar-collapsed",c?"true":"false");}catch(e){}})();`;
