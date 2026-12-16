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
  Divider,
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
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import ReplayRoundedIcon from "@mui/icons-material/ReplayRounded";
import ShuffleRoundedIcon from "@mui/icons-material/ShuffleRounded";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import VolumeOffRoundedIcon from "@mui/icons-material/VolumeOffRounded";
import VolumeUpRoundedIcon from "@mui/icons-material/VolumeUpRounded";
import Footer from "@components/ui/layout/Footer";
import { toast as globalToast } from "@components/ui/feedback/toast";
import { useI18n } from "@lib/i18n/app";
import { cognitiveTrainingTranslations } from "@lib/i18n/cognitive-training";
import { useDocumentTitle } from "@hooks/app/useDocumentTitle";
import {
  ALL_DIGIT_SPAN_RULES,
  clampSpanLength,
  DEFAULT_DIGIT_SPAN_SETTINGS,
  DEFAULT_ENABLED_RULES,
  EMPTY_DIGIT_SPAN_STATS,
  evaluateAnswer,
  generateDigitSequence,
  MAX_SPAN_LENGTH,
  MIN_SPAN_LENGTH,
  nextAdaptiveLength,
  normalizeSettings,
  normalizeStats,
  PACE_TIMING_MS,
  pickRule,
  transformSequence,
  type CueTiming,
  type DigitSpanRoundRecord,
  type DigitSpanRule,
  type DigitSpanSettings,
  type DigitSpanStats,
  type PacePreset,
  type PresentationMode,
} from "@lib/cognitive-training/digit-span";

type Phase = "idle" | "showing" | "recall" | "result";

const SETTINGS_STORAGE_KEY = "cognitive-digit-span-settings-v1";
const STATS_STORAGE_KEY = "cognitive-digit-span-stats-v1";
const MAX_HISTORY_ITEMS = 10;

const ruleAccentColors: Record<DigitSpanRule, "primary" | "secondary" | "info" | "warning" | "success" | "error"> = {
  forward: "primary",
  backward: "secondary",
  ascending: "success",
  descending: "warning",
  oddThenEven: "info",
  plusOne: "error",
};

const paceOrder: PacePreset[] = ["slow", "normal", "fast", "blitz"];

