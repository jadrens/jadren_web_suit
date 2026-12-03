"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Box,
  Typography,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  alpha,
  useTheme,
} from "@mui/material";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import RefreshIcon from "@mui/icons-material/Refresh";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import VerifiedIcon from "@mui/icons-material/Verified";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import HelpOutlineIcon from "@mui/icons-material/HelpOutlined";
import Footer from "@components/ui/layout/Footer";
import { toast } from "@components/ui/feedback/toast";
import { toolsApi } from "@lib/client-api";
import { useI18n } from "@lib/i18n/app";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";

// ---------------------------------------------------------------------------
// Types & constants
// ---------------------------------------------------------------------------

interface IpGeolocation {
  country?: string;
  countryCode?: string;
  regionName?: string;
  city?: string;
  isp?: string;
  org?: string;
  as?: string;
}

type ProbeStatus = "pending" | "running" | "ok" | "noResponse" | "error";

interface ProbeResult {
  server: string;
  status: ProbeStatus;
  ips: string[];
  latencyMs: number | null;
  error?: string;
}

const DEFAULT_SERVERS = [
  "stun.l.google.com:19302",
  "stun1.l.google.com:19302",
  "stun.cloudflare.com:3478",
  "global.stun.twilio.com:3478",
  "stun.nextcloud.com:443",
  "stun.syncthing.net:3478",
  "stun.miwifi.com:3478",
  "stun.chat.bilibili.com:3478",
];

const CUSTOM_STORAGE_KEY = "tools.stunDetect.customServers";
const PROBE_TIMEOUT_MS = 6000;
const MONO = "'JetBrains Mono', 'Fira Code', monospace";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Accepts `host`, `host:port`, `[v6]:port` or a `stun:` URL; returns `host:port` or null. */
function normalizeServer(input: string): string | null {
  let value = input.trim().replace(/^stuns?:/i, "").replace(/^\/\//, "");
  if (!value || /[\s/?#@]/.test(value)) return null;
  const v6 = value.match(/^\[([0-9a-f:.]+)\](?::(\d{1,5}))?$/i);
  if (v6) return `[${v6[1]}]:${v6[2] ?? "3478"}`;
  const parts = value.split(":");
  if (parts.length > 2) return null;
  const [host, port = "3478"] = parts;
  if (!/^[A-Za-z0-9.-]+$/.test(host) || !/^\d{1,5}$/.test(port) || Number(port) > 65535) return null;
  value = `${host.toLowerCase()}:${port}`;
  return value;
}

/** Address and type of an ICE candidate, reading the SDP line when the browser lacks the fields. */
function parseCandidate(candidate: RTCIceCandidate): { type: string; address: string } | null {
  if (candidate.type && candidate.address) return { type: candidate.type, address: candidate.address };
  const parts = candidate.candidate.split(" ");
  const typIndex = parts.indexOf("typ");
  if (typIndex < 0 || parts.length < 6) return null;
  return { type: parts[typIndex + 1], address: parts[4] };
}

/** Gathers server-reflexive candidates from one STUN server. */
function probeStun(server: string, signal: AbortSignal): Promise<Omit<ProbeResult, "server">> {
  return new Promise((resolve) => {
    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection({ iceServers: [{ urls: `stun:${server}` }], iceCandidatePoolSize: 0 });
    } catch (err) {
      resolve({ status: "error", ips: [], latencyMs: null, error: err instanceof Error ? err.message : String(err) });
      return;
    }
    const started = performance.now();
    const ips = new Set<string>();
    let latencyMs: number | null = null;
    let settled = false;

    const finish = (error?: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      pc.onicecandidate = null;
      pc.onicegatheringstatechange = null;
      pc.close();
      if (error) resolve({ status: "error", ips: [], latencyMs: null, error });
      else resolve({ status: ips.size ? "ok" : "noResponse", ips: [...ips], latencyMs });
    };
    const onAbort = () => finish("aborted");
    const timer = window.setTimeout(() => finish(), PROBE_TIMEOUT_MS);
    signal.addEventListener("abort", onAbort);

    pc.onicecandidate = (event) => {
      if (!event.candidate) {
        finish();
        return;
      }
      const parsed = parseCandidate(event.candidate);
      if (parsed?.type === "srflx" && parsed.address) {
        if (latencyMs === null) latencyMs = Math.round(performance.now() - started);
        ips.add(parsed.address);
      }
    };
    pc.onicegatheringstatechange = () => {
      if (pc.iceGatheringState === "complete") finish();
    };

    pc.createDataChannel("stun-detect");
    pc.createOffer()
      .then((offer) => pc.setLocalDescription(offer))
      .catch((err) => finish(err instanceof Error ? err.message : String(err)));
  });
}

/** Loopback, private, link-local and CGNAT addresses can't be compared with STUN results. */
function isPublicIp(ip: string): boolean {
  const v4 = ip.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return !(a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b < 128) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168));
  }
  const v6 = ip.toLowerCase();
  return v6.includes(":") && v6 !== "::1" && !/^(fe[89ab]|f[cd])/.test(v6) && !v6.startsWith("::ffff:127.");
}

