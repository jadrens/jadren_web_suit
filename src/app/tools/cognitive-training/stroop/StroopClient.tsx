"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  alpha,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  IconButton,
  LinearProgress,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import BoltRoundedIcon from "@mui/icons-material/BoltRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import ReplayRoundedIcon from "@mui/icons-material/ReplayRounded";
import TimerRoundedIcon from "@mui/icons-material/TimerRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import Footer from "@components/ui/layout/Footer";
import { useI18n } from "@lib/i18n/app";
import { cognitiveTrainingTranslations } from "@lib/i18n/cognitive-training";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";
import {
  DEFAULT_STROOP_SETTINGS,
  EMPTY_STROOP_STATS,
  generateStroopTrial,
  normalizeStroopSettings,
  normalizeStroopStats,
  STROOP_COLOR_HEX,
  STROOP_COLORS,
  STROOP_TRIAL_COUNTS,
  summarizeStroopSession,
  type StroopColorId,
  type StroopConflictLevel,
  type StroopResponseRecord,
  type StroopSessionLength,
  type StroopSettings,
  type StroopStats,
  type StroopSummary,
  type StroopTaskMode,
  type StroopTrial,
} from "@lib/cognitive-training/stroop";

type Phase = "idle" | "running" | "result";

const SETTINGS_KEY = "cognitive-stroop-settings-v1";
const STATS_KEY = "cognitive-stroop-stats-v1";

const keyToColor: Record<string, StroopColorId> = {
  "1": "red",
  "2": "blue",
  "3": "green",
  "4": "amber",
  a: "red",
  s: "blue",
  d: "green",
  f: "amber",
};

