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
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import CenterFocusStrongRoundedIcon from "@mui/icons-material/CenterFocusStrongRounded";
import EmojiEventsRoundedIcon from "@mui/icons-material/EmojiEventsRounded";
import GridOnRoundedIcon from "@mui/icons-material/GridOnRounded";
import ReplayRoundedIcon from "@mui/icons-material/ReplayRounded";
import ShuffleRoundedIcon from "@mui/icons-material/ShuffleRounded";
import TimerRoundedIcon from "@mui/icons-material/TimerRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import Footer from "@components/ui/layout/Footer";
import { useI18n } from "@lib/i18n/app";
import { cognitiveTrainingTranslations } from "@lib/i18n/cognitive-training";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";
import {
  buildOrderedLabels,
  DEFAULT_SCHULTE_SETTINGS,
  generateSchulteGrid,
  normalizeSchulteBestTimes,
  normalizeSchulteSettings,
  SCHULTE_SIZES,
  schulteRecordKey,
  type SchulteBestTimes,
  type SchulteCell,
  type SchulteGridSize,
  type SchulteMode,
  type SchulteSettings,
} from "@lib/cognitive-training/schulte-grid";

type Phase = "ready" | "running" | "done";

const SETTINGS_KEY = "cognitive-schulte-settings-v1";
const BEST_KEY = "cognitive-schulte-best-v1";

