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
  LinearProgress,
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
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import EmojiEventsRoundedIcon from "@mui/icons-material/EmojiEventsRounded";
import LayersRoundedIcon from "@mui/icons-material/LayersRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import ReplayRoundedIcon from "@mui/icons-material/ReplayRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import VolumeOffRoundedIcon from "@mui/icons-material/VolumeOffRounded";
import VolumeUpRoundedIcon from "@mui/icons-material/VolumeUpRounded";
import Footer from "@components/ui/layout/Footer";
import { toast as globalToast } from "@components/ui/feedback/toast";
import { useI18n } from "@lib/i18n/app";
import { cognitiveTrainingTranslations } from "@lib/i18n/cognitive-training";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";
import {
  clampN,
  DEFAULT_N_BACK_SETTINGS,
  EMPTY_N_BACK_STATS,
  evaluateNBackSession,
  generateNBackTrials,
  MAX_N_BACK,
  MIN_N_BACK,
  N_BACK_PACE_MS,
  N_BACK_TRIAL_COUNTS,
  normalizeNBackSettings,
  normalizeNBackStats,
  type NBackChannelScore,
  type NBackMode,
  type NBackPace,
  type NBackSessionScore,
  type NBackSettings,
  type NBackStats,
  type NBackTrial,
} from "@lib/cognitive-training/n-back";

type Phase = "idle" | "running" | "result";
type ButtonFeedback = "idle" | "hit" | "false";

const SETTINGS_KEY = "cognitive-n-back-settings-v1";
const STATS_KEY = "cognitive-n-back-stats-v1";
const paceOrder: NBackPace[] = ["relaxed", "normal", "fast"];

