export type GlobalLocale = "en" | "zh";

const STORAGE_KEY = "locale";
export const LOCALE_COOKIE = STORAGE_KEY;
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isGlobalLocale(value: string | null): value is GlobalLocale {
  return value === "en" || value === "zh";
}

export function normalizeGlobalLocale(language: string): GlobalLocale {
  return language.toLowerCase().startsWith("zh") ? "zh" : "en";
}

// Server-side equivalent of readGlobalLocale: the cookie wins, then the browser's Accept-Language.
export function resolveRequestLocale(cookieValue: string | undefined, acceptLanguage: string | null): GlobalLocale {
  const value = cookieValue ?? null;
  if (isGlobalLocale(value)) return value;
  return normalizeGlobalLocale(acceptLanguage?.split(",")[0]?.trim() ?? "");
}

function getBaseHostname(hostname: string) {
  const labels = hostname.split(".");
  return labels.length > 1 && ["main", "blog", "tool"].includes(labels[0])
    ? labels.slice(1).join(".")
    : hostname;
}

function readLocaleCookie(): GlobalLocale | null {
  const value = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${STORAGE_KEY}=`))
    ?.slice(STORAGE_KEY.length + 1) ?? null;

  return isGlobalLocale(value) ? value : null;
}

export function readGlobalLocale(): GlobalLocale {
  const cookieLocale = readLocaleCookie();
  if (cookieLocale) return cookieLocale;

  let storedLocale: string | null = null;
  try { storedLocale = localStorage.getItem(STORAGE_KEY); } catch { /* storage may be disabled */ }
  if (isGlobalLocale(storedLocale)) return storedLocale;

  return normalizeGlobalLocale(navigator.language);
}

function isValidCookieDomain(hostname: string): boolean {
  if (!hostname || hostname.includes(":") || hostname.toLowerCase() === "localhost") return false;
  if (/^\d+(?:\.\d+)*$/.test(hostname)) return false;
  const labels = hostname.split(".");
  return labels.length >= 2 && labels.every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label));
}

export function writeGlobalLocale(locale: GlobalLocale) {
  try { localStorage.setItem(STORAGE_KEY, locale); } catch { /* cookie still persists the preference */ }

  const baseHostname = getBaseHostname(window.location.hostname);
  const domain = isValidCookieDomain(baseHostname) ? `; Domain=${baseHostname}` : "";
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${STORAGE_KEY}=${locale}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${domain}${secure}`;
}

export function subscribeToGlobalLocale(onChange: (locale: GlobalLocale) => void) {
  const sync = () => onChange(readGlobalLocale());
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) sync();
  };
  const handleVisibility = () => {
    if (document.visibilityState === "visible") sync();
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener("focus", sync);
  document.addEventListener("visibilitychange", handleVisibility);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener("focus", sync);
    document.removeEventListener("visibilitychange", handleVisibility);
  };
}
