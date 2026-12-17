import dnsPromises from "dns/promises";
import type { CaaRecord, MxRecord, NaptrRecord, SoaRecord, SrvRecord } from "dns";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { isIP } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { JsonObject } from "@bufbuild/protobuf";
import type { ServiceImpl } from "@connectrpc/connect";
import type { DictionaryService, ToolsService } from "@gen/jadren/v1/tools_pb";
import { requestIp } from "@lib/auth/email-send-rate-limit";
import { sharedLimiter } from "@lib/rate-limit/sqlite-window";
import {
  lookupChineseDictionaryEntry,
  lookupDictionaryEntry,
  suggestChineseDictionaryEntries,
  suggestDictionaryEntries,
} from "@lib/dictionary/server";
import type { Locale } from "@lib/publishing/posts";
import { getSearchIndex } from "@lib/publishing/search-index";
import { consumeTtsRequest } from "@lib/tts/rate-limit";
import { apiFailure } from "../errors";
import { headersOf } from "../context";

// --- Dictionary ------------------------------------------------------------

const DIRECTIONS = ["auto", "en-zh", "zh-en"];
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

function isReverse(direction: string, text: string) {
  return direction === "zh-en" || (direction === "auto" && /\p{Script=Han}/u.test(text));
}

// Dictionary documents are plain JSON read from SQLite, so they round-trip through Struct.
function asJson<T>(value: T) {
  return JSON.parse(JSON.stringify(value)) as JsonObject;
}

export const dictionaryService: ServiceImpl<typeof DictionaryService> = {
  async lookup(request, context) {
    const word = request.word.trim();
    const direction = request.direction || "auto";
    if (!word || word.length > 120 || CONTROL_CHARACTERS.test(word)) {
      throw apiFailure("word must contain 1 to 120 printable characters", 400, "invalid_word");
    }
    if (!DIRECTIONS.includes(direction)) {
      throw apiFailure("direction must be auto, en-zh, or zh-en", 400, "invalid_direction");
    }
    let result;
    try {
      result = isReverse(direction, word) ? lookupChineseDictionaryEntry(word) : lookupDictionaryEntry(word);
    } catch (cause) {
      console.error("Dictionary lookup failed", cause);
      throw apiFailure("Dictionary service is unavailable", 503, "dictionary_unavailable");
    }
    if (!result) throw apiFailure("Dictionary entry not found", 404, "word_not_found");
    context.responseHeader.set("Cache-Control", "public, max-age=300, s-maxage=86400");
    return { result: asJson(result) };
  },

  async search(request, context) {
    const query = request.query.trim();
    const direction = request.direction || "auto";
    const limit = request.limit || 20;
    if (!query || query.length > 120 || CONTROL_CHARACTERS.test(query)) {
      throw apiFailure("q must contain 1 to 120 printable characters", 400, "invalid_query");
    }
    if (limit < 1 || limit > 50) {
      throw apiFailure("limit must be an integer from 1 to 50", 400, "invalid_limit");
    }
    if (!DIRECTIONS.includes(direction)) {
      throw apiFailure("direction must be auto, en-zh, or zh-en", 400, "invalid_direction");
    }
    try {
      const results = isReverse(direction, query)
        ? suggestChineseDictionaryEntries(query, limit)
        : suggestDictionaryEntries(query, limit);
      context.responseHeader.set("Cache-Control", "public, max-age=60, s-maxage=3600");
      return { query, count: results.length, results: results.map(asJson) };
    } catch (cause) {
      console.error("Dictionary search failed", cause);
      throw apiFailure("Dictionary service is unavailable", 503, "dictionary_unavailable");
    }
  },
};

// --- DNS lookup ------------------------------------------------------------

interface DnsRecord { name: string; type: string; ttl: number; data: string }
interface DnsSection { answer: DnsRecord[]; authority: DnsRecord[]; additional: DnsRecord[] }

// Record types Node's resolver handles natively; the rest go through DNS-over-HTTPS.
const NATIVE_TYPES = new Set(["A", "AAAA", "CNAME", "MX", "TXT", "NS", "SOA", "SRV", "NAPTR", "CAA"]);
const ALLOWED_TYPES = [
  "A", "AAAA", "CNAME", "MX", "TXT", "NS", "SOA", "SRV",
  "PTR", "NAPTR", "CAA", "DS", "DNSKEY", "TLSA", "SSHFP",
  "HTTPS", "SVCB",
];

const record = (name: string, type: string, data: string, ttl = 0): DnsRecord => ({ name, type, ttl, data });