function formatStopwatch(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(2)}s`;
}

function deterministicInitialCells(size: SchulteGridSize, mode: SchulteMode): { cells: SchulteCell[]; orderedLabels: string[] } {
  const orderedLabels = buildOrderedLabels(size, mode);
  const cells = orderedLabels.map((label, orderIndex) => ({
    id: `${orderIndex}-${label}`,
    label,
    orderIndex,
  }));
  return { cells, orderedLabels };
}

export default function SchulteGridClient() {
  const { locale } = useI18n();
  const theme = useTheme();
  const copy = cognitiveTrainingTranslations[locale].schulteGrid;
  useDocumentTitle(copy.title);

  const [settings, setSettings] = useState<SchulteSettings>(DEFAULT_SCHULTE_SETTINGS);
  const [bestTimes, setBestTimes] = useState<SchulteBestTimes>({});
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [grid, setGrid] = useState<{ cells: SchulteCell[]; orderedLabels: string[] }>(() =>
    deterministicInitialCells(DEFAULT_SCHULTE_SETTINGS.size, DEFAULT_SCHULTE_SETTINGS.mode)
  );
  const [phase, setPhase] = useState<Phase>("ready");
  const [nextIndex, setNextIndex] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [wrongCellId, setWrongCellId] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [boardReady, setBoardReady] = useState(false);

  const startTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const wrongTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  const stopClock = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const resetBoard = useCallback((size: SchulteGridSize, mode: SchulteMode) => {
    stopClock();
    if (wrongTimerRef.current !== null) window.clearTimeout(wrongTimerRef.current);
    setGrid(generateSchulteGrid(size, mode));
    setPhase("ready");
    setNextIndex(0);
    setMistakes(0);
    setWrongCellId(null);
    setElapsedMs(0);
    setIsNewRecord(false);
  }, [stopClock]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try { localStorage.setItem(BEST_KEY, JSON.stringify(bestTimes)); } catch { /* ignore */ }
  }, [bestTimes]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      let nextSettings = DEFAULT_SCHULTE_SETTINGS;
      try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (raw) {
          nextSettings = normalizeSchulteSettings(JSON.parse(raw));
          setSettings(nextSettings);
        }
      } catch { /* ignore */ }
      try {
        const raw = localStorage.getItem(BEST_KEY);
        if (raw) setBestTimes(normalizeSchulteBestTimes(JSON.parse(raw)));
      } catch { /* ignore */ }
      hydratedRef.current = true;
      setGrid(generateSchulteGrid(nextSettings.size, nextSettings.mode));
      setBoardReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => () => {
    stopClock();
    if (wrongTimerRef.current !== null) window.clearTimeout(wrongTimerRef.current);
  }, [stopClock]);

  const startClock = useCallback(() => {
    stopClock();
    startTimeRef.current = performance.now();
    const tick = () => {
      setElapsedMs(Math.round(performance.now() - startTimeRef.current));
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, [stopClock]);

  const handleCellTap = useCallback((cell: SchulteCell) => {
    if (phase === "done") return;

    if (cell.orderIndex === nextIndex) {
      if (phase === "ready") {
        setPhase("running");
        startClock();
      }
      const next = nextIndex + 1;
      setNextIndex(next);
      setWrongCellId(null);

      if (next >= grid.orderedLabels.length) {
        const finalMs = phase === "ready" ? 0 : Math.round(performance.now() - startTimeRef.current);
        stopClock();
        setElapsedMs(finalMs);
        setPhase("done");
        const key = schulteRecordKey(settings.size, settings.mode);
        const prior = bestTimes[key];
        const beatBest = !prior || finalMs < prior;
        setIsNewRecord(beatBest);
        if (beatBest) {
          setBestTimes((prev) => ({ ...prev, [key]: finalMs }));
        }
      }
      return;
    }

    if (phase === "running" || cell.orderIndex > nextIndex) {
      setMistakes((count) => count + 1);
      setWrongCellId(cell.id);
      if (wrongTimerRef.current !== null) window.clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = window.setTimeout(() => setWrongCellId(null), 320);
    }
  }, [bestTimes, grid.orderedLabels.length, nextIndex, phase, settings.mode, settings.size, startClock, stopClock]);

  const currentBestKey = schulteRecordKey(settings.size, settings.mode);
  const currentBestMs = bestTimes[currentBestKey];
  const currentTarget = grid.orderedLabels[nextIndex] || "✓";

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
              { label: copy.stats.target, value: currentTarget, icon: <CenterFocusStrongRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.time, value: formatStopwatch(elapsedMs), icon: <TimerRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.mistakes, value: String(mistakes), icon: <GridOnRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.bestTime, value: currentBestMs ? formatStopwatch(currentBestMs) : "—", icon: <EmojiEventsRoundedIcon sx={{ fontSize: 16 }} /> },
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
                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.size}</Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.size}
                        onChange={(_e, value: SchulteGridSize | null) => {
                          if (!value) return;
                          setSettings((prev) => ({ ...prev, size: value }));
                          resetBoard(value, settings.mode);
                        }}
                      >
                        {SCHULTE_SIZES.map((sz) => (
                          <ToggleButton key={sz} value={sz}>{sz}×{sz}</ToggleButton>
                        ))}
                      </ToggleButtonGroup>
                    </Box>

                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.mode}</Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.mode}
                        onChange={(_e, value: SchulteMode | null) => {
                          if (!value) return;
                          setSettings((prev) => ({ ...prev, mode: value }));
                          resetBoard(settings.size, value);
                        }}
                      >
                        <ToggleButton value="ascending">{copy.settings.modes.ascending}</ToggleButton>
                        <ToggleButton value="descending">{copy.settings.modes.descending}</ToggleButton>
                        <ToggleButton value="alternating">{copy.settings.modes.alternating}</ToggleButton>
                      </ToggleButtonGroup>
                    </Box>
                  </Box>

                  <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 0.5, sm: 2 }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 0.5, sm: 2 }}>
                      <FormControlLabel
                        control={<Switch size="small" checked={settings.dimCompleted} onChange={(e) => setSettings((prev) => ({ ...prev, dimCompleted: e.target.checked }))} />}
                        label={<Typography variant="body2">{copy.settings.dimCompleted}</Typography>}
                      />
                      <FormControlLabel
                        control={<Switch size="small" checked={settings.centerDot} onChange={(e) => setSettings((prev) => ({ ...prev, centerDot: e.target.checked }))} />}
                        label={<Typography variant="body2">{copy.settings.centerDot}</Typography>}
                      />
                    </Stack>
                    {Object.keys(bestTimes).length > 0 && (
                      <Button size="small" color="inherit" startIcon={<ReplayRoundedIcon sx={{ fontSize: 16 }} />} onClick={() => setBestTimes({})} sx={{ color: "text.secondary" }}>
                        {copy.stats.resetBest}
                      </Button>
                    )}
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          </Collapse>

          <Card variant="outlined" sx={{ borderRadius: 3 }}>
            <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
              <Stack spacing={2.25} sx={{ alignItems: "center" }}>
                {/* Fixed-height status row: keeps the grid from shifting when the phase changes. */}
                <Box sx={{ minHeight: 32, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {phase === "done" ? (
                    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", justifyContent: "center" }}>
                      <Chip color="success" label={`${copy.stage.completed} · ${formatStopwatch(elapsedMs)}`} sx={{ fontWeight: 750 }} />
                      {isNewRecord && <Chip color="warning" variant="outlined" label={copy.stage.newRecord} sx={{ fontWeight: 700 }} />}
                      <Chip size="small" variant="outlined" label={copy.stage.mistakesCount(mistakes)} />
                    </Stack>
                  ) : (
                    <Typography
                      variant="body2"
                      color="primary"
                      aria-hidden={phase !== "ready"}
                      sx={{ fontWeight: 700, visibility: phase === "ready" ? "visible" : "hidden" }}
                    >
                      {copy.stage.tapToStart(grid.orderedLabels[0] || "1")}
                    </Typography>
                  )}
                </Box>

                <Box
                  sx={{
                    position: "relative",
                    width: "100%",
                    maxWidth: settings.size >= 6 ? 480 : 420,
                    display: "grid",
                    gridTemplateColumns: `repeat(${settings.size}, minmax(0, 1fr))`,
                    gap: { xs: 0.75, sm: 1.1 },
                  }}
                >
                  {grid.cells.map((cell) => {
                    const completed = cell.orderIndex < nextIndex;
                    const isWrong = wrongCellId === cell.id;
                    return (
                      <Button
                        key={cell.id}
                        variant="outlined"
                        color={isWrong ? "error" : "inherit"}
                        disabled={!boardReady}
                        onClick={() => handleCellTap(cell)}
                        sx={{
                          minWidth: 0,
                          p: 0,
                          aspectRatio: "1",
                          borderRadius: 2,
                          borderWidth: isWrong ? 2 : 1.5,
                          borderColor: isWrong
                            ? "error.main"
                            : completed && settings.dimCompleted
                              ? "divider"
                              : alpha(theme.palette.primary.main, 0.35),
                          bgcolor: isWrong
                            ? alpha(theme.palette.error.main, 0.2)
                            : completed && settings.dimCompleted
                              ? "action.hover"
                              : "background.paper",
                          color: completed && settings.dimCompleted ? "text.disabled" : "text.primary",
                          opacity: completed && settings.dimCompleted ? 0.45 : 1,
                          fontSize: settings.size >= 6
                            ? { xs: "1.1rem", sm: "1.35rem" }
                            : settings.size === 5
                              ? { xs: "1.25rem", sm: "1.55rem" }
                              : { xs: "1.5rem", sm: "1.9rem" },
                          fontWeight: 800,
                          fontFamily: "var(--font-jetbrains-mono), monospace",
                          fontVariantNumeric: "tabular-nums",
                          transition: "background-color 110ms ease, opacity 120ms ease, border-color 110ms ease",
                        }}
                      >
                        <Box component="span" sx={{ visibility: boardReady ? "visible" : "hidden" }}>{cell.label}</Box>
                      </Button>
                    );
                  })}

                  {settings.centerDot && (
                    <Box
                      aria-hidden
                      sx={{
                        position: "absolute",
                        top: "50%",
                        left: "50%",
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        bgcolor: "error.main",
                        opacity: 0.85,
                        transform: "translate(-50%, -50%)",
                        pointerEvents: "none",
                        boxShadow: `0 0 0 3px ${alpha(theme.palette.error.main, 0.25)}`,
                      }}
                    />
                  )}
                </Box>

                <Button
                  variant={phase === "done" ? "contained" : "outlined"}
                  startIcon={<ShuffleRoundedIcon />}
                  onClick={() => resetBoard(settings.size, settings.mode)}
                  sx={{ borderRadius: 2, fontWeight: 700 }}
                >
                  {phase === "done" ? copy.stage.playAgain : copy.stage.newGrid}
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Box>
      </Box>
      <Footer />
    </div>
  );
}
