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
  Slider,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import BackspaceRoundedIcon from "@mui/icons-material/BackspaceRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import EmojiEventsRoundedIcon from "@mui/icons-material/EmojiEventsRounded";
import GridViewRoundedIcon from "@mui/icons-material/GridViewRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import ReplayRoundedIcon from "@mui/icons-material/ReplayRounded";
import ShuffleRoundedIcon from "@mui/icons-material/ShuffleRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import VolumeOffRoundedIcon from "@mui/icons-material/VolumeOffRounded";
import VolumeUpRoundedIcon from "@mui/icons-material/VolumeUpRounded";
import Footer from "@components/ui/layout/Footer";
import { useI18n } from "@lib/i18n/app";
import { cognitiveTrainingTranslations } from "@lib/i18n/cognitive-training";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";
import {
  clampSpatialLength,
  DEFAULT_SPATIAL_SETTINGS,
  EMPTY_SPATIAL_STATS,
  evaluateSpatialAnswer,
  expectedSpatialSequence,
  generateSpatialSequence,
  maxSpanForGrid,
  MIN_SPATIAL_SPAN,
  nextAdaptiveSpatialLength,
  normalizeSpatialSettings,
  normalizeSpatialStats,
  pickSpatialRule,
  SPATIAL_GRID_SIZES,
  SPATIAL_PACE_MS,
  type SpatialGridSize,
  type SpatialMode,
  type SpatialPace,
  type SpatialRule,
  type SpatialSpanSettings,
  type SpatialSpanStats,
} from "@lib/cognitive-training/spatial-span";
import { sfx, unlockAudio } from "@lib/cognitive-training/sound";

type Phase = "idle" | "showing" | "recall" | "result";

const SETTINGS_KEY = "cognitive-spatial-span-settings-v1";
const STATS_KEY = "cognitive-spatial-span-stats-v1";
const paceOrder: SpatialPace[] = ["slow", "normal", "fast"];