export default function NBackClient() {
  const { locale } = useI18n();
  const theme = useTheme();
  const copy = cognitiveTrainingTranslations[locale].nBack;
  useDocumentTitle(copy.title);

  const [settings, setSettings] = useState<NBackSettings>(DEFAULT_N_BACK_SETTINGS);
  const [stats, setStats] = useState<NBackStats>(EMPTY_N_BACK_STATS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [phase, setPhase] = useState<Phase>("idle");
  const [trialIndex, setTrialIndex] = useState(-1);
  const [stimulusOn, setStimulusOn] = useState(false);
  const [currentTrial, setCurrentTrial] = useState<NBackTrial | null>(null);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionN, setSessionN] = useState(DEFAULT_N_BACK_SETTINGS.n);
  const [sessionMode, setSessionMode] = useState<NBackMode>(DEFAULT_N_BACK_SETTINGS.mode);
  const [posPressed, setPosPressed] = useState(false);
  const [letPressed, setLetPressed] = useState(false);
  const [posFeedback, setPosFeedback] = useState<ButtonFeedback>("idle");
  const [letFeedback, setLetFeedback] = useState<ButtonFeedback>("idle");
  const [score, setScore] = useState<NBackSessionScore | null>(null);

  const timersRef = useRef<number[]>([]);
  const runIdRef = useRef(0);
  const trialsRef = useRef<NBackTrial[]>([]);
  const trialIndexRef = useRef(-1);
  const posResponsesRef = useRef<boolean[]>([]);
  const letResponsesRef = useRef<boolean[]>([]);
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
        if (raw) setSettings(normalizeNBackSettings(JSON.parse(raw)));
      } catch { /* ignore */ }
      try {
        const raw = localStorage.getItem(STATS_KEY);
        if (raw) setStats(normalizeNBackStats(JSON.parse(raw)));
      } catch { /* ignore */ }
      hydratedRef.current = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const clearTimers = useCallback(() => {
    runIdRef.current += 1;
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const speakLetter = useCallback((letter: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(letter);
      utterance.lang = "en-US";
      utterance.rate = 1.05;
      window.speechSynthesis.speak(utterance);
    } catch { /* optional */ }
  }, []);

  const stopSession = useCallback(() => {
    clearTimers();
    trialIndexRef.current = -1;
    setPhase("idle");
    setTrialIndex(-1);
    setStimulusOn(false);
    setCurrentTrial(null);
  }, [clearTimers]);

  const startSession = useCallback(() => {
    clearTimers();
    const cur = settingsRef.current;
    const generated = generateNBackTrials(cur.n, cur.trials);
    const runId = runIdRef.current;
    const timing = N_BACK_PACE_MS[cur.pace];

    trialsRef.current = generated;
    trialIndexRef.current = -1;
    posResponsesRef.current = generated.map(() => false);
    letResponsesRef.current = generated.map(() => false);

    setSessionTotal(generated.length);
    setSessionN(cur.n);
    setSessionMode(cur.mode);
    setScore(null);
    setTrialIndex(-1);
    setCurrentTrial(null);
    setStimulusOn(false);
    setPosPressed(false);
    setLetPressed(false);
    setPosFeedback("idle");
    setLetFeedback("idle");
    setPhase("running");

    const schedule = (fn: () => void, delayMs: number) => {
      const id = window.setTimeout(() => {
        if (runIdRef.current !== runId) return;
        fn();
      }, delayMs);
      timersRef.current.push(id);
    };

    let cursorMs = 500;
    generated.forEach((trial, index) => {
      schedule(() => {
        trialIndexRef.current = index;
        setTrialIndex(index);
        setCurrentTrial(trial);
        setStimulusOn(true);
        setPosPressed(false);
        setLetPressed(false);
        setPosFeedback("idle");
        setLetFeedback("idle");
        if (cur.autoSpeak && cur.mode !== "position") {
          speakLetter(trial.letter);
        }
      }, cursorMs);

      schedule(() => {
        setStimulusOn(false);
      }, cursorMs + timing.stimulusMs);

      cursorMs += timing.intervalMs;
    });

    schedule(() => {
      const evaluated = evaluateNBackSession(
        trialsRef.current,
        posResponsesRef.current,
        letResponsesRef.current,
        { mode: cur.mode, n: cur.n, adaptive: cur.adaptive }
      );
      setScore(evaluated);
      setPhase("result");
      setStats((prev) => ({
        sessions: prev.sessions + 1,
        bestN: evaluated.combinedAccuracy >= 75 ? Math.max(prev.bestN, cur.n) : prev.bestN,
        bestAccuracy: Math.max(prev.bestAccuracy, evaluated.combinedAccuracy),
      }));
      if (cur.adaptive && evaluated.nextN !== cur.n) {
        setSettings((prev) => ({ ...prev, n: evaluated.nextN }));
      }
    }, cursorMs);
  }, [clearTimers, speakLetter]);

  const registerMatch = useCallback((channel: "position" | "letter") => {
    if (phase !== "running") return;
    const idx = trialIndexRef.current;
    if (idx < sessionN || idx >= trialsRef.current.length) return;
    const trial = trialsRef.current[idx];
    if (channel === "position") {
      if (sessionMode === "letter" || posResponsesRef.current[idx]) return;
      posResponsesRef.current[idx] = true;
      setPosPressed(true);
      setPosFeedback(trial.positionMatch ? "hit" : "false");
    } else {
      if (sessionMode === "position" || letResponsesRef.current[idx]) return;
      letResponsesRef.current[idx] = true;
      setLetPressed(true);
      setLetFeedback(trial.letterMatch ? "hit" : "false");
    }
  }, [phase, sessionMode, sessionN]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
      const target = event.target;
      const isEditable = target instanceof HTMLInputElement
        || target instanceof HTMLTextAreaElement
        || (target instanceof HTMLElement && target.isContentEditable);
      if (isEditable) return;

      if (phase === "running") {
        const key = event.key.toLocaleLowerCase();
        if (key === "escape") {
          event.preventDefault();
          stopSession();
          return;
        }
        if (key === "a") {
          event.preventDefault();
          registerMatch("position");
          return;
        }
        if (key === "l") {
          event.preventDefault();
          registerMatch("letter");
          return;
        }
        if (event.key === " " && sessionMode !== "dual") {
          event.preventDefault();
          registerMatch(sessionMode === "position" ? "position" : "letter");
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
  }, [phase, registerMatch, sessionMode, startSession, stopSession]);

  const toggleAutoSpeak = () => {
    if (!settings.autoSpeak && (typeof window === "undefined" || !("speechSynthesis" in window))) {
      globalToast.warning(copy.settings.voiceUnavailable);
      return;
    }
    setSettings((prev) => ({ ...prev, autoSpeak: !prev.autoSpeak }));
  };

  const feedbackButtonColor = (fb: ButtonFeedback): "inherit" | "success" | "error" =>
    fb === "hit" ? "success" : fb === "false" ? "error" : "inherit";

  return (
    <div className="page-below-navbar flex flex-col">
      <Box component="main" sx={{ flex: 1, px: { xs: 2, md: 3 }, py: { xs: 3, sm: 5 } }}>
        <Box sx={{ maxWidth: 780, mx: "auto" }}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 2, gap: 1 }}>
            <Button component={Link} href="/tools/cognitive-training" size="small" startIcon={<ArrowBackRoundedIcon />} sx={{ color: "text.secondary" }}>
              {copy.backToHub}
            </Button>

            <Stack direction="row" spacing={0.75}>
              <Tooltip title={copy.settings.autoSpeak}>
                <IconButton
                  size="small"
                  aria-label={copy.settings.autoSpeak}
                  aria-pressed={settings.autoSpeak}
                  onClick={toggleAutoSpeak}
                  sx={{
                    width: 36, height: 36, borderRadius: 1.5, border: 1,
                    borderColor: settings.autoSpeak ? "primary.main" : "divider",
                    color: settings.autoSpeak ? "primary.contrastText" : "text.secondary",
                    bgcolor: settings.autoSpeak ? "primary.main" : "transparent",
                    "&:hover": { bgcolor: settings.autoSpeak ? "primary.dark" : "action.hover" },
                  }}
                >
                  {settings.autoSpeak ? <VolumeUpRoundedIcon fontSize="small" /> : <VolumeOffRoundedIcon fontSize="small" />}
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
              { label: copy.stats.level, value: `${settings.n}-Back`, icon: <LayersRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.sessions, value: String(stats.sessions), icon: <TrendingUpRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.bestN, value: stats.bestN > 0 ? `${stats.bestN}-Back` : "—", icon: <EmojiEventsRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.bestAccuracy, value: stats.bestAccuracy > 0 ? `${stats.bestAccuracy}%` : "—", icon: <CheckRoundedIcon sx={{ fontSize: 16 }} /> },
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
                <Stack spacing={2.25}>
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.mode}</Typography>
                    <ToggleButtonGroup
                      exclusive
                      fullWidth
                      size="small"
                      value={settings.mode}
                      onChange={(_e, value: NBackMode | null) => {
                        if (value) setSettings((prev) => ({ ...prev, mode: value }));
                      }}
                    >
                      <ToggleButton value="dual">{copy.settings.modes.dual}</ToggleButton>
                      <ToggleButton value="position">{copy.settings.modes.position}</ToggleButton>
                      <ToggleButton value="letter">{copy.settings.modes.letter}</ToggleButton>
                    </ToggleButtonGroup>
                  </Box>

                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                    <Box>
                      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{copy.settings.level}</Typography>
                        <Typography variant="body2" color="primary" sx={{ fontWeight: 750 }}>{settings.n}-Back</Typography>
                      </Stack>
                      <Slider
                        size="small"
                        min={MIN_N_BACK}
                        max={MAX_N_BACK}
                        step={1}
                        marks
                        value={settings.n}
                        onChange={(_e, value) => {
                          const next = clampN(Array.isArray(value) ? value[0] : value);
                          setSettings((prev) => ({ ...prev, n: next }));
                        }}
                      />
                    </Box>

                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.trials}</Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.trials}
                        onChange={(_e, value: number | null) => {
                          if (value) setSettings((prev) => ({ ...prev, trials: value }));
                        }}
                      >
                        {N_BACK_TRIAL_COUNTS.map((count) => (
                          <ToggleButton key={count} value={count}>{count}</ToggleButton>
                        ))}
                      </ToggleButtonGroup>
                    </Box>
                  </Box>

                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>{copy.settings.pace}</Typography>
                    <ToggleButtonGroup
                      exclusive
                      fullWidth
                      size="small"
                      value={settings.pace}
                      onChange={(_e, value: NBackPace | null) => {
                        if (value) setSettings((prev) => ({ ...prev, pace: value }));
                      }}
                    >
                      {paceOrder.map((preset) => (
                        <ToggleButton key={preset} value={preset}>{copy.settings.paces[preset]}</ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </Box>

                  <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 0.5, sm: 2.5 }} sx={{ flexWrap: "wrap", alignItems: { sm: "center" }, justifyContent: "space-between" }}>
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 0.5, sm: 2 }}>
                      <Tooltip title={copy.settings.adaptiveHelp}>
                        <FormControlLabel
                          control={<Switch size="small" checked={settings.adaptive} onChange={(e) => setSettings((prev) => ({ ...prev, adaptive: e.target.checked }))} />}
                          label={<Typography variant="body2">{copy.settings.adaptive}</Typography>}
                        />
                      </Tooltip>
                      <FormControlLabel
                        control={<Switch size="small" checked={settings.autoSpeak} onChange={toggleAutoSpeak} />}
                        label={<Typography variant="body2">{copy.settings.autoSpeak}</Typography>}
                      />
                    </Stack>
                    {stats.sessions > 0 && (
                      <Button size="small" color="inherit" startIcon={<ReplayRoundedIcon sx={{ fontSize: 16 }} />} onClick={() => setStats(EMPTY_N_BACK_STATS)} sx={{ color: "text.secondary" }}>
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
                    {copy.stage.readySummary(copy.settings.modes[settings.mode], settings.trials, copy.settings.paces[settings.pace])}
                  </Box>
                  <Typography variant="h5" sx={{ fontWeight: 750 }}>
                    {copy.stage.readyTitle(settings.n)}
                  </Typography>
                  <Button size="large" variant="contained" startIcon={<PlayArrowRoundedIcon />} onClick={startSession} sx={{ px: 4, py: 1.25, borderRadius: 2.5, fontWeight: 700 }}>
                    {copy.stage.start}
                  </Button>
                  <Typography variant="caption" color="text.secondary">
                    {settings.mode === "dual" ? copy.stage.keyHintDual : settings.mode === "position" ? copy.stage.keyHintPos : copy.stage.keyHintLetter}
                  </Typography>
                </Stack>
              )}

              {phase === "running" && (
                <Stack spacing={2.25} sx={{ alignItems: "center" }}>
                  <Stack direction="row" sx={{ width: "100%", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                      {copy.stage.trialLabel(Math.max(0, trialIndex + 1), sessionTotal)}
                    </Typography>
                    <Chip size="small" color="primary" variant="outlined" label={`${sessionN}-Back`} sx={{ fontWeight: 700 }} />
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={sessionTotal > 0 ? (Math.max(0, trialIndex + 1) / sessionTotal) * 100 : 0}
                    sx={{ width: "100%", borderRadius: 999 }}
                  />

                  {trialIndex < sessionN && (
                    <Typography variant="caption" color="primary" sx={{ fontWeight: 650 }}>
                      {copy.stage.warmupHint(sessionN)}
                    </Typography>
                  )}

                  {sessionMode !== "letter" && (
                    <Box
                      sx={{
                        width: "100%",
                        maxWidth: 276,
                        display: "grid",
                        gridTemplateColumns: "repeat(3, 1fr)",
                        gap: 1.25,
                        py: 0.5,
                      }}
                    >
                      {Array.from({ length: 9 }, (_, cellIndex) => {
                        const active = stimulusOn && currentTrial?.position === cellIndex;
                        return (
                          <Box
                            key={cellIndex}
                            sx={{
                              aspectRatio: "1",
                              borderRadius: 2.25,
                              border: 1.5,
                              borderColor: active ? "primary.main" : "divider",
                              bgcolor: active ? "primary.main" : "action.hover",
                              boxShadow: active ? `0 0 22px ${alpha(theme.palette.primary.main, 0.45)}` : "none",
                              transform: active ? "scale(1.03)" : "scale(1)",
                              transition: "all 100ms ease",
                            }}
                          />
                        );
                      })}
                    </Box>
                  )}

                  {sessionMode !== "position" && (
                    <Box
                      sx={{
                        width: 96,
                        height: 82,
                        display: "grid",
                        placeItems: "center",
                        borderRadius: 2.5,
                        border: 1.5,
                        borderColor: stimulusOn ? "secondary.main" : "divider",
                        bgcolor: stimulusOn ? alpha(theme.palette.secondary.main, 0.14) : "action.hover",
                        transition: "all 100ms ease",
                      }}
                    >
                      <Typography
                        component="span"
                        sx={{
                          fontSize: "2.75rem",
                          fontWeight: 850,
                          lineHeight: 1,
                          fontFamily: "var(--font-jetbrains-mono), monospace",
                          opacity: stimulusOn ? 1 : 0,
                          transition: "opacity 80ms ease",
                        }}
                      >
                        {currentTrial?.letter || ""}
                      </Typography>
                    </Box>
                  )}

                  <Stack direction="row" spacing={1.5} sx={{ width: "100%", maxWidth: 440 }}>
                    {sessionMode !== "letter" && (
                      <Button
                        fullWidth
                        size="large"
                        variant={posPressed ? "contained" : "outlined"}
                        color={posPressed ? feedbackButtonColor(posFeedback) : "primary"}
                        disabled={trialIndex < sessionN}
                        onClick={() => registerMatch("position")}
                        sx={{ py: 1.5, borderRadius: 2, fontWeight: 750 }}
                      >
                        {copy.stage.positionMatch} (A)
                      </Button>
                    )}
                    {sessionMode !== "position" && (
                      <Button
                        fullWidth
                        size="large"
                        variant={letPressed ? "contained" : "outlined"}
                        color={letPressed ? feedbackButtonColor(letFeedback) : "secondary"}
                        disabled={trialIndex < sessionN}
                        onClick={() => registerMatch("letter")}
                        sx={{ py: 1.5, borderRadius: 2, fontWeight: 750 }}
                      >
                        {copy.stage.letterMatch} (L)
                      </Button>
                    )}
                  </Stack>

                  <Button size="small" color="inherit" onClick={stopSession} sx={{ color: "text.secondary" }}>
                    {copy.stage.stop}
                  </Button>
                </Stack>
              )}

              {phase === "result" && score && (
                <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center" }}>
                  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", justifyContent: "center" }}>
                    <Chip color="primary" label={copy.stage.sessionComplete} sx={{ fontWeight: 750 }} />
                    {score.nDelta !== 0 && (
                      <Chip
                        color={score.nDelta > 0 ? "success" : "warning"}
                        variant="outlined"
                        label={score.nDelta > 0 ? copy.stage.levelUp(score.nextN) : copy.stage.levelDown(score.nextN)}
                        sx={{ fontWeight: 700 }}
                      />
                    )}
                  </Stack>

                  <Box>
                    <Typography variant="caption" color="text.secondary">{copy.stage.combinedScore}</Typography>
                    <Typography variant="h2" color={score.combinedAccuracy >= 85 ? "success.main" : score.combinedAccuracy >= 60 ? "primary.main" : "warning.main"} sx={{ fontWeight: 850, fontVariantNumeric: "tabular-nums" }}>
                      {score.combinedAccuracy}%
                    </Typography>
                  </Box>

                  <Box sx={{ width: "100%", maxWidth: 520, display: "grid", gridTemplateColumns: { xs: "1fr", sm: score.position && score.letter ? "1fr 1fr" : "1fr" }, gap: 1.5 }}>
                    {score.position && (
                      <ChannelScoreCard
                        title={copy.stage.positionChannel}
                        channel={score.position}
                        labels={{ hits: copy.stage.hits, misses: copy.stage.misses, falseAlarms: copy.stage.falseAlarms }}
                      />
                    )}
                    {score.letter && (
                      <ChannelScoreCard
                        title={copy.stage.letterChannel}
                        channel={score.letter}
                        labels={{ hits: copy.stage.hits, misses: copy.stage.misses, falseAlarms: copy.stage.falseAlarms }}
                      />
                    )}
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

function ChannelScoreCard({
  title,
  channel,
  labels,
}: {
  title: string;
  channel: NBackChannelScore;
  labels: { hits: string; misses: string; falseAlarms: string };
}) {
  return (
    <Card variant="outlined" sx={{ borderRadius: 2.5, textAlign: "left" }}>
      <CardContent sx={{ py: 1.5, "&:last-child": { pb: 1.5 } }}>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 750 }}>{title}</Typography>
          <Typography variant="subtitle2" color="primary" sx={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
            {channel.accuracy}%
          </Typography>
        </Stack>
        <Stack direction="row" spacing={1.5} sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>
          <Typography variant="caption">{labels.hits}: <b>{channel.hits}</b></Typography>
          <Typography variant="caption">{labels.misses}: <b>{channel.misses}</b></Typography>
          <Typography variant="caption">{labels.falseAlarms}: <b>{channel.falseAlarms}</b></Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}
