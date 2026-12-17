const PRODUCTION_RETURN_HOSTS = ["calico.moe", "jadren.me", "jadren.cn"];
const DEV_RETURN_HOSTS = [...PRODUCTION_RETURN_HOSTS, "jadren.debug", "localhost"];

export function mainSiteOrigin(host: string, protocol = "https") {
  const normalizedProtocol = protocol.toLowerCase() === "http" ? "http" : "https";
  const trimmedHost = host.trim();
  try {
    const parsed = new URL(`${normalizedProtocol}://${trimmedHost}`);
    return parsed.origin;
  } catch {
    return `${normalizedProtocol}://${trimmedHost.toLowerCase()}`;
  }
}

export function isSafeAccountReturn(value: string | undefined) {
  // Browsers strip control characters and treat backslashes as URL separators.
  // Reject these before parsing so a local-looking path cannot become a host.
  if (!value || value !== value.trim() || /[\u0000-\u001f\u007f\\]/.test(value)) return false;
  try {
    if (value.startsWith("/")) {
      const base = "https://account-return.invalid";
      return !value.startsWith("//") && new URL(value, base).origin === base;
    }
    const url = new URL(value);
    const isProduction = process.env.NODE_ENV === "production";
    if (isProduction) {
      return url.protocol === "https:" && PRODUCTION_RETURN_HOSTS.includes(url.hostname);
    }
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      DEV_RETURN_HOSTS.includes(url.hostname)
    );
  } catch {
    return false;
  }
}
