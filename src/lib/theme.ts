/** Cookie and localStorage key for the UlixDesk color theme. */
export const THEME_COOKIE = "ulixdesk_theme";
export const THEME_STORAGE_KEY = "ulixdesk_theme";
export const DEFAULT_THEME = "dark" as const;
export const THEME_MAX_AGE = 60 * 60 * 24 * 365;

export type Theme = "dark" | "light";

/** Dark is the default. Only an explicit `light` value selects the light theme. */
export function resolveTheme(value: string | null | undefined): Theme {
  return value === "light" ? "light" : "dark";
}

export function themeCookieHeader(theme: Theme) {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${THEME_MAX_AGE}; SameSite=Lax`;
}

/**
 * Runs before first paint. Cookie wins so SSR and the client stay aligned;
 * localStorage is a fallback when the cookie is missing.
 */
export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_COOKIE)};var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);var v=m?decodeURIComponent(m[1]):"";if(v!=="light"&&v!=="dark"){try{v=localStorage.getItem(k)||"";}catch(e){v="";}}if(v!=="light"&&v!=="dark")v="dark";var r=document.documentElement;r.setAttribute("data-theme",v);r.style.colorScheme=v;}catch(e){}})();`;