function flagEmoji(code?: string): string {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

function formatLocation(geo?: IpGeolocation | null): string {
  if (!geo) return "";
  return [geo.country, geo.regionName, geo.city].filter(Boolean).join(", ");
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function StunDetectClient() {
  const { t } = useI18n();
  const s = t.tools.stunDetect;
  const theme = useTheme();
  useDocumentTitle(s.title);

  const [customServers, setCustomServers] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState(false);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<ProbeResult[] | null>(null);
  const [httpIp, setHttpIp] = useState<string | null>(null);
  const [geo, setGeo] = useState<Record<string, IpGeolocation | null | "loading">>({});

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(CUSTOM_STORAGE_KEY) ?? "[]");
        if (Array.isArray(saved)) {
          setCustomServers(saved.map((v) => normalizeServer(String(v))).filter((v): v is string => !!v));
        }
      } catch {
        /* ignore corrupt storage */
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, []);

  const saveCustom = (next: string[]) => {
    setCustomServers(next);
    try {
      localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };

  const servers = [...DEFAULT_SERVERS, ...customServers.filter((c) => !DEFAULT_SERVERS.includes(c))];

  const addServer = () => {
    const normalized = normalizeServer(draft);
    if (!normalized) {
      setDraftError(true);
      return;
    }
    if (servers.includes(normalized)) {
      toast.info(s.duplicate);
    } else {
      saveCustom([...customServers, normalized]);
      toast.success(s.added(normalized));
    }
    setDraft("");
    setDraftError(false);
    setAdding(false);
  };

  const lookupGeo = useCallback((ip: string, signal: AbortSignal) => {
    setGeo((prev) => (ip in prev ? prev : { ...prev, [ip]: "loading" }));
    toolsApi
      .ipGeo(ip, { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) })
      .then((data) => !signal.aborted && setGeo((prev) => ({ ...prev, [ip]: data as IpGeolocation })))
      .catch(() => !signal.aborted && setGeo((prev) => ({ ...prev, [ip]: null })));
  }, []);

  const runTest = async () => {
    if (typeof RTCPeerConnection === "undefined") {
      toast.error(s.unsupported);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    const list = [...servers];

    setRunning(true);
    setHttpIp(null);
    setGeo({});
    setResults(list.map((server) => ({ server, status: "running", ips: [], latencyMs: null })));

    const requested = new Set<string>();
    const requestGeo = (ip: string) => {
      if (requested.has(ip)) return;
      requested.add(ip);
      lookupGeo(ip, signal);
    };

    toolsApi
      .clientIp()
      .then(({ ip }) => {
        if (signal.aborted || !ip || !isPublicIp(ip)) return;
        setHttpIp(ip);
        requestGeo(ip);
      })
      .catch(() => {});

    await Promise.all(
      list.map(async (server, index) => {
        const outcome = await probeStun(server, signal);
        if (signal.aborted) return;
        setResults((prev) => prev && prev.map((row, i) => (i === index ? { server, ...outcome } : row)));
        outcome.ips.forEach(requestGeo);
      }),
    );
    if (!signal.aborted) setRunning(false);
  };

  // -------------------------------------------------------------------------
  // Derived summary
  // -------------------------------------------------------------------------

  const done = !!results && !running;
  const uniqueIps = [...new Set((results ?? []).flatMap((r) => r.ips))];
  const reachable = (results ?? []).filter((r) => r.status === "ok").length;
  const mismatched = httpIp ? uniqueIps.filter((ip) => ip !== httpIp) : [];

  let verdict: { tone: "success" | "warning" | "info"; title: string; detail: string } | null = null;
  if (done) {
    if (!uniqueIps.length) {
      verdict = { tone: "info", title: s.verdictNone, detail: s.verdictNoneDesc };
    } else if (mismatched.length) {
      verdict = { tone: "warning", title: s.verdictMismatch, detail: s.verdictMismatchDesc(mismatched.length) };
    } else if (uniqueIps.length > 1) {
      verdict = { tone: "warning", title: s.verdictMultiple, detail: s.verdictMultipleDesc(uniqueIps.length) };
    } else if (!httpIp) {
      verdict = { tone: "info", title: s.verdictSingle, detail: s.verdictSingleDesc };
    } else {
      verdict = { tone: "success", title: s.verdictConsistent, detail: s.verdictConsistentDesc };
    }
  }

  const statusChip = (row: ProbeResult) => {
    switch (row.status) {
      case "running":
        return <CircularProgress size={16} />;
      case "ok":
        return <Chip size="small" color="success" variant="outlined" label={s.statusOk} />;
      case "noResponse":
        return <Chip size="small" color="warning" variant="outlined" label={s.statusNoResponse} />;
      case "error":
        return (
          <Tooltip title={row.error ?? ""}>
            <Chip size="small" color="error" variant="outlined" label={s.statusError} />
          </Tooltip>
        );
      default:
        return null;
    }
  };

  const geoCell = (ip: string) => {
    const info = geo[ip];
    if (info === "loading" || info === undefined) return <CircularProgress size={12} />;
    if (!info) return <Typography variant="body2" color="text.secondary">—</Typography>;
    return (
      <Box>
        <Typography variant="body2">
          {flagEmoji(info.countryCode)} {formatLocation(info) || "—"}
        </Typography>
        {(info.isp || info.as) && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
            {[info.isp || info.org, info.as].filter(Boolean).join(" · ")}
          </Typography>
        )}
      </Box>
    );
  };

  const toneColor = verdict ? theme.palette[verdict.tone].main : theme.palette.divider;
  const VerdictIcon = verdict?.tone === "success" ? VerifiedIcon : verdict?.tone === "warning" ? WarningAmberIcon : HelpOutlineIcon;

  return (
    <div className="page-below-navbar flex flex-col">
      <Box component="main" sx={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", px: 3, py: 8 }}>
        <Box sx={{ width: "100%", maxWidth: 960 }}>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>
            {s.title}
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
            {s.description}
          </Typography>

          {/* Controls */}
          <Card elevation={0} sx={{ border: 1, borderColor: "divider", borderRadius: 3, mb: 3 }}>
            <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap", mb: 2 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                  {s.servers(servers.length)}
                </Typography>
                <Box sx={{ display: "flex", gap: 1 }}>
                  {!adding && (
                    <Button size="small" startIcon={<AddRoundedIcon />} onClick={() => setAdding(true)} disabled={running}>
                      {s.addServer}
                    </Button>
                  )}
                  <Button
                    variant="contained"
                    startIcon={running ? <CircularProgress size={16} color="inherit" /> : results ? <RefreshIcon /> : <PlayArrowIcon />}
                    onClick={runTest}
                    disabled={running}
                  >
                    {running ? s.running : results ? s.runAgain : s.start}
                  </Button>
                </Box>
              </Box>

              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                {servers.map((server) => {
                  const custom = !DEFAULT_SERVERS.includes(server);
                  return (
                    <Chip
                      key={server}
                      label={server}
                      size="small"
                      variant={custom ? "filled" : "outlined"}
                      sx={{ fontFamily: MONO }}
                      onDelete={custom && !running ? () => saveCustom(customServers.filter((c) => c !== server)) : undefined}
                      deleteIcon={custom ? <DeleteOutlineRoundedIcon /> : undefined}
                    />
                  );
                })}
              </Box>

              {adding && (
                <Box
                  component="form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addServer();
                  }}
                  sx={{ display: "flex", gap: 1, mt: 2, alignItems: "flex-start" }}
                >
                  <TextField
                    autoFocus
                    fullWidth
                    size="small"
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      setDraftError(false);
                    }}
                    error={draftError}
                    helperText={draftError ? s.invalidServer : s.serverHint}
                    placeholder="stun.example.com:3478"
                    slotProps={{ htmlInput: { style: { fontFamily: MONO } } }}
                  />
                  <Button type="submit" variant="outlined" sx={{ flexShrink: 0 }}>
                    {s.add}
                  </Button>
                  <Button
                    sx={{ flexShrink: 0 }}
                    onClick={() => {
                      setAdding(false);
                      setDraft("");
                      setDraftError(false);
                    }}
                  >
                    {s.cancel}
                  </Button>
                </Box>
              )}

              {!results && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                  {s.idleHint}
                </Typography>
              )}
            </CardContent>
          </Card>

          {/* Verdict */}
          {verdict && (
            <Card
              elevation={0}
              sx={{ border: 1, borderColor: alpha(toneColor, 0.5), bgcolor: alpha(toneColor, 0.06), borderRadius: 3, mb: 3 }}
            >
              <CardContent sx={{ display: "flex", gap: 2, alignItems: "flex-start", p: { xs: 2.5, sm: 3 } }}>
                <VerdictIcon sx={{ color: toneColor, fontSize: 32, mt: 0.25 }} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    {verdict.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    {verdict.detail}
                  </Typography>
                  <Typography variant="body2" sx={{ mt: 1.5 }}>
                    {s.summary(reachable, results!.length, uniqueIps.length)}
                  </Typography>
                </Box>
              </CardContent>
            </Card>
          )}

          {/* Public IPs overview */}
          {results && (httpIp || uniqueIps.length > 0) && (
            <Card elevation={0} sx={{ border: 1, borderColor: "divider", borderRadius: 3, mb: 3 }}>
              <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1.5 }}>
                  {s.publicIps}
                </Typography>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                  {[...new Set([...(httpIp ? [httpIp] : []), ...uniqueIps])].map((ip) => (
                    <Box
                      key={ip}
                      sx={{
                        display: "grid",
                        gridTemplateColumns: { xs: "1fr", sm: "minmax(180px, auto) 1fr" },
                        gap: { xs: 0.5, sm: 2 },
                        alignItems: "center",
                      }}
                    >
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                        <Typography sx={{ fontFamily: MONO, fontWeight: 600, wordBreak: "break-all" }}>{ip}</Typography>
                        {ip === httpIp && <Chip size="small" label={s.viaHttp} />}
                        {uniqueIps.includes(ip) && <Chip size="small" color="primary" variant="outlined" label={s.viaWebrtc} />}
                      </Box>
                      {geoCell(ip)}
                    </Box>
                  ))}
                </Box>
              </CardContent>
            </Card>
          )}

          {/* Per-server results */}
          {results && (
            <Card elevation={0} sx={{ border: 1, borderColor: "divider", borderRadius: 3, overflow: "hidden" }}>
              <Box sx={{ overflowX: "auto" }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{s.colServer}</TableCell>
                      <TableCell>{s.colStatus}</TableCell>
                      <TableCell>{s.colLatency}</TableCell>
                      <TableCell>{s.colIp}</TableCell>
                      <TableCell>{s.colLocation}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {results.map((row) => (
                      <TableRow key={row.server}>
                        <TableCell sx={{ fontFamily: MONO, whiteSpace: "nowrap" }}>{row.server}</TableCell>
                        <TableCell>{statusChip(row)}</TableCell>
                        <TableCell sx={{ fontFamily: MONO, whiteSpace: "nowrap" }}>
                          {row.latencyMs !== null ? `${row.latencyMs} ms` : "—"}
                        </TableCell>
                        <TableCell sx={{ fontFamily: MONO }}>
                          {row.ips.length ? row.ips.map((ip) => <Box key={ip}>{ip}</Box>) : "—"}
                        </TableCell>
                        <TableCell>
                          {row.ips.length
                            ? row.ips.map((ip) => (
                                <Box key={ip} sx={{ py: 0.25 }}>
                                  {geoCell(ip)}
                                </Box>
                              ))
                            : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            </Card>
          )}

          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 3 }}>
            {s.privacyNote}
          </Typography>
        </Box>
      </Box>
      <Footer />
    </div>
  );
}