const formatSoa = (soa: SoaRecord) =>
  `${soa.nsname} ${soa.hostmaster} ${soa.serial} ${soa.refresh} ${soa.retry} ${soa.expire} ${soa.minttl}`;

const formatSrv = (records: SrvRecord[]) =>
  records.map((r) => record(r.name, "SRV", `${r.priority} ${r.weight} ${r.port} ${r.name}`));

const formatMx = (records: MxRecord[]) =>
  records.map((r) => record(r.exchange, "MX", `${r.priority} ${r.exchange}`));

const formatNaptr = (records: NaptrRecord[]) =>
  records.map((r) =>
    record(r.replacement, "NAPTR", `${r.order} ${r.preference} "${r.flags}" "${r.service}" "${r.regexp}" ${r.replacement}`)
  );

function formatCaa(records: CaaRecord[]) {
  return records.map((r) => {
    const parts: string[] = [];
    if (r.issue) parts.push(`issue "${r.issue}"`);
    if (r.issuewild) parts.push(`issuewild "${r.issuewild}"`);
    if (r.iodef) parts.push(`iodef "${r.iodef}"`);
    if (r.contactemail) parts.push(`contactemail "${r.contactemail}"`);
    if (r.contactphone) parts.push(`contactphone "${r.contactphone}"`);
    return record("", "CAA", `${r.critical} ${parts.join(" ")}`);
  });
}

/**
 * Convert an IPv4 or IPv6 address to its .arpa reverse-lookup domain.
 * IPv4: 203.0.113.1 → 1.113.0.203.in-addr.arpa
 * IPv6: 2001:db8::1  → 1.0.0.0.…8.b.d.0.1.0.0.2.ip6.arpa
 */
function ipToArpa(input: string): string {
  const version = isIP(input);
  if (version === 6) {
    let ip = input;
    // Canonical hex form, e.g. "::ffff:1.2.3.4" -> "::ffff:102:304".
    try {
      ip = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
    } catch {
      return input;
    }
    const expanded = (() => {
      const parts = ip.split("::");
      if (parts.length > 2) return ip;
      if (parts.length === 2) {
        const left = parts[0] ? parts[0].split(":") : [];
        const right = parts[1] ? parts[1].split(":") : [];
        const middle = Array.from({ length: 8 - (left.length + right.length) }, () => "0000");
        return [...left, ...middle, ...right].map((g) => g.padStart(4, "0")).join(":");
      }
      return ip.split(":").map((g) => g.padStart(4, "0")).join(":");
    })();
    const nibbles = expanded.replace(/:/g, "").split("").reverse().join(".");
    return `${nibbles}.ip6.arpa`;
  }
  if (version === 4) {
    return `${input.split(".").reverse().join(".")}.in-addr.arpa`;
  }
  return input;
}

async function resolveWithNative(hostname: string, rrtype: string): Promise<DnsRecord[]> {
  switch (rrtype) {
    case "A":
      return (await dnsPromises.resolve4(hostname, { ttl: true })).map((r) => record(hostname, "A", r.address, r.ttl));
    case "AAAA":
      return (await dnsPromises.resolve6(hostname, { ttl: true })).map((r) => record(hostname, "AAAA", r.address, r.ttl));
    case "CNAME":
      return (await dnsPromises.resolveCname(hostname)).map((r) => record(hostname, "CNAME", r));
    case "MX":
      return formatMx(await dnsPromises.resolveMx(hostname));
    case "TXT":
      return (await dnsPromises.resolveTxt(hostname)).map((chunks) => record(hostname, "TXT", chunks.join("")));
    case "NS":
      return (await dnsPromises.resolveNs(hostname)).map((r) => record(hostname, "NS", r));
    case "SOA":
      return [record(hostname, "SOA", formatSoa(await dnsPromises.resolveSoa(hostname)))];
    case "SRV":
      return formatSrv(await dnsPromises.resolveSrv(hostname));
    case "NAPTR":
      return formatNaptr(await dnsPromises.resolveNaptr(hostname));
    case "CAA":
      return formatCaa(await dnsPromises.resolveCaa(hostname));
    default:
      return [];
  }
}

// Per client IP. One lookup in the DNS tool sends a request per record type
// (7–10), so this allows about a dozen full lookups a minute.
const dnsLookupLimiter = () =>
  sharedLimiter("dns_lookup_requests", [
    { windowMs: 60_000, limit: 120 },
    { windowMs: 60 * 60_000, limit: 1200 },
  ]);