function formatSeconds(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

export default function DigitSpanClient() {
  const { locale } = useI18n();
  const theme = useTheme();
  const copy = cognitiveTrainingTranslations[locale].digitSpan;
  useDocumentTitle(copy.title);

  const [settings, setSettings] = useState<DigitSpanSettings>(DEFAULT_DIGIT_SPAN_SETTINGS);
  const [stats, setStats] = useState<DigitSpanStats>(EMPTY_DIGIT_SPAN_STATS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [phase, setPhase] = useState<Phase>("idle");
  const [sequence, setSequence] = useState<number[]>([]);
  const [rule, setRule] = useState<DigitSpanRule>("forward");
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [digitVisible, setDigitVisible] = useState(false);
  const [simultaneousMs, setSimultaneousMs] = useState(0);
  const [roundPresentation, setRoundPresentation] = useState<PresentationMode>(DEFAULT_DIGIT_SPAN_SETTINGS.presentation);
  const [roundCueTiming, setRoundCueTiming] = useState<CueTiming>(DEFAULT_DIGIT_SPAN_SETTINGS.cueTiming);
  const [roundKey, setRoundKey] = useState(0);

  const [answerInput, setAnswerInput] = useState("");
  const [lastResult, setLastResult] = useState<{
    record: DigitSpanRoundRecord;
    matches: boolean[];
    spanDelta: -1 | 0 | 1;
    nextLength: number;
  } | null>(null);
  const [history, setHistory] = useState<DigitSpanRoundRecord[]>([]);

  const timersRef = useRef<number[]>([]);
  const runIdRef = useRef(0);
  const roundSeqRef = useRef(0);
  const recallStartRef = useRef(0);
  const lastRuleRef = useRef<DigitSpanRule | null>(null);
  const adaptiveStreakRef = useRef({ correct: 0, wrong: 0 });
  const settingsRef = useRef(settings);
  const hydratedRef = useRef(false);

  useEffect(() => {
    settingsRef.current = settings;
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch { /* ignore storage quota errors */ }
  }, [settings]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
    } catch { /* ignore storage quota errors */ }
  }, [stats]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const rawSettings = localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (rawSettings) setSettings(normalizeSettings(JSON.parse(rawSettings)));
      } catch { /* ignore corrupt settings */ }
      try {
        const rawStats = localStorage.getItem(STATS_STORAGE_KEY);
        if (rawStats) setStats(normalizeStats(JSON.parse(rawStats)));
      } catch { /* ignore corrupt stats */ }
      hydratedRef.current = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const clearPlayback = useCallback(() => {
    runIdRef.current += 1;
    for (const timerId of timersRef.current) window.clearTimeout(timerId);
    timersRef.current = [];
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => clearPlayback, [clearPlayback]);

  const speakDigit = useCallback((digit: number, pace: PacePreset) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(String(digit));
      utterance.lang = locale === "zh" ? "zh-CN" : "en-US";
      utterance.rate = pace === "blitz" ? 1.3 : pace === "fast" ? 1.15 : pace === "slow" ? 0.92 : 1.02;
      window.speechSynthesis.speak(utterance);
    } catch { /* speech synthesis is optional */ }
  }, [locale]);

  const speakSequence = useCallback((digits: readonly number[]) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      globalToast.warning(copy.settings.voiceUnavailable);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const text = digits.join(locale === "zh" ? "，" : ", ");
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = locale === "zh" ? "zh-CN" : "en-US";
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    } catch {
      globalToast.warning(copy.settings.voiceUnavailable);
    }
  }, [copy.settings.voiceUnavailable, locale]);

  const startRound = useCallback(() => {
    clearPlayback();
    const currentSettings = settingsRef.current;
    const nextSequence = generateDigitSequence(currentSettings.length, {
      allowRepeats: currentSettings.allowRepeats,
    });
    const nextRule = pickRule(currentSettings.enabledRules, lastRuleRef.current);
    lastRuleRef.current = nextRule;

    const runId = runIdRef.current;
    const timing = PACE_TIMING_MS[currentSettings.pace];

    setSequence(nextSequence);
    setRule(nextRule);
    setRoundPresentation(currentSettings.presentation);
    setRoundCueTiming(currentSettings.cueTiming);
    setAnswerInput("");
    setLastResult(null);
    setRoundKey(runId);
    setPhase("showing");

    const schedule = (fn: () => void, delayMs: number) => {
      const id = window.setTimeout(() => {
        if (runIdRef.current !== runId) return;
        fn();
      }, delayMs);
      timersRef.current.push(id);
    };

    if (currentSettings.presentation === "simultaneous") {
      const totalDuration = Math.max(1200, nextSequence.length * timing.simultaneousPerDigitMs);
      setActiveIndex(0);
      setDigitVisible(true);
      setSimultaneousMs(totalDuration);
      if (currentSettings.autoSpeak) {
        speakSequence(nextSequence);
      }
      schedule(() => {
        setDigitVisible(false);
        setActiveIndex(-1);
        recallStartRef.current = performance.now();
        setPhase("recall");
      }, totalDuration);
      return;
    }

    setActiveIndex(-1);
    setDigitVisible(false);
    setSimultaneousMs(0);

    let cursorMs = 320;
    nextSequence.forEach((digit, index) => {
      schedule(() => {
        setActiveIndex(index);
        setDigitVisible(true);
        if (currentSettings.autoSpeak) speakDigit(digit, currentSettings.pace);
      }, cursorMs);
      cursorMs += timing.showMs;
      schedule(() => {
        setDigitVisible(false);
      }, cursorMs);
      cursorMs += timing.gapMs;
    });

    schedule(() => {
      setActiveIndex(-1);
      recallStartRef.current = performance.now();
      setPhase("recall");
    }, cursorMs);
  }, [clearPlayback, speakDigit, speakSequence]);

  const stopRound = useCallback(() => {
    clearPlayback();
    setPhase("idle");
    setActiveIndex(-1);
    setDigitVisible(false);
    setAnswerInput("");
  }, [clearPlayback]);

  const finishRound = useCallback((revealed: boolean) => {
    if (phase !== "recall" || sequence.length === 0) return;
    const expected = transformSequence(sequence, rule);
    const evaluated = revealed
      ? { isCorrect: false, parsed: [], matches: expected.map(() => false) }
      : evaluateAnswer(expected, answerInput);
    const elapsedMs = Math.max(0, Math.round(performance.now() - recallStartRef.current));

    const record: DigitSpanRoundRecord = {
      id: ++roundSeqRef.current,
      sequence,
      rule,
      expected,
      answer: evaluated.parsed,
      isCorrect: evaluated.isCorrect,
      revealed,
      elapsedMs,
    };

    let spanDelta: -1 | 0 | 1 = 0;
    let nextLength = settingsRef.current.length;
    if (settingsRef.current.adaptive) {
      const adapted = nextAdaptiveLength(
        settingsRef.current.length,
        adaptiveStreakRef.current.correct,
        adaptiveStreakRef.current.wrong,
        evaluated.isCorrect
      );
      adaptiveStreakRef.current = {
        correct: adapted.consecutiveCorrect,
        wrong: adapted.consecutiveWrong,
      };
      spanDelta = adapted.delta;
      nextLength = adapted.length;
      if (adapted.length !== settingsRef.current.length) {
        setSettings((current) => ({ ...current, length: adapted.length }));
      }
    }

    setStats((current) => {
      const total = current.total + 1;
      const correct = current.correct + (evaluated.isCorrect ? 1 : 0);
      const streak = evaluated.isCorrect ? current.streak + 1 : 0;
      const bestStreak = Math.max(current.bestStreak, streak);
      const bestSpan = evaluated.isCorrect ? Math.max(current.bestSpan, sequence.length) : current.bestSpan;
      return { total, correct, streak, bestStreak, bestSpan };
    });
    setHistory((current) => [record, ...current].slice(0, MAX_HISTORY_ITEMS));
    setLastResult({ record, matches: evaluated.matches, spanDelta, nextLength });
    setPhase("result");
  }, [answerInput, phase, rule, sequence]);

  const appendDigit = useCallback((digit: string) => {
    if (phase !== "recall") return;
    setAnswerInput((current) => (current.length >= sequence.length ? current : `${current}${digit}`));
  }, [phase, sequence.length]);

  const deleteDigit = useCallback(() => {
    if (phase !== "recall") return;
    setAnswerInput((current) => current.slice(0, -1));
  }, [phase]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      const isEditable = target instanceof HTMLInputElement
        || target instanceof HTMLTextAreaElement
        || (target instanceof HTMLElement && target.isContentEditable);
      if (isEditable) return;

      if (phase === "showing") {
        if (event.key === "Escape") {
          event.preventDefault();
          stopRound();
        }
        return;
      }

      if (phase === "recall") {
        if (/^[0-9]$/.test(event.key)) {
          event.preventDefault();
          appendDigit(event.key);
          return;
        }
        if (event.key === "Backspace") {
          event.preventDefault();
          deleteDigit();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          setAnswerInput("");
          return;
        }
        if (event.key === "Enter" && answerInput.length > 0) {
          event.preventDefault();
          finishRound(false);
        }
        return;
      }

      const isInteractiveTarget = target instanceof HTMLElement
        && Boolean(target.closest("button, a, [role='button'], [role='switch'], [role='checkbox'], [role='slider']"));
      if (!isInteractiveTarget && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        startRound();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [answerInput.length, appendDigit, deleteDigit, finishRound, phase, startRound, stopRound]);

  const toggleRule = (targetRule: DigitSpanRule) => {
    setSettings((current) => {
      const exists = current.enabledRules.includes(targetRule);
      if (exists && current.enabledRules.length <= 1) {
        globalToast.warning(copy.settings.minOneRuleWarning);
        return current;
      }
      const nextRules = exists
        ? current.enabledRules.filter((item) => item !== targetRule)
        : [...current.enabledRules, targetRule];
      return { ...current, enabledRules: nextRules };
    });
  };

  const toggleAutoSpeak = () => {
    if (!settings.autoSpeak && (typeof window === "undefined" || !("speechSynthesis" in window))) {
      globalToast.warning(copy.settings.voiceUnavailable);
      return;
    }
    setSettings((current) => ({ ...current, autoSpeak: !current.autoSpeak }));
  };

  const accuracyText = stats.total > 0 ? `${Math.round((stats.correct / stats.total) * 100)}%` : "—";
  const activeRuleCopy = copy.rules[rule];
  const activeRuleColor = ruleAccentColors[rule];

  return (
    <div className="page-below-navbar flex flex-col">
      <Box component="main" sx={{ flex: 1, px: { xs: 2, md: 3 }, py: { xs: 3, sm: 5 } }}>
        <Box sx={{ maxWidth: 780, mx: "auto" }}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 2, gap: 1 }}>
            <Button
              component={Link}
              href="/tools/cognitive-training"
              size="small"
              startIcon={<ArrowBackRoundedIcon />}
              sx={{ color: "text.secondary" }}
            >
              {copy.backToHub}
            </Button>

            <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
              <Tooltip title={settings.autoSpeak ? copy.settings.autoSpeakOn : copy.settings.autoSpeakOff}>
                <IconButton
                  size="small"
                  aria-label={copy.settings.autoSpeak}
                  aria-pressed={settings.autoSpeak}
                  onClick={toggleAutoSpeak}
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: 1.5,
                    border: 1,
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
                    width: 36,
                    height: 36,
                    borderRadius: 1.5,
                    border: 1,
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
            <Typography variant="h4" sx={{ fontWeight: 750, lineHeight: 1.2 }}>
              {copy.title}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
              {copy.subtitle}
            </Typography>
          </Box>

          {/* Compact stats bar */}
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: 1.25,
              mb: 2,
            }}
          >
            {[
              { label: copy.stats.span, value: String(settings.length), icon: <TrendingUpRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.streak, value: String(stats.streak), icon: <ShuffleRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.bestSpan, value: stats.bestSpan > 0 ? String(stats.bestSpan) : "—", icon: <EmojiEventsRoundedIcon sx={{ fontSize: 16 }} /> },
              { label: copy.stats.accuracy, value: accuracyText, icon: <CheckRoundedIcon sx={{ fontSize: 16 }} /> },
            ].map((item) => (
              <Card key={item.label} variant="outlined" sx={{ borderRadius: 2.5 }}>
                <CardContent sx={{ py: 1.25, px: 1.5, "&:last-child": { pb: 1.25 } }}>
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", color: "text.secondary" }}>
                    {item.icon}
                    <Typography variant="caption" noWrap>
                      {item.label}
                    </Typography>
                  </Stack>
                  <Typography variant="h6" sx={{ fontWeight: 750, fontVariantNumeric: "tabular-nums", mt: 0.25 }}>
                    {item.value}
                  </Typography>
                </CardContent>
              </Card>
            ))}
          </Box>

          {/* Collapsible settings */}
          <Collapse in={settingsOpen}>
            <Card variant="outlined" sx={{ borderRadius: 3, mb: 2.25 }}>
              <CardContent>
                <Stack spacing={2.25}>
                  <Box>
                    <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 1, gap: 1, flexWrap: "wrap" }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                        {copy.settings.rules}
                      </Typography>
                      <Stack direction="row" spacing={0.75}>
                        <Button
                          size="small"
                          variant="text"
                          onClick={() => setSettings((current) => ({ ...current, enabledRules: [...DEFAULT_ENABLED_RULES] }))}
                        >
                          {copy.settings.coreFour}
                        </Button>
                        <Button
                          size="small"
                          variant="text"
                          onClick={() => setSettings((current) => ({ ...current, enabledRules: [...ALL_DIGIT_SPAN_RULES] }))}
                        >
                          {copy.settings.allRules}
                        </Button>
                      </Stack>
                    </Stack>
                    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                      {ALL_DIGIT_SPAN_RULES.map((item) => {
                        const enabled = settings.enabledRules.includes(item);
                        const ruleMeta = copy.rules[item];
                        return (
                          <Tooltip key={item} title={`${ruleMeta.instruction} (${ruleMeta.example})`}>
                            <Chip
                              clickable
                              label={ruleMeta.name}
                              color={enabled ? ruleAccentColors[item] : "default"}
                              variant={enabled ? "filled" : "outlined"}
                              aria-pressed={enabled}
                              onClick={() => toggleRule(item)}
                              sx={{ fontWeight: 600 }}
                            />
                          </Tooltip>
                        );
                      })}
                    </Stack>
                  </Box>

                  <Divider />

                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>
                        {copy.settings.cueTiming}
                      </Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.cueTiming}
                        onChange={(_event, value: CueTiming | null) => {
                          if (value) setSettings((current) => ({ ...current, cueTiming: value }));
                        }}
                      >
                        <ToggleButton value="post">{copy.settings.postCue}</ToggleButton>
                        <ToggleButton value="pre">{copy.settings.preCue}</ToggleButton>
                      </ToggleButtonGroup>
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                        {settings.cueTiming === "post" ? copy.settings.postCueHelp : copy.settings.preCueHelp}
                      </Typography>
                    </Box>

                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>
                        {copy.settings.presentation}
                      </Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.presentation}
                        onChange={(_event, value: PresentationMode | null) => {
                          if (value) setSettings((current) => ({ ...current, presentation: value }));
                        }}
                      >
                        <ToggleButton value="sequential">{copy.settings.sequential}</ToggleButton>
                        <ToggleButton value="simultaneous">{copy.settings.simultaneous}</ToggleButton>
                      </ToggleButtonGroup>
                    </Box>
                  </Box>

                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2, alignItems: "start" }}>
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>
                        {copy.settings.pace}
                      </Typography>
                      <ToggleButtonGroup
                        exclusive
                        fullWidth
                        size="small"
                        value={settings.pace}
                        onChange={(_event, value: PacePreset | null) => {
                          if (value) setSettings((current) => ({ ...current, pace: value }));
                        }}
                      >
                        {paceOrder.map((preset) => (
                          <ToggleButton key={preset} value={preset}>
                            {copy.settings.paces[preset]}
                          </ToggleButton>
                        ))}
                      </ToggleButtonGroup>
                    </Box>

                    <Box>
                      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                          {copy.settings.length}
                        </Typography>
                        <Typography variant="body2" color="primary" sx={{ fontWeight: 750, fontVariantNumeric: "tabular-nums" }}>
                          {settings.length}
                        </Typography>
                      </Stack>
                      <Slider
                        size="small"
                        min={MIN_SPAN_LENGTH}
                        max={MAX_SPAN_LENGTH}
                        step={1}
                        marks
                        value={settings.length}
                        onChange={(_event, value) => {
                          const next = clampSpanLength(Array.isArray(value) ? value[0] : value);
                          adaptiveStreakRef.current = { correct: 0, wrong: 0 };
                          setSettings((current) => ({ ...current, length: next }));
                        }}
                      />
                    </Box>
                  </Box>

                  <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 0.5, sm: 2.5 }} sx={{ flexWrap: "wrap" }}>
                    <Tooltip title={copy.settings.adaptiveHelp}>
                      <FormControlLabel
                        control={
                          <Switch
                            size="small"
                            checked={settings.adaptive}
                            onChange={(event) => {
                              adaptiveStreakRef.current = { correct: 0, wrong: 0 };
                              setSettings((current) => ({ ...current, adaptive: event.target.checked }));
                            }}
                          />
                        }
                        label={<Typography variant="body2">{copy.settings.adaptive}</Typography>}
                      />
                    </Tooltip>
                    <FormControlLabel
                      control={
                        <Switch
                          size="small"
                          checked={settings.allowRepeats}
                          onChange={(event) => setSettings((current) => ({ ...current, allowRepeats: event.target.checked }))}
                        />
                      }
                      label={<Typography variant="body2">{copy.settings.allowRepeats}</Typography>}
                    />
                    <FormControlLabel
                      control={<Switch size="small" checked={settings.autoSpeak} onChange={toggleAutoSpeak} />}
                      label={<Typography variant="body2">{copy.settings.autoSpeak}</Typography>}
                    />
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          </Collapse>

          {/* Main Training Stage */}
          <Card variant="outlined" sx={{ borderRadius: 3 }}>
            <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
              {phase === "idle" && (
                <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center", py: { xs: 2, sm: 3 } }}>
                  <Box
                    sx={{
                      px: 2,
                      py: 0.75,
                      borderRadius: 999,
                      bgcolor: alpha(theme.palette.primary.main, 0.1),
                      color: "primary.main",
                      fontSize: 13,
                      fontWeight: 650,
                    }}
                  >
                    {copy.stage.readySummary(settings.length, settings.enabledRules.length, settings.cueTiming === "post")}
                  </Box>

                  <Typography variant="h5" sx={{ fontWeight: 750 }}>
                    {copy.stage.readyTitle}
                  </Typography>

                  <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", justifyContent: "center" }}>
                    {settings.enabledRules.map((item) => (
                      <Chip
                        key={item}
                        size="small"
                        label={copy.rules[item].name}
                        color={ruleAccentColors[item]}
                        variant="outlined"
                        sx={{ fontWeight: 600 }}
                      />
                    ))}
                  </Stack>

                  <Button
                    size="large"
                    variant="contained"
                    startIcon={<PlayArrowRoundedIcon />}
                    onClick={startRound}
                    sx={{ px: 4, py: 1.25, borderRadius: 2.5, fontWeight: 700 }}
                  >
                    {copy.stage.start}
                  </Button>
                  <Typography variant="caption" color="text.secondary">
                    {copy.stage.startShortcut}
                  </Typography>
                </Stack>
              )}

              {phase === "showing" && (
                <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center", py: { xs: 2, sm: 3 } }}>
                  {roundCueTiming === "pre" ? (
                    <Stack spacing={0.5} sx={{ alignItems: "center" }}>
                      <Chip
                        color={activeRuleColor}
                        label={activeRuleCopy.name}
                        sx={{ fontWeight: 750, fontSize: "0.9rem", px: 1 }}
                      />
                      <Typography variant="caption" color="text.secondary">
                        {activeRuleCopy.instruction}
                      </Typography>
                    </Stack>
                  ) : (
                    <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                      {copy.stage.memorizeNotice}
                    </Typography>
                  )}

                  {roundPresentation === "simultaneous" ? (
                    <Stack spacing={2} sx={{ width: "100%", alignItems: "center", py: 2 }}>
                      <Stack direction="row" spacing={{ xs: 1, sm: 1.5 }} useFlexGap sx={{ flexWrap: "wrap", justifyContent: "center" }}>
                        {sequence.map((digit, index) => (
                          <Box
                            key={index}
                            sx={{
                              width: { xs: 44, sm: 58 },
                              height: { xs: 56, sm: 72 },
                              display: "grid",
                              placeItems: "center",
                              borderRadius: 2,
                              border: 1.5,
                              borderColor: "primary.main",
                              bgcolor: alpha(theme.palette.primary.main, 0.1),
                              fontSize: { xs: "1.75rem", sm: "2.25rem" },
                              fontWeight: 800,
                              fontVariantNumeric: "tabular-nums",
                              fontFamily: "var(--font-jetbrains-mono), monospace",
                            }}
                          >
                            {digit}
                          </Box>
                        ))}
                      </Stack>
                      <Box sx={{ width: "100%", maxWidth: 360, height: 6, borderRadius: 999, bgcolor: "action.hover", overflow: "hidden" }}>
                        <Box
                          key={`bar-${roundKey}`}
                          sx={{
                            width: "100%",
                            height: "100%",
                            bgcolor: "primary.main",
                            transformOrigin: "left",
                            animation: `digitSpanShrink ${simultaneousMs}ms linear forwards`,
                            "@keyframes digitSpanShrink": {
                              from: { transform: "scaleX(1)" },
                              to: { transform: "scaleX(0)" },
                            },
                          }}
                        />
                      </Box>
                    </Stack>
                  ) : (
                    <Stack spacing={2} sx={{ alignItems: "center", width: "100%" }}>
                      <Box
                        sx={{
                          width: { xs: 148, sm: 176 },
                          height: { xs: 148, sm: 176 },
                          display: "grid",
                          placeItems: "center",
                          borderRadius: 4,
                          border: 2,
                          borderColor: digitVisible ? "primary.main" : "divider",
                          bgcolor: digitVisible ? alpha(theme.palette.primary.main, 0.1) : "action.hover",
                          transition: "border-color 90ms ease, background-color 90ms ease",
                        }}
                      >
                        <Typography
                          component="span"
                          sx={{
                            fontSize: { xs: "4.5rem", sm: "5.75rem" },
                            fontWeight: 850,
                            lineHeight: 1,
                            fontVariantNumeric: "tabular-nums",
                            fontFamily: "var(--font-jetbrains-mono), monospace",
                            color: "text.primary",
                            opacity: digitVisible ? 1 : 0,
                            transform: digitVisible ? "scale(1)" : "scale(0.88)",
                            transition: "opacity 80ms ease, transform 80ms ease",
                          }}
                        >
                          {activeIndex >= 0 ? sequence[activeIndex] : ""}
                        </Typography>
                      </Box>

                      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                        {sequence.map((_digit, index) => (
                          <Box
                            key={index}
                            sx={{
                              width: index === activeIndex ? 20 : 8,
                              height: 8,
                              borderRadius: 999,
                              bgcolor: index <= activeIndex ? "primary.main" : "divider",
                              transition: "width 140ms ease, background-color 140ms ease",
                            }}
                          />
                        ))}
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
                        {copy.stage.progressLabel(Math.max(0, activeIndex + 1), sequence.length)}
                      </Typography>
                    </Stack>
                  )}

                  <Button size="small" color="inherit" onClick={stopRound} sx={{ color: "text.secondary" }}>
                    {copy.stage.cancel}
                  </Button>
                </Stack>
              )}

              {phase === "recall" && (
                <Stack spacing={2.5} sx={{ alignItems: "center" }}>
                  {/* Rule prompt banner */}
                  <Box
                    sx={{
                      width: "100%",
                      px: 2.25,
                      py: 1.75,
                      borderRadius: 2.5,
                      border: 1.5,
                      borderColor: `${activeRuleColor}.main`,
                      bgcolor: alpha(theme.palette[activeRuleColor].main, 0.1),
                      textAlign: "center",
                      animation: "rulePop .22s ease-out",
                      "@keyframes rulePop": {
                        from: { opacity: 0, transform: "translateY(-6px)" },
                        to: { opacity: 1, transform: "translateY(0)" },
                      },
                    }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: ".06em", color: `${activeRuleColor}.main` }}>
                      {copy.stage.recallPromptLabel}
                    </Typography>
                    <Typography variant="h5" sx={{ fontWeight: 800, mt: 0.25 }}>
                      {activeRuleCopy.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                      {activeRuleCopy.instruction}
                    </Typography>
                  </Box>

                  {/* Digit answer slots */}
                  <Box
                    role="group"
                    aria-label={copy.stage.inputAriaLabel}
                    sx={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "center",
                      gap: { xs: 0.75, sm: 1 },
                      py: 0.5,
                    }}
                  >
                    {sequence.map((_digit, index) => {
                      const typed = answerInput[index] || "";
                      const isCursor = index === answerInput.length;
                      return (
                        <Box
                          key={index}
                          sx={{
                            position: "relative",
                            width: { xs: 38, sm: 48 },
                            height: { xs: 48, sm: 58 },
                            display: "grid",
                            placeItems: "center",
                            borderRadius: 1.75,
                            border: 2,
                            borderColor: isCursor ? `${activeRuleColor}.main` : typed ? "primary.main" : "divider",
                            bgcolor: typed ? alpha(theme.palette.primary.main, 0.08) : "background.default",
                            fontSize: { xs: "1.45rem", sm: "1.75rem" },
                            fontWeight: 800,
                            fontVariantNumeric: "tabular-nums",
                            fontFamily: "var(--font-jetbrains-mono), monospace",
                            transition: "border-color 120ms ease",
                          }}
                        >
                          {typed}
                          {isCursor && (
                            <Box
                              aria-hidden
                              sx={{
                                position: "absolute",
                                bottom: 8,
                                width: 14,
                                height: 2.5,
                                borderRadius: 1,
                                bgcolor: `${activeRuleColor}.main`,
                                animation: "digitCursor 1s steps(1,end) infinite",
                                "@keyframes digitCursor": {
                                  "0%, 49%": { opacity: 1 },
                                  "50%, 100%": { opacity: 0 },
                                },
                              }}
                            />
                          )}
                        </Box>
                      );
                    })}
                  </Box>

                  {/* On-screen numeric keypad */}
                  <Box
                    sx={{
                      width: "100%",
                      maxWidth: 320,
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: 1,
                    }}
                  >
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                      <Button
                        key={digit}
                        variant="outlined"
                        color="inherit"
                        onClick={() => appendDigit(digit)}
                        sx={{
                          py: 1.25,
                          fontSize: "1.25rem",
                          fontWeight: 750,
                          fontFamily: "var(--font-jetbrains-mono), monospace",
                          borderRadius: 2,
                          borderColor: "divider",
                        }}
                      >
                        {digit}
                      </Button>
                    ))}
                    <Button
                      variant="outlined"
                      color="inherit"
                      onClick={() => setAnswerInput("")}
                      disabled={!answerInput}
                      sx={{ py: 1.25, borderRadius: 2, borderColor: "divider", fontWeight: 650 }}
                    >
                      {copy.stage.clear}
                    </Button>
                    <Button
                      variant="outlined"
                      color="inherit"
                      onClick={() => appendDigit("0")}
                      sx={{
                        py: 1.25,
                        fontSize: "1.25rem",
                        fontWeight: 750,
                        fontFamily: "var(--font-jetbrains-mono), monospace",
                        borderRadius: 2,
                        borderColor: "divider",
                      }}
                    >
                      0
                    </Button>
                    <Button
                      variant="outlined"
                      color="inherit"
                      aria-label={copy.stage.backspace}
                      onClick={deleteDigit}
                      disabled={!answerInput}
                      sx={{ py: 1.25, borderRadius: 2, borderColor: "divider" }}
                    >
                      <BackspaceRoundedIcon fontSize="small" />
                    </Button>
                  </Box>

                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ width: "100%", maxWidth: 420 }}>
                    <Button
                      fullWidth
                      size="large"
                      variant="outlined"
                      startIcon={<VisibilityRoundedIcon />}
                      onClick={() => finishRound(true)}
                    >
                      {copy.stage.reveal}
                    </Button>
                    <Button
                      fullWidth
                      size="large"
                      variant="contained"
                      disabled={answerInput.length === 0}
                      startIcon={<CheckRoundedIcon />}
                      onClick={() => finishRound(false)}
                    >
                      {copy.stage.submit}
                    </Button>
                  </Stack>

                  <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center" }}>
                    {copy.stage.keyboardHint}
                  </Typography>
                </Stack>
              )}

              {phase === "result" && lastResult && (
                <Stack spacing={2.5} sx={{ alignItems: "center" }}>
                  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", justifyContent: "center", alignItems: "center" }}>
                    <Chip
                      color={lastResult.record.isCorrect ? "success" : lastResult.record.revealed ? "info" : "error"}
                      label={
                        lastResult.record.isCorrect
                          ? copy.stage.correct
                          : lastResult.record.revealed
                            ? copy.stage.revealed
                            : copy.stage.incorrect
                      }
                      sx={{ fontWeight: 750, fontSize: "0.95rem", px: 1 }}
                    />
                    <Chip
                      size="small"
                      variant="outlined"
                      color={ruleAccentColors[lastResult.record.rule]}
                      label={copy.rules[lastResult.record.rule].name}
                      sx={{ fontWeight: 650 }}
                    />
                    <Chip
                      size="small"
                      variant="outlined"
                      label={formatSeconds(lastResult.record.elapsedMs)}
                      sx={{ fontVariantNumeric: "tabular-nums" }}
                    />
                    {lastResult.spanDelta !== 0 && (
                      <Chip
                        size="small"
                        color={lastResult.spanDelta > 0 ? "success" : "warning"}
                        variant="outlined"
                        label={
                          lastResult.spanDelta > 0
                            ? copy.stage.spanUp(lastResult.nextLength)
                            : copy.stage.spanDown(lastResult.nextLength)
                        }
                        sx={{ fontWeight: 700 }}
                      />
                    )}
                  </Stack>

                  <Stack spacing={1.5} sx={{ width: "100%", maxWidth: 540 }}>
                    <SequenceRow
                      label={copy.stage.originalSequence}
                      digits={lastResult.record.sequence}
                      tone="neutral"
                    />
                    {!lastResult.record.revealed && (
                      <SequenceRow
                        label={copy.stage.yourAnswer}
                        digits={lastResult.record.answer}
                        matches={lastResult.matches}
                        emptyLabel={copy.stage.noInput}
                        tone="diff"
                      />
                    )}
                    <SequenceRow
                      label={copy.stage.expectedAnswer}
                      digits={lastResult.record.expected}
                      tone="expected"
                    />
                  </Stack>

                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ width: "100%", maxWidth: 420 }}>
                    <Button
                      fullWidth
                      size="large"
                      variant="outlined"
                      startIcon={<VolumeUpRoundedIcon />}
                      onClick={() => speakSequence(lastResult.record.sequence)}
                    >
                      {copy.stage.replayAudio}
                    </Button>
                    <Button
                      fullWidth
                      size="large"
                      variant="contained"
                      color={lastResult.record.isCorrect ? "success" : "primary"}
                      startIcon={<PlayArrowRoundedIcon />}
                      onClick={startRound}
                    >
                      {copy.stage.nextRound}
                    </Button>
                  </Stack>

                  <Typography variant="caption" color="text.secondary">
                    {copy.stage.nextShortcut}
                  </Typography>
                </Stack>
              )}
            </CardContent>
          </Card>

          {/* Recent rounds history */}
          <Card variant="outlined" sx={{ borderRadius: 3, mt: 2.25 }}>
            <CardContent sx={{ py: 2, "&:last-child": { pb: 2 } }}>
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 1.25 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                  {copy.history.title}
                </Typography>
                {stats.total > 0 && (
                  <Button
                    size="small"
                    color="inherit"
                    startIcon={<ReplayRoundedIcon sx={{ fontSize: 16 }} />}
                    onClick={() => {
                      setStats(EMPTY_DIGIT_SPAN_STATS);
                      setHistory([]);
                      adaptiveStreakRef.current = { correct: 0, wrong: 0 };
                    }}
                    sx={{ color: "text.secondary" }}
                  >
                    {copy.stats.resetStats}
                  </Button>
                )}
              </Stack>

              {history.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  {copy.history.empty}
                </Typography>
              ) : (
                <Stack divider={<Divider flexItem />} spacing={0.75}>
                  {history.map((item) => (
                    <Stack
                      key={item.id}
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1}
                      sx={{
                        py: 0.75,
                        alignItems: { xs: "flex-start", sm: "center" },
                        justifyContent: "space-between",
                      }}
                    >
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                        <Chip
                          size="small"
                          color={item.isCorrect ? "success" : item.revealed ? "info" : "error"}
                          label={item.isCorrect ? "✓" : item.revealed ? "◎" : "✕"}
                          sx={{ minWidth: 28, fontWeight: 800 }}
                        />
                        <Chip
                          size="small"
                          variant="outlined"
                          color={ruleAccentColors[item.rule]}
                          label={copy.rules[item.rule].short}
                        />
                        <Typography
                          variant="body2"
                          sx={{ fontFamily: "var(--font-jetbrains-mono), monospace", fontVariantNumeric: "tabular-nums" }}
                        >
                          {item.sequence.join(" ")} → {item.expected.join(" ")}
                        </Typography>
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
                        {formatSeconds(item.elapsedMs)}
                      </Typography>
                    </Stack>
                  ))}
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