export default function StroopClient() {
  const { locale } = useI18n();
  const theme = useTheme();
  const copy = cognitiveTrainingTranslations[locale].stroop;
  useDocumentTitle(copy.title);

  const [settings, setSettings] = useState<StroopSettings>(DEFAULT_STROOP_SETTINGS);
  const [stats, setStats] = useState<StroopStats>(EMPTY_STROOP_STATS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [phase, setPhase] = useState<Phase>("idle");
  const [trial, setTrial] = useState<StroopTrial | null>(null);
  const [totalTrials, setTotalTrials] = useState<number>(DEFAULT_STROOP_SETTINGS.trials);
  const [flash, setFlash] = useState<"none" | "ok" | "wrong">("none");
  const [summary, setSummary] = useState<StroopSummary | null>(null);

  const recordsRef = useRef<StroopResponseRecord[]>([]);
  const activeTrialRef = useRef<StroopTrial | null>(null);
  const trialStartRef = useRef(0);
  const flashTimerRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  const hydratedRef = useRef(false);

  useEffect(() => {
    settingsRef.current = settings;
    if (!hydratedRef.current) return;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch { /* ignore */ }
  }, [stats]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (raw) setSettings(normalizeStroopSettings(JSON.parse(raw)));
      } catch { /* ignore */ }
      try {
        const raw = localStorage.getItem(STATS_KEY);
        if (raw) setStats(normalizeStroopStats(JSON.parse(raw)));
      } catch { /* ignore */ }
      hydratedRef.current = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => () => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
  }, []);

  const startSession = useCallback(() => {
    const cur = settingsRef.current;
    const first = generateStroopTrial(0, cur, null);
    recordsRef.current = [];
    activeTrialRef.current = first;
    setTotalTrials(cur.trials);
    setSummary(null);
    setFlash("none");
    setTrial(first);
    setPhase("running");
    trialStartRef.current = performance.now();
  }, []);

  const chooseColor = useCallback((color: StroopColorId) => {
    const currentTrial = activeTrialRef.current;
    if (phase !== "running" || !currentTrial) return;
    const rtMs = Math.max(0, Math.round(performance.now() - trialStartRef.current));
    const isCorrect = color === currentTrial.expected;
    const nextRecords = [...recordsRef.current, { trial: currentTrial, chosen: color, isCorrect, rtMs }];
    recordsRef.current = nextRecords;

    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    setFlash(isCorrect ? "ok" : "wrong");
    flashTimerRef.current = window.setTimeout(() => setFlash("none"), 220);

    if (nextRecords.length >= totalTrials) {
      activeTrialRef.current = null;
      const result = summarizeStroopSession(nextRecords);
      setSummary(result);
      setPhase("result");
      setTrial(null);
      setStats((prev) => ({
        sessions: prev.sessions + 1,
        bestAccuracy: Math.max(prev.bestAccuracy, result.accuracy),
        fastestAvgRtMs: result.accuracy >= 80 && result.avgRtMs > 0
          ? (prev.fastestAvgRtMs === 0 ? result.avgRtMs : Math.min(prev.fastestAvgRtMs, result.avgRtMs))
          : prev.fastestAvgRtMs,
      }));
      return;
    }

    const next = generateStroopTrial(nextRecords.length, settingsRef.current, currentTrial);
    activeTrialRef.current = next;
    setTrial(next);
    trialStartRef.current = performance.now();
  }, [phase, totalTrials]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
      const target = event.target;
      const isEditable = target instanceof HTMLInputElement
        || target instanceof HTMLTextAreaElement
        || (target instanceof HTMLElement && target.isContentEditable);
      if (isEditable) return;

      if (phase === "running") {
        if (event.key === "Escape") {
          event.preventDefault();
          activeTrialRef.current = null;
          setPhase("idle");
          setTrial(null);
          return;
        }
        const mapped = keyToColor[event.key.toLocaleLowerCase()];
        if (mapped) {
          event.preventDefault();
          chooseColor(mapped);
        }
        return;
      }

      const isInteractiveTarget = target instanceof HTMLElement
        && Boolean(target.closest("button, a, [role='button'], [role='switch'], [role='checkbox'], [role='slider']"));
      if (!isInteractiveTarget && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        startSession();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [chooseColor, phase, startSession]);

  const colorHex = (id: StroopColorId) =>
    theme.palette.mode === "dark" ? STROOP_COLOR_HEX[id].dark : STROOP_COLOR_HEX[id].light;

  const formatEffect = (value: number | null | undefined) => {
    if (value === null || value === undefined) return "—";
    return `${value >= 0 ? "+" : ""}${value} ms`;
  };

  return (
    <div className="page-below-navbar flex flex-col">
      <Box component="main" sx={{ flex: 1, px: { xs: 2, md: 3 }, py: { xs: 3, sm: 5 } }}>
        <Box sx={{ maxWidth: 780, mx: "auto" }}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 2 }}>
            <Button component={Link} href="/tools/cognitive-training" size="small" startIcon={<ArrowBackRoundedIcon />} sx={{ color: "text.secondary" }}>
              {copy.backToHub}
            </Button>
            <Tooltip title={copy.settings.toggle}>
              <IconButton
                size="small"
                aria-label={copy.settings.toggle}
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen((open) => !open)}
                sx={{
                  width: 36, height: 36, borderRadius: 1.5, border: 1,
                  borderColor: settingsOpen ? "primary.main" : "divider",
                  color: settingsOpen ? "primary.contrastText" : "text.secondary",
                  bgcolor: settingsOpen ? "primary.main" : "transparent",
                  "&:hover": { bgcolor: settingsOpen ? "primary.dark" : "action.hover" },
                }}
              >
                <TuneRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>

          <Box sx={{ mb: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750, lineHeight: 1.2 }}>{copy.title}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>{copy.subtitle}</Typography>
          </Box>

          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 1.25, mb: 2 }}>
            {[
              { label: copy.stats.sessions, value: String(stats.sessions), icon: <TrendingUpRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.bestAccuracy, value: stats.bestAccuracy > 0 ? `${stats.bestAccuracy}%` : "—", icon: <CheckRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.fastestRt, value: stats.fastestAvgRtMs > 0 ? `${stats.fastestAvgRtMs}ms` : "—", icon: <TimerRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.lastEffect, value: formatEffect(summary?.stroopEffectMs), icon: <BoltRoundedIcon sx={{ fontSize: 16 }} /> },
            ].map((item) => (
              <Card key={item.label} variant="outlined" sx={{ borderRadius: 2.5 }}>
                <CardContent sx={{ py: 1.25, px: 1.5, "&:last-child": { pb: 1.25 } }}>
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", color: "text.secondary" }}>
                    {item.icon}
                    <Typography variant="caption" noWrap>{item.label}</Typography>
                  </Stack>
                  <Typography variant="h6" sx={{ fontWeight: 750, fontVariantNumeric: "tabular-nums", mt: 0.25 }}>
                    {item.value}
                  </Typography>
                </CardContent>
              </Card>
            ))}
          </Box>

          <Collapse in={settingsOpen}>
            <Card variant="outlined" sx={{ borderRadius: 3, mb: 2.25 }}>
              <CardContent>
                <Stack spacing={2}>
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.taskMode}</Typography>
                    <ToggleButtonGroup
                      exclusive
                      fullWidth
                      size="small"
                      value={settings.taskMode}
                      onChange={(_e, value: StroopTaskMode | null) => {
                        if (value) setSettings((prev) => ({ ...prev, taskMode: value }));
                      }}
                    >
                      <ToggleButton value="ink">{copy.settings.taskModes.ink}</ToggleButton>
                      <ToggleButton value="switch">{copy.settings.taskModes.switch}</ToggleButton>
                    </ToggleButtonGroup>
                  </Box>

                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.trials}</Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.trials}
                        onChange={(_e, value: StroopSessionLength | null) => {
                          if (value) setSettings((prev) => ({ ...prev, trials: value }));
                        }}
                      >
                        {STROOP_TRIAL_COUNTS.map((count) => (
                          <ToggleButton key={count} value={count}>{count}</ToggleButton>
                        ))}
                      </ToggleButtonGroup>
                    </Box>

                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.conflict}</Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.conflict}
                        onChange={(_e, value: StroopConflictLevel | null) => {
                          if (value) setSettings((prev) => ({ ...prev, conflict: value }));
                        }}
                      >
                        <ToggleButton value="balanced">{copy.settings.conflicts.balanced}</ToggleButton>
                        <ToggleButton value="classic">{copy.settings.conflicts.classic}</ToggleButton>
                        <ToggleButton value="hard">{copy.settings.conflicts.hard}</ToggleButton>
                      </ToggleButtonGroup>
                    </Box>
                  </Box>

                  {stats.sessions > 0 && (
                    <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                      <Button size="small" color="inherit" startIcon={<ReplayRoundedIcon sx={{ fontSize: 16 }} />} onClick={() => setStats(EMPTY_STROOP_STATS)} sx={{ color: "text.secondary" }}>
                        {copy.stats.resetStats}
                      </Button>
                    </Box>
                  )}
                </Stack>
              </CardContent>
            </Card>
          </Collapse>

          <Card
            variant="outlined"
            sx={{
              borderRadius: 3,
              borderColor: flash === "ok" ? "success.main" : flash === "wrong" ? "error.main" : "divider",
              transition: "border-color 140ms ease",
            }}
          >
            <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
              {phase === "idle" && (
                <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center", py: { xs: 2, sm: 3 } }}>
                  <Box sx={{ px: 2, py: 0.75, borderRadius: 999, bgcolor: alpha(theme.palette.primary.main, 0.1), color: "primary.main", fontSize: 13, fontWeight: 650 }}>
                    {copy.stage.readySummary(copy.settings.taskModes[settings.taskMode], settings.trials)}
                  </Box>
                  <Typography variant="h5" sx={{ fontWeight: 750 }}>{copy.stage.readyTitle}</Typography>
                  <Button size="large" variant="contained" startIcon={<PlayArrowRoundedIcon />} onClick={startSession} sx={{ px: 4, py: 1.25, borderRadius: 2.5, fontWeight: 700 }}>
                    {copy.stage.start}
                  </Button>
                  <Typography variant="caption" color="text.secondary">{copy.stage.keyboardHint}</Typography>
                </Stack>
              )}

              {phase === "running" && trial && (
                <Stack spacing={2.5} sx={{ alignItems: "center" }}>
                  <Stack direction="row" sx={{ width: "100%", alignItems: "center", justifyContent: "space-between" }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                      {copy.stage.trialProgress(trial.index + 1, totalTrials)}
                    </Typography>
                    <Button size="small" color="inherit" onClick={() => { activeTrialRef.current = null; setPhase("idle"); setTrial(null); }} sx={{ color: "text.secondary" }}>
                      {copy.stage.stop}
                    </Button>
                  </Stack>
                  <LinearProgress variant="determinate" value={((trial.index + 1) / totalTrials) * 100} sx={{ width: "100%", borderRadius: 999 }} />

                  <Chip
                    color={trial.prompt === "ink" ? "primary" : "secondary"}
                    label={trial.prompt === "ink" ? copy.stage.promptInk : copy.stage.promptWord}
                    sx={{ fontWeight: 750, fontSize: "0.95rem", px: 1.5, py: 2 }}
                  />

                  <Box
                    sx={{
                      width: "100%",
                      py: { xs: 4, sm: 5 },
                      display: "grid",
                      placeItems: "center",
                      borderRadius: 3,
                      bgcolor: "action.hover",
                    }}
                  >
                    <Typography
                      component="span"
                      sx={{
                        fontSize: { xs: "3.75rem", sm: "5rem" },
                        fontWeight: 900,
                        letterSpacing: ".06em",
                        lineHeight: 1.1,
                        color: colorHex(trial.inkColor),
                        userSelect: "none",
                      }}
                    >
                      {copy.colors[trial.wordColor].label}
                    </Typography>
                  </Box>

                  <Box sx={{ width: "100%", display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 1.25 }}>
                    {STROOP_COLORS.map((colorId) => {
                      const hex = colorHex(colorId);
                      return (
                        <Button
                          key={colorId}
                          size="large"
                          variant="outlined"
                          onClick={() => chooseColor(colorId)}
                          sx={{
                            py: 1.75,
                            borderRadius: 2.25,
                            borderWidth: 2,
                            borderColor: hex,
                            color: hex,
                            fontWeight: 800,
                            fontSize: "1.05rem",
                            bgcolor: alpha(hex, 0.08),
                            "&:hover": {
                              borderWidth: 2,
                              borderColor: hex,
                              bgcolor: alpha(hex, 0.18),
                            },
                          }}
                        >
                          <Box component="span" sx={{ width: 14, height: 14, borderRadius: "50%", bgcolor: hex, mr: 1 }} />
                          {copy.colors[colorId].label}
                          <Box component="kbd" sx={{ ml: 1, px: 0.65, py: 0.15, borderRadius: 0.75, border: 1, borderColor: alpha(hex, 0.45), fontSize: 12, fontFamily: "monospace" }}>
                            {copy.colors[colorId].key}
                          </Box>
                        </Button>
                      );
                    })}
                  </Box>

                  <Typography variant="caption" color="text.secondary">{copy.stage.keyboardHint}</Typography>
                </Stack>
              )}

              {phase === "result" && summary && (
                <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center" }}>
                  <Chip color="primary" label={copy.stage.sessionComplete} sx={{ fontWeight: 750 }} />

                  <Box sx={{ width: "100%", display: "grid", gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(4, 1fr)" }, gap: 1.25 }}>
                    {[
                      { label: copy.stage.accuracy, value: `${summary.accuracy}%` },
                      { label: copy.stage.avgRt, value: `${summary.avgRtMs} ms` },
                      { label: copy.stage.congruentRt, value: summary.congruentAvgRtMs !== null ? `${summary.congruentAvgRtMs} ms` : "—" },
                      { label: copy.stage.stroopEffect, value: formatEffect(summary.stroopEffectMs) },
                    ].map((metric) => (
                      <Card key={metric.label} variant="outlined" sx={{ borderRadius: 2 }}>
                        <CardContent sx={{ py: 1.5, "&:last-child": { pb: 1.5 } }}>
                          <Typography variant="caption" color="text.secondary">{metric.label}</Typography>
                          <Typography variant="h6" sx={{ fontWeight: 800, fontVariantNumeric: "tabular-nums", mt: 0.25 }}>
                            {metric.value}
                          </Typography>
                        </CardContent>
                      </Card>
                    ))}
                  </Box>

                  <Button size="large" variant="contained" startIcon={<PlayArrowRoundedIcon />} onClick={startSession} sx={{ px: 4, py: 1.25, borderRadius: 2.5, fontWeight: 700 }}>
                    {copy.stage.playAgain}
                  </Button>
                </Stack>
              )}
            </CardContent>
          </Card>
        </Box>
      </Box>
      <Footer />
    </div>
  );
}