// Any resolver speaking the Google/Cloudflare DNS-over-HTTPS JSON format works here.
// CN: Cloudflare DoH is unreachable from mainland China; AliDNS serves the same JSON format.
const DOH_JSON_ENDPOINT = "https://dns.alidns.com/resolve";

async function resolveWithDoH(hostname: string, rrtype: string): Promise<DnsSection> {
  const res = await fetch(
    `${DOH_JSON_ENDPOINT}?name=${encodeURIComponent(hostname)}&type=${rrtype}`,
    { headers: { Accept: "application/dns-json" }, signal: AbortSignal.timeout(8_000) }
  );
  if (!res.ok) throw new Error(`DNS-over-HTTPS failed: ${res.status}`);
  const data = await res.json();

  const normalize = (records: Array<{ name: string; type: number; TTL: number; data: string }> | undefined) =>
    (records || []).map((r) =>
      record(r.name, rrtype, rrtype === "PTR" && r.data.endsWith(".") ? r.data.slice(0, -1) : r.data, r.TTL)
    );
  return { answer: normalize(data.Answer), authority: normalize(data.Authority), additional: normalize(data.Additional) };
}

// --- DNS leak test ---------------------------------------------------------

// CaliDNS nodes that serve the shared query log: the master shns (shal1) and
// the slaves usns (usgp1, local to the global site) and dens (deor2). Aliyun resets HTTPS to shal1 from
// abroad when the SNI is the unregistered koi.ci (only handshakes that fit in
// one packet, which includes Bun's), so the global site must be able to fall
// back to a slave. DNS_LEAK_API_BASES (comma-separated) overrides the order.
const LEAK_API_BASES = (process.env.DNS_LEAK_API_BASES ?? "https://shns.koi.ci,https://usns.koi.ci,https://dens.koi.ci")
  .split(",")
  .map((base) => base.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const LEAK_API_TIMEOUT_MS = 8_000;
/** Index of the endpoint that answered last; later requests start there. */
let preferredLeakApi = 0;
const TRACK_DOMAIN_RE = /^[a-z0-9]+[a-z0-9-]*[a-z0-9]\.track\.rayne\.cn$/i;

interface LeakQueryItem {
  id?: number;
  query_type: string;
  client_ip: string;
  country_code: string;
  city: string;
  edns_subnet?: string;
  edns_country_code?: string;
  nsid?: string;
  created_at: string;
}

async function fetchLeakQueriesFrom(base: string, domain: string, token: string): Promise<LeakQueryItem[]> {
  const res = await fetch(`${base}/api/queries?domain=${encodeURIComponent(domain)}`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(LEAK_API_TIMEOUT_MS),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(`API error ${res.status}: ${err.error || res.statusText}`);
  }
  const data: { items?: LeakQueryItem[] } = await res.json();
  return data.items || [];
}

/** Asks each CaliDNS node in turn, starting with the one that answered last. */
async function fetchLeakQueries(domain: string, token: string): Promise<LeakQueryItem[]> {
  const failures: string[] = [];
  for (let attempt = 0; attempt < LEAK_API_BASES.length; attempt++) {
    const index = (preferredLeakApi + attempt) % LEAK_API_BASES.length;
    const base = LEAK_API_BASES[index];
    try {
      const items = await fetchLeakQueriesFrom(base, domain, token);
      if (index !== preferredLeakApi) {
        console.warn(`DNS leak API: switched to ${base} after: ${failures.join("; ")}`);
        preferredLeakApi = index;
      }
      return items;
    } catch (error) {
      const cause = error instanceof Error ? (error as Error & { code?: string }).code ?? error.message : String(error);
      failures.push(`${base}: ${cause}`);
    }
  }
  throw new Error(failures.join("; "));
}

// --- IP geolocation --------------------------------------------------------

const IP_API_FIELDS = "66846719";
const HOSTNAME_RE =
  /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

const ipGeoLimiter = () =>
  sharedLimiter("ip_geo_requests", [
    { windowMs: 60_000, limit: 60 },
    { windowMs: 60 * 60_000, limit: 600 },
  ]);

const dnsLeakLimiter = () =>
  sharedLimiter("dns_leak_requests", [
    { windowMs: 60_000, limit: 30 },
    { windowMs: 60 * 60_000, limit: 300 },
  ]);

// --- Pronunciation ---------------------------------------------------------

const execFileAsync = promisify(execFile);
const MAX_AUDIO_BYTES = 2_000_000;

function isWav(audio: Buffer) {
  return audio.length > 44 && audio.length <= MAX_AUDIO_BYTES &&
    audio.toString("ascii", 0, 4) === "RIFF" && audio.toString("ascii", 8, 12) === "WAVE";
}

async function generateWav(word: string): Promise<Buffer> {
  const directory = await mkdtemp(join(tmpdir(), "dictionary-tts-"));
  try {
    const output = join(directory, "speech.wav");
    try {
      await execFileAsync("pico2wave", ["-l", "en-US", "-w", output, word], { timeout: 8_000 });
      const wav = await readFile(output);
      if (isWav(wav)) return wav;
    } catch {
      // eSpeak is the local fallback when Pico is unavailable.
    }
    for (const command of ["espeak-ng", "espeak"]) {
      try {
        const { stdout } = await execFileAsync(command, ["-v", "en-us", "-s", "155", "--stdout", word], {
          encoding: "buffer", maxBuffer: MAX_AUDIO_BYTES, timeout: 8_000,
        });
        const wav = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
        if (isWav(wav)) return wav;
      } catch { /* Try the next installed engine. */ }
    }
    throw new Error("No local TTS engine is available");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

// --- Service ---------------------------------------------------------------

export const toolsService: ServiceImpl<typeof ToolsService> = {
  async getClientIp(_request, context) {
    // nginx sets X-Real-IP to the peer address; X-Forwarded-For only appends to
    // what the client sent, so its first entry can be forged.
    const forwarded = context.requestHeader.get("x-forwarded-for");
    const realIp = context.requestHeader.get("x-real-ip");
    const lastForwarded = forwarded?.split(",").map((part) => part.trim()).filter(Boolean).at(-1);
    return {
      ip: realIp?.trim() || lastForwarded || "unknown",
      xForwardedFor: forwarded || undefined,
      xRealIp: realIp || undefined,
    };
  },

  async lookupIpGeo(request, context) {
    const ip = request.ip.trim();
    if (!ip) throw apiFailure('Missing "ip" query parameter', 400, "missing_ip");
    if (!isIP(ip) && !HOSTNAME_RE.test(ip)) {
      throw apiFailure("Invalid IP address or hostname", 400, "invalid_ip");
    }
    if (!ipGeoLimiter().consume(requestIp(headersOf(context)))) {
      throw apiFailure(
        "Too many IP geolocation lookups. Try again in a minute.",
        429,
        "rate_limited",
        undefined,
        { "Retry-After": "60" },
      );
    }

    // Try the pro API over HTTPS when configured, then fall back to the free tier.
    const proKey = process.env.IP_API_PRO_KEY?.trim();
    const encodedIp = encodeURIComponent(ip);
    const urls = [
      ...(proKey
        ? [`https://pro.ip-api.com/json/${encodedIp}?fields=${IP_API_FIELDS}&key=${encodeURIComponent(proKey)}`]
        : []),
      `http://ip-api.com/json/${encodedIp}?fields=${IP_API_FIELDS}`,
    ];
    let lastError: string | null = null;
    for (const url of urls) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!res.ok) {
          lastError = `Upstream HTTP ${res.status}`;
          continue;
        }
        const data = await res.json();
        if (data.status === "fail") {
          lastError = data.message || data.country || "Lookup failed";
          continue;
        }
        return { data: asJson(data) };
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Unknown error";
      }
    }
    throw apiFailure(lastError || "All upstream requests failed", 502, "upstream_failed");
  },

  async resolveDns(request, context) {
    const domain = request.domain.trim();
    const rrtype = request.type.toUpperCase() || "A";
    if (!domain) throw apiFailure("Missing domain parameter", 400, "missing_domain");
    if (!ALLOWED_TYPES.includes(rrtype)) {
      throw apiFailure(`Unsupported record type: ${rrtype}`, 400, "unsupported_type");
    }
    // A host name (or an IP / .arpa name for PTR); anything else is not worth a lookup.
    if (rrtype === "PTR") {
      const lower = domain.toLowerCase();
      const isArpa = /^[a-z0-9.-]+\.(in-addr|ip6)\.arpa\.?$/.test(lower);
      if (!isIP(domain) && !isArpa) {
        throw apiFailure("PTR lookup requires a valid IP address or .arpa name", 400, "invalid_domain");
      }
    } else if (domain.length > 253 || !/^[A-Za-z0-9_.-]+$/.test(domain)) {
      throw apiFailure("Invalid domain", 400, "invalid_domain");
    }
    if (!dnsLookupLimiter().consume(requestIp(headersOf(context)))) {
      throw apiFailure(
        "Too many DNS lookups. Try again in a minute.",
        429,
        "rate_limited",
        undefined,
        { "Retry-After": "60" },
      );
    }

    try {
      if (NATIVE_TYPES.has(rrtype)) {
        return { domain, type: rrtype, answer: await resolveWithNative(domain, rrtype), authority: [], additional: [] };
      }
      // PTR needs the IP converted to .arpa format for the DoH lookup.
      const section = await resolveWithDoH(rrtype === "PTR" ? ipToArpa(domain) : domain, rrtype);
      return { domain, type: rrtype, ...section };
    } catch (err) {
      const message = err instanceof Error ? err.message : "DNS lookup failed";
      // ENODATA / ENOTFOUND: the name exists but has no records of this type.
      const errno = (err as NodeJS.ErrnoException).code;
      if (errno === "ENODATA" || errno === "ENOTFOUND") {
        return { domain, type: rrtype, answer: [], authority: [], additional: [], comment: message };
      }
      throw apiFailure(message, 500, "dns_lookup_failed");
    }
  },

  async checkDnsLeak(request, context) {
    const token = process.env.DNS_MANAGER_TOKEN;
    if (!token) throw apiFailure("Server not configured: missing DNS_MANAGER_TOKEN", 500, "not_configured");

    const { domains } = request;
    if (domains.length > 20) throw apiFailure("Maximum 20 domains per request", 400, "too_many_domains");
    // Strict domain validation: only *.track.rayne.cn.
    for (const domain of domains) {
      if (!TRACK_DOMAIN_RE.test(domain)) {
        throw apiFailure(
          `Invalid domain "${domain}". Only *.track.rayne.cn subdomains (alphanumeric + hyphens) are allowed.`,
          403,
          "invalid_domain"
        );
      }
    }
    if (!dnsLeakLimiter().consume(requestIp(headersOf(context)))) {
      throw apiFailure(
        "Too many DNS leak checks. Try again in a minute.",
        429,
        "rate_limited",
        undefined,
        { "Retry-After": "60" },
      );
    }

    const results = await Promise.all(
      domains.map(async (domain) => {
        try {
          const items = await fetchLeakQueries(domain, token);
          return {
            domain,
            found: items.length > 0,
            queries: items.map((q) => ({
              id: q.id === undefined ? undefined : BigInt(q.id),
              queryType: q.query_type,
              clientIp: q.client_ip,
              countryCode: q.country_code || "unknown",
              city: q.city || "",
              ednsSubnet: q.edns_subnet || undefined,
              ednsCountryCode: q.edns_country_code || undefined,
              nsid: q.nsid || undefined,
              createdAt: q.created_at,
            })),
          };
        } catch (error) {
          console.error(`DNS leak API unavailable for ${domain}:`, error instanceof Error ? error.message : error);
          return null;
        }
      })
    );
    if (results.some((result) => result === null)) {
      throw apiFailure("The DNS query log is unreachable", 502, "dns_leak_unavailable");
    }
    return { results: results.filter((result) => result !== null) };
  },

  async synthesizePronunciation(request, context) {
    const word = request.word.trim().replace(/\s+/g, " ");
    if (!/^[A-Za-z][A-Za-z '-]{0,63}$/.test(word)) throw apiFailure("invalid_word", 400, "invalid_word");
    if (!consumeTtsRequest(requestIp(headersOf(context)))) {
      throw apiFailure("rate_limited", 429, "rate_limited");
    }
    try {
      const wav = await generateWav(word);
      context.responseHeader.set("Cache-Control", "private, no-store");
      return { audio: new Uint8Array(wav), contentType: "audio/wav" };
    } catch (error) {
      console.error("Unable to generate pronunciation", error);
      throw apiFailure("tts_unavailable", 503, "tts_unavailable");
    }
  },

  async searchPosts(request) {
    const query = request.query.trim();
    const rawLocale = request.locale.trim() || "en";
    if (rawLocale !== "en" && rawLocale !== "zh") {
      throw apiFailure("Invalid locale", 400, "invalid_locale");
    }
    const locale: Locale = rawLocale;
    const index = await getSearchIndex(locale);
    const tags = Object.keys(index.postsByTag);
    if (!query) return { results: [], tags };
    const keyword = query.toLowerCase();
    const results = index.postsByDate.filter(
      (post) =>
        post.title.toLowerCase().includes(keyword) ||
        post.tags.some((tag) => tag.toLowerCase().includes(keyword))
    );
    return { results: results.map(asJson), tags };
  },
};