export default function SpatialSpanClient() {
  const { locale } = useI18n();
  const theme = useTheme();
  const copy = cognitiveTrainingTranslations[locale].spatialSpan;
  useDocumentTitle(copy.title);

  const [settings, setSettings] = useState<SpatialSpanSettings>(DEFAULT_SPATIAL_SETTINGS);
  const [stats, setStats] = useState<SpatialSpanStats>(EMPTY_SPATIAL_STATS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [phase, setPhase] = useState<Phase>("idle");
  const [sequence, setSequence] = useState<number[]>([]);
  const [rule, setRule] = useState<SpatialRule>("forward");
  const [litCell, setLitCell] = useState<number | null>(null);
  const [showStep, setShowStep] = useState(0);
  const [tapped, setTapped] = useState<number[]>([]);
  const [roundResult, setRoundResult] = useState<{
    isCorrect: boolean;
    expected: number[];
    tapped: number[];
    spanDelta: -1 | 0 | 1;
    nextLength: number;
  } | null>(null);

  const timersRef = useRef<number[]>([]);
  const runIdRef = useRef(0);
  const lastRuleRef = useRef<SpatialRule | null>(null);
  const adaptiveStreakRef = useRef({ correct: 0, wrong: 0 });
  const settingsRef = useRef(settings);
  const hydratedRef = useRef(false);

  const play = useCallback((cue: () => void) => {
    if (settingsRef.current.sound) cue();
  }, []);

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
        if (raw) setSettings(normalizeSpatialSettings(JSON.parse(raw)));
      } catch { /* ignore */ }
      try {
        const raw = localStorage.getItem(STATS_KEY);
        if (raw) setStats(normalizeSpatialStats(JSON.parse(raw)));
      } catch { /* ignore */ }
      hydratedRef.current = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const clearTimers = useCallback(() => {
    runIdRef.current += 1;
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const stopRound = useCallback(() => {
    clearTimers();
    setPhase("idle");
    setLitCell(null);
    setShowStep(0);
    setTapped([]);
  }, [clearTimers]);

  const startRound = useCallback(() => {
    clearTimers();
    unlockAudio();
    const cur = settingsRef.current;
    const nextSeq = generateSpatialSequence(cur.gridSize, cur.length);
    const nextRule = pickSpatialRule(cur.mode, lastRuleRef.current);
    lastRuleRef.current = nextRule;

    const runId = runIdRef.current;
    const timing = SPATIAL_PACE_MS[cur.pace];

    setSequence(nextSeq);
    setRule(nextRule);
    setLitCell(null);
    setShowStep(0);
    setTapped([]);
    setRoundResult(null);
    setPhase("showing");

    const schedule = (fn: () => void, delayMs: number) => {
      const id = window.setTimeout(() => {
        if (runIdRef.current !== runId) return;
        fn();
      }, delayMs);
      timersRef.current.push(id);
    };

    let cursorMs = 360;
    nextSeq.forEach((cellIndex, step) => {
      schedule(() => {
        setLitCell(cellIndex);
        setShowStep(step + 1);
        play(sfx.flash);
      }, cursorMs);
      cursorMs += timing.showMs;
      schedule(() => {
        setLitCell(null);
      }, cursorMs);
      cursorMs += timing.gapMs;
    });

    schedule(() => {
      setLitCell(null);
      setPhase("recall");
      play(sfx.go);
    }, cursorMs);
  }, [clearTimers, play]);

  const handleCellClick = (cellIndex: number) => {
    if (phase !== "recall") return;
    if (tapped.includes(cellIndex)) {
      // Clicking an already-selected cell again deselects it; later taps renumber.
      setTapped((prev) => prev.filter((cell) => cell !== cellIndex));
      play(sfx.deselect);
      return;
    }
    const nextTapped = [...tapped, cellIndex];
    setTapped(nextTapped);

    if (nextTapped.length < sequence.length) play(() => sfx.select(nextTapped.length - 1));

    if (nextTapped.length >= sequence.length) {
      const expected = expectedSpatialSequence(sequence, rule);
      const { isCorrect } = evaluateSpatialAnswer(expected, nextTapped);

      let spanDelta: -1 | 0 | 1 = 0;
      let nextLength = settingsRef.current.length;
      if (settingsRef.current.adaptive) {
        const adapted = nextAdaptiveSpatialLength(
          settingsRef.current.length,
          settingsRef.current.gridSize,
          adaptiveStreakRef.current.correct,
          adaptiveStreakRef.current.wrong,
          isCorrect
        );
        adaptiveStreakRef.current = {
          correct: adapted.consecutiveCorrect,
          wrong: adapted.consecutiveWrong,
        };
        spanDelta = adapted.delta;
        nextLength = adapted.length;
        if (adapted.length !== settingsRef.current.length) {
          setSettings((prev) => ({ ...prev, length: adapted.length }));
        }
      }

      setStats((prev) => {
        const total = prev.total + 1;
        const correct = prev.correct + (isCorrect ? 1 : 0);
        const streak = isCorrect ? prev.streak + 1 : 0;
        const bestStreak = Math.max(prev.bestStreak, streak);
        const bestSpan = isCorrect ? Math.max(prev.bestSpan, sequence.length) : prev.bestSpan;
        return { total, correct, streak, bestStreak, bestSpan };
      });

      setRoundResult({ isCorrect, expected, tapped: nextTapped, spanDelta, nextLength });
      play(isCorrect ? sfx.correct : sfx.wrong);
      setPhase("result");
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      const isEditable = target instanceof HTMLInputElement
        || target instanceof HTMLTextAreaElement
        || (target instanceof HTMLElement && target.isContentEditable);
      if (isEditable) return;

      if (phase === "showing" && event.key === "Escape") {
        event.preventDefault();
        stopRound();
        return;
      }
      if (phase === "recall" && event.key === "Backspace") {
        event.preventDefault();
        if (tapped.length > 0) play(sfx.deselect);
        setTapped((prev) => prev.slice(0, -1));
        return;
      }
      if (phase === "idle" || phase === "result") {
        const isInteractiveTarget = target instanceof HTMLElement
          && Boolean(target.closest("button, a, [role='button'], [role='switch'], [role='checkbox'], [role='slider']"));
        if (!isInteractiveTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          startRound();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, play, startRound, stopRound, tapped.length]);

  const accuracyText = stats.total > 0 ? `${Math.round((stats.correct / stats.total) * 100)}%` : "—";
  const maxSpan = maxSpanForGrid(settings.gridSize);
  const totalCells = settings.gridSize * settings.gridSize;
  const activeRuleCopy = copy.rules[rule];

  return (
    <div className="page-below-navbar flex flex-col">
      <Box component="main" sx={{ flex: 1, px: { xs: 2, md: 3 }, py: { xs: 3, sm: 5 } }}>
        <Box sx={{ maxWidth: 780, mx: "auto" }}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 2 }}>
            <Button component={Link} href="/tools/cognitive-training" size="small" startIcon={<ArrowBackRoundedIcon />} sx={{ color: "text.secondary" }}>
              {copy.backToHub}
            </Button>
            <Stack direction="row" spacing={1}>
            <Tooltip title={settings.sound ? copy.settings.soundOn : copy.settings.soundOff}>
              <IconButton
                size="small"
                aria-label={settings.sound ? copy.settings.soundOn : copy.settings.soundOff}
                aria-pressed={settings.sound}
                onClick={() => {
                  const next = !settings.sound;
                  setSettings((prev) => ({ ...prev, sound: next }));
                  if (next) { unlockAudio(); sfx.select(0); }
                }}
                sx={{
                  width: 36, height: 36, borderRadius: 1.5, border: 1,
                  borderColor: "divider",
                  color: settings.sound ? "primary.main" : "text.disabled",
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                {settings.sound ? <VolumeUpRoundedIcon fontSize="small" /> : <VolumeOffRoundedIcon fontSize="small" />}
              </IconButton>
            </Tooltip>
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
          </Stack>

          <Box sx={{ mb: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750, lineHeight: 1.2 }}>{copy.title}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>{copy.subtitle}</Typography>
          </Box>

          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 1.25, mb: 2 }}>
            {[
              { label: copy.stats.span, value: String(settings.length), icon: <GridViewRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.streak, value: String(stats.streak), icon: <ShuffleRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.bestSpan, value: stats.bestSpan > 0 ? String(stats.bestSpan) : "—", icon: <EmojiEventsRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.accuracy, value: accuracyText, icon: <CheckRoundedIcon sx={{ fontSize: 16 }} /> },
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
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.gridSize}</Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.gridSize}
                        onChange={(_e, value: SpatialGridSize | null) => {
                          if (!value) return;
                          stopRound();
                          setSettings((prev) => ({
                            ...prev,
                            gridSize: value,
                            length: clampSpatialLength(prev.length, value),
                          }));
                        }}
                      >
                        {SPATIAL_GRID_SIZES.map((sz) => (
                          <ToggleButton key={sz} value={sz}>{sz}×{sz}</ToggleButton>
                        ))}
                      </ToggleButtonGroup>
                    </Box>

                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.pace}</Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.pace}
                        onChange={(_e, value: SpatialPace | null) => {
                          if (value) setSettings((prev) => ({ ...prev, pace: value }));
                        }}
                      >
                        {paceOrder.map((preset) => (
                          <ToggleButton key={preset} value={preset}>{copy.settings.paces[preset]}</ToggleButton>
                        ))}
                      </ToggleButtonGroup>
                    </Box>
                  </Box>

                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.mode}</Typography>
                    <ToggleButtonGroup
                      exclusive
                      fullWidth
                      size="small"
                      value={settings.mode}
                      onChange={(_e, value: SpatialMode | null) => {
                        if (value) setSettings((prev) => ({ ...prev, mode: value }));
                      }}
                    >
                      <ToggleButton value="random">{copy.settings.modes.random}</ToggleButton>
                      <ToggleButton value="forward">{copy.settings.modes.forward}</ToggleButton>
                      <ToggleButton value="backward">{copy.settings.modes.backward}</ToggleButton>
                    </ToggleButtonGroup>
                  </Box>

                  <Box>
                    <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{copy.settings.length}</Typography>
                      <Typography variant="body2" color="primary" sx={{ fontWeight: 750 }}>{settings.length}</Typography>
                    </Stack>
                    <Slider
                      size="small"
                      min={MIN_SPATIAL_SPAN}
                      max={maxSpan}
                      step={1}
                      marks
                      value={settings.length}
                      onChange={(_e, value) => {
                        const next = clampSpatialLength(Array.isArray(value) ? value[0] : value, settings.gridSize);
                        adaptiveStreakRef.current = { correct: 0, wrong: 0 };
                        setSettings((prev) => ({ ...prev, length: next }));
                      }}
                    />
                  </Box>

                  <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
                    <Tooltip title={copy.settings.adaptiveHelp}>
                      <FormControlLabel
                        control={
                          <Switch
                            size="small"
                            checked={settings.adaptive}
                            onChange={(e) => {
                              adaptiveStreakRef.current = { correct: 0, wrong: 0 };
                              setSettings((prev) => ({ ...prev, adaptive: e.target.checked }));
                            }}
                          />
                        }
                        label={<Typography variant="body2">{copy.settings.adaptive}</Typography>}
                      />
                    </Tooltip>
                    {stats.total > 0 && (
                      <Button
                        size="small"
                        color="inherit"
                        startIcon={<ReplayRoundedIcon sx={{ fontSize: 16 }} />}
                        onClick={() => {
                          setStats(EMPTY_SPATIAL_STATS);
                          adaptiveStreakRef.current = { correct: 0, wrong: 0 };
                        }}
                        sx={{ color: "text.secondary" }}
                      >
                        {copy.stats.resetStats}
                      </Button>
                    )}
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          </Collapse>

          <Card variant="outlined" sx={{ borderRadius: 3 }}>
            <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
              {phase === "idle" && (
                <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center", py: { xs: 2, sm: 3 } }}>
                  <Box sx={{ px: 2, py: 0.75, borderRadius: 999, bgcolor: alpha(theme.palette.primary.main, 0.1), color: "primary.main", fontSize: 13, fontWeight: 650 }}>
                    {copy.stage.readySummary(settings.gridSize, settings.length, copy.settings.modes[settings.mode])}
                  </Box>
                  <Typography variant="h5" sx={{ fontWeight: 750 }}>{copy.stage.readyTitle}</Typography>
                  <Button size="large" variant="contained" startIcon={<PlayArrowRoundedIcon />} onClick={startRound} sx={{ px: 4, py: 1.25, borderRadius: 2.5, fontWeight: 700 }}>
                    {copy.stage.start}
                  </Button>
                </Stack>
              )}

              {phase !== "idle" && (
                <Stack spacing={2.25} sx={{ alignItems: "center" }}>
                  {phase === "showing" && (
                    <Stack spacing={0.5} sx={{ alignItems: "center" }}>
                      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 650 }}>
                        {copy.stage.watchHint}
                      </Typography>
                      <Typography variant="caption" color="primary" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                        {copy.stage.progressLabel(showStep, sequence.length)}
                      </Typography>
                    </Stack>
                  )}

                  {phase === "recall" && (
                    <Box
                      sx={{
                        width: "100%",
                        px: 2,
                        py: 1.25,
                        borderRadius: 2.5,
                        border: 1.5,
                        borderColor: rule === "backward" ? "secondary.main" : "primary.main",
                        bgcolor: alpha(rule === "backward" ? theme.palette.secondary.main : theme.palette.primary.main, 0.1),
                        textAlign: "center",
                      }}
                    >
                      <Typography variant="h6" sx={{ fontWeight: 800 }}>
                        {activeRuleCopy.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {activeRuleCopy.instruction} · {copy.stage.tapProgress(tapped.length, sequence.length)}
                        {tapped.length > 0 && <> · {copy.stage.deselectHint}</>}
                      </Typography>
                    </Box>
                  )}

                  {phase === "result" && roundResult && (
                    <Stack spacing={0.75} sx={{ alignItems: "center" }}>
                      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", justifyContent: "center" }}>
                        <Chip
                          color={roundResult.isCorrect ? "success" : "error"}
                          label={roundResult.isCorrect ? copy.stage.correct : copy.stage.incorrect}
                          sx={{ fontWeight: 750 }}
                        />
                        <Chip size="small" variant="outlined" color={rule === "backward" ? "secondary" : "primary"} label={activeRuleCopy.name} />
                        {roundResult.spanDelta !== 0 && (
                          <Chip
                            size="small"
                            color={roundResult.spanDelta > 0 ? "success" : "warning"}
                            variant="outlined"
                            label={roundResult.spanDelta > 0 ? copy.stage.spanUp(roundResult.nextLength) : copy.stage.spanDown(roundResult.nextLength)}
                            sx={{ fontWeight: 700 }}
                          />
                        )}
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {copy.stage.legendExpected}
                      </Typography>
                    </Stack>
                  )}

                  {/* Spatial grid */}
                  <Box
                    sx={{
                      width: "100%",
                      maxWidth: settings.gridSize === 5 ? 360 : 320,
                      display: "grid",
                      gridTemplateColumns: `repeat(${settings.gridSize}, minmax(0, 1fr))`,
                      gap: 1.25,
                    }}
                  >
                    {Array.from({ length: totalCells }, (_, cellIndex) => {
                      const isLit = phase === "showing" && litCell === cellIndex;
                      const tapOrder = phase === "recall" ? tapped.indexOf(cellIndex) : -1;
                      const expectedOrder = phase === "result" && roundResult ? roundResult.expected.indexOf(cellIndex) : -1;
                      const tappedOrderResult = phase === "result" && roundResult ? roundResult.tapped.indexOf(cellIndex) : -1;

                      let borderColor: string = theme.palette.divider;
                      let bgColor: string = theme.palette.action.hover;
                      let textColor: string = theme.palette.text.primary;
                      let badgeText = "";

                      if (isLit) {
                        borderColor = theme.palette.primary.main;
                        bgColor = theme.palette.primary.main;
                        textColor = theme.palette.primary.contrastText;
                      } else if (tapOrder >= 0) {
                        const accent = rule === "backward" ? theme.palette.secondary.main : theme.palette.primary.main;
                        borderColor = accent;
                        bgColor = alpha(accent, 0.22);
                        textColor = accent;
                        badgeText = String(tapOrder + 1);
                      } else if (phase === "result" && roundResult) {
                        if (expectedOrder >= 0 && tappedOrderResult === expectedOrder) {
                          borderColor = theme.palette.success.main;
                          bgColor = alpha(theme.palette.success.main, 0.2);
                          textColor = theme.palette.success.main;
                          badgeText = String(expectedOrder + 1);
                        } else if (expectedOrder >= 0) {
                          borderColor = theme.palette.primary.main;
                          bgColor = alpha(theme.palette.primary.main, 0.16);
                          textColor = theme.palette.primary.main;
                          badgeText = String(expectedOrder + 1);
                        } else if (tappedOrderResult >= 0) {
                          borderColor = theme.palette.error.main;
                          bgColor = alpha(theme.palette.error.main, 0.18);
                          textColor = theme.palette.error.main;
                          badgeText = "✕";
                        }
                      }

                      return (
                        <Box
                          key={cellIndex}
                          component="button"
                          type="button"
                          disabled={phase !== "recall"}
                          onClick={() => handleCellClick(cellIndex)}
                          sx={{
                            aspectRatio: "1",
                            borderRadius: 2.25,
                            border: "2px solid",
                            borderColor,
                            bgcolor: bgColor,
                            color: textColor,
                            display: "grid",
                            placeItems: "center",
                            fontSize: "1.35rem",
                            fontWeight: 850,
                            fontFamily: "var(--font-jetbrains-mono), monospace",
                            cursor: phase === "recall" ? "pointer" : "default",
                            boxShadow: isLit ? `0 0 22px ${alpha(theme.palette.primary.main, 0.5)}` : "none",
                            transform: isLit ? "scale(1.04)" : "scale(1)",
                            transition: "all 110ms ease",
                            "&:hover": phase === "recall"
                              ? tapOrder < 0
                                ? { borderColor: "primary.main", bgcolor: alpha(theme.palette.primary.main, 0.1) }
                                : { opacity: 0.75 }
                              : undefined,
                          }}
                        >
                          {badgeText}
                        </Box>
                      );
                    })}
                  </Box>

                  {phase === "showing" && (
                    <Button size="small" color="inherit" onClick={stopRound} sx={{ color: "text.secondary" }}>
                      {copy.stage.stop}
                    </Button>
                  )}

                  {phase === "recall" && (
                    <Stack direction="row" spacing={1.25}>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<BackspaceRoundedIcon fontSize="small" />}
                        disabled={tapped.length === 0}
                        onClick={() => { play(sfx.deselect); setTapped((prev) => prev.slice(0, -1)); }}
                      >
                        {copy.stage.undo}
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        color="inherit"
                        disabled={tapped.length === 0}
                        onClick={() => setTapped([])}
                      >
                        {copy.stage.clear}
                      </Button>
                    </Stack>
                  )}

                  {phase === "result" && roundResult && (
                    <Button
                      size="large"
                      variant="contained"
                      color={roundResult.isCorrect ? "success" : "primary"}
                      startIcon={<PlayArrowRoundedIcon />}
                      onClick={startRound}
                      sx={{ px: 4, py: 1.25, borderRadius: 2.5, fontWeight: 700 }}
                    >
                      {copy.stage.nextRound}
                    </Button>
                  )}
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