function SequenceRow({
  label,
  digits,
  matches,
  emptyLabel = "—",
  tone,
}: {
  label: string;
  digits: readonly number[];
  matches?: readonly boolean[];
  emptyLabel?: string;
  tone: "neutral" | "diff" | "expected";
}) {
  const theme = useTheme();
  return (
    <Box
      sx={{
        px: 2,
        py: 1.25,
        borderRadius: 2,
        border: 1,
        borderColor: "divider",
        bgcolor: "action.hover",
        display: "flex",
        flexDirection: { xs: "column", sm: "row" },
        alignItems: { xs: "flex-start", sm: "center" },
        justifyContent: "space-between",
        gap: 1,
      }}
    >
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, minWidth: 96 }}>
        {label}
      </Typography>
      {digits.length === 0 ? (
        <Typography variant="body1" color="text.secondary" sx={{ fontWeight: 700 }}>
          {emptyLabel}
        </Typography>
      ) : (
        <Stack direction="row" spacing={0.65} useFlexGap sx={{ flexWrap: "wrap" }}>
          {digits.map((digit, index) => {
            const isMatch = tone === "diff" ? matches?.[index] === true : null;
            const paletteColor = tone === "expected"
              ? theme.palette.success.main
              : tone === "diff"
                ? isMatch ? theme.palette.success.main : theme.palette.error.main
                : theme.palette.text.primary;
            const bgColor = tone === "expected"
              ? alpha(theme.palette.success.main, 0.14)
              : tone === "diff"
                ? alpha(isMatch ? theme.palette.success.main : theme.palette.error.main, 0.15)
                : "background.paper";
            return (
              <Box
                key={index}
                sx={{
                  minWidth: 32,
                  height: 36,
                  px: 0.75,
                  display: "grid",
                  placeItems: "center",
                  borderRadius: 1.25,
                  border: 1,
                  borderColor: tone === "neutral" ? "divider" : paletteColor,
                  bgcolor: bgColor,
                  color: paletteColor,
                  fontWeight: 800,
                  fontSize: "1.05rem",
                  fontVariantNumeric: "tabular-nums",
                  fontFamily: "var(--font-jetbrains-mono), monospace",
                }}
              >
                {digit}
              </Box>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}
